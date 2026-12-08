"""ModelAdapter for the end-to-end SE-DGS v1.5 reconstruction pipeline."""

from __future__ import annotations

import hashlib
import mimetypes
import subprocess
import sys
import time
from pathlib import Path

from src.workers.tool_paths import ensure_runtime_env, has_gsplat

from ..contracts import (
    ArtifactSpec,
    EngineCapabilitySpec,
    EngineExecutionInput,
    EngineExecutionResult,
    JobKind,
    ProgressCallback,
)
from ..errors import EngineExecutionError, EngineValidationError


def _collect_se_dgs_artifacts(output_dir: Path) -> list[ArtifactSpec]:
    artifacts: list[ArtifactSpec] = []
    candidate_files: list[tuple[str | None, Path]] = [
        (None, file_path) for file_path in sorted(output_dir.iterdir()) if file_path.is_file()
    ]
    se_gate_dir = output_dir / "se_gate"
    if se_gate_dir.is_dir():
        for panel_path in sorted(se_gate_dir.glob("*.png")):
            if panel_path.is_file():
                candidate_files.append(("se_gate_panel", panel_path))

    for explicit_kind, file_path in candidate_files:
        data = file_path.read_bytes()
        suffix = file_path.suffix.lower()
        if suffix == ".glb":
            media_type = "model/gltf-binary"
        elif suffix in {".ply", ".sog", ".npz"}:
            media_type = "application/octet-stream"
        else:
            guessed_type, _ = mimetypes.guess_type(file_path.name)
            media_type = guessed_type or "application/octet-stream"
        artifacts.append(
            ArtifactSpec(
                kind=explicit_kind or file_path.stem,
                filename=file_path.name,
                path=file_path,
                sha256=hashlib.sha256(data).hexdigest(),
                size_bytes=len(data),
                media_type=media_type,
            )
        )
    return artifacts


class SEDGSAdapter:
    """Adapter executing full A+B1+B2+C SE-DGS training (gsplat or PyTorch CUDA)."""

    engine_key: str = "se_dgs_gsplat"

    def capability_spec(self) -> EngineCapabilitySpec:
        return EngineCapabilitySpec(
            engine_key=self.engine_key,
            display_name="SE-DGS v1.5 有符号多视证据双粒度 3DGS",
            supported_kinds=(JobKind.SPLAT,),
            min_vram_gb=6,
            requires_gpu=True,
            is_mock=False,
            param_schema={
                "type": "object",
                "properties": {
                    "steps": {"type": "integer", "minimum": 50, "default": 7000},
                    "local_max_steps": {"type": "integer", "minimum": 50, "default": 450},
                    "max_side": {"type": "integer", "minimum": 96, "default": 256},
                    "lambda_metric": {"type": "number", "default": 0.20},
                    "lambda_ordinal": {"type": "number", "default": 0.05},
                    "lambda_surface": {"type": "number", "default": 0.01},
                    "eta_max": {"type": "number", "default": 0.70},
                    "vis_norm_mode": {"type": "string", "default": "auto"},
                    "auto_corr_floor": {"type": "number", "default": 0.25},
                },
            },
        )

    def validate_inputs(self, job_input: EngineExecutionInput) -> None:
        if job_input.job_kind != JobKind.SPLAT:
            raise EngineValidationError("SEDGSAdapter requires job_kind=splat")
        if len(job_input.input_paths) < 3 and not job_input.params.get("scene_dir"):
            raise EngineValidationError(
                "At least 3 input images or params.scene_dir are required for SE-DGS"
            )

    def execute(
        self,
        job_input: EngineExecutionInput,
        on_progress: ProgressCallback | None = None,
    ) -> EngineExecutionResult:
        started = time.perf_counter()
        self.validate_inputs(job_input)
        ensure_runtime_env()

        params = dict(job_input.params or {})
        job_input.output_dir.mkdir(parents=True, exist_ok=True)
        requested_steps = int(params.get("steps", 7000))

        # When running the full SE-DGS ablation recipe on a prepared Nerfstudio/COLMAP
        # dataset with gsplat compiled (cloud A100/Pro6000/T4), invoke train_se_dgs.py.
        if params.get("scene_dir") and has_gsplat():
            if on_progress is not None:
                on_progress(10, "se_dgs:gsplat_launch")
            cmd = [
                sys.executable,
                "-m",
                "scripts.train_se_dgs",
                "--scene-dir",
                str(params["scene_dir"]),
                "--output-dir",
                str(job_input.output_dir),
                "--mode",
                str(params.get("mode", "G5_se_dgs")),
                "--steps",
                str(requested_steps),
                "--lambda-metric",
                str(float(params.get("lambda_metric", 0.20))),
                "--lambda-ordinal",
                str(float(params.get("lambda_ordinal", 0.05))),
                "--lambda-surface",
                str(float(params.get("lambda_surface", 0.01))),
                "--eta-max",
                str(float(params.get("eta_max", 0.70))),
                "--vis-norm-mode",
                str(params.get("vis_norm_mode", "auto")),
                "--auto-corr-floor",
                str(float(params.get("auto_corr_floor", 0.25))),
            ]
            if params.get("da3_raw"):
                cmd.extend(["--da3-raw", str(params["da3_raw"])])
            completed = subprocess.run(cmd, capture_output=True, text=True, check=False)
            if completed.returncode != 0:
                detail = (completed.stderr or completed.stdout or "").strip()[-800:]
                raise EngineExecutionError(
                    f"se_dgs_gsplat failed ({completed.returncode}): {detail}"
                )
            if on_progress is not None:
                on_progress(100, "se_dgs:done")
            return EngineExecutionResult(
                artifacts=_collect_se_dgs_artifacts(job_input.output_dir),
                metrics={"steps": requested_steps, "backend": "gsplat"},
                duration_ms=max(1, int((time.perf_counter() - started) * 1000)),
                summary="SE-DGS v1.5 gsplat reconstruction completed",
            )

        # End-to-end pipeline: images -> PyCOLMAP -> Prior -> B1/B2/C -> 3DGS -> PLY/SOG/GLB
        from src.workers.se_dgs_pipeline import run_se_dgs_pipeline

        local_cap = int(params.get("local_max_steps", 450))
        effective_steps = requested_steps if has_gsplat() else min(requested_steps, local_cap)
        raw_strides = params.get("ordinal_strides", [4, 8, 16])
        ordinal_strides = tuple(int(s) for s in raw_strides)

        manifest = run_se_dgs_pipeline(
            list(job_input.input_paths),
            job_input.output_dir,
            steps=effective_steps,
            max_side=int(params.get("max_side", 256)),
            seed=int(params.get("seed", 42)),
            lambda_metric=float(params.get("lambda_metric", 0.20)),
            lambda_ordinal=float(params.get("lambda_ordinal", 0.05)),
            lambda_surface=float(params.get("lambda_surface", 0.01)),
            eta_max=float(params.get("eta_max", 0.70)),
            min_parallax_deg=float(params.get("min_parallax_deg", 12.0)),
            max_good_deg=float(params.get("max_good_deg", 75.0)),
            photo_sigma=float(params.get("photo_sigma", 0.10)),
            vis_norm_mode=str(params.get("vis_norm_mode", "auto")),
            auto_corr_floor=float(params.get("auto_corr_floor", 0.25)),
            min_vis_score=float(params.get("min_vis_score", 0.60)),
            min_vis_agree_ratio=float(params.get("min_vis_agree_ratio", 0.55)),
            surface_alpha_thresh=float(params.get("surface_alpha_threshold", 0.0)),
            ordinal_strides=ordinal_strides,
            da3_raw_path=Path(params["da3_raw"]) if params.get("da3_raw") else None,
            camera_calibration_path=(
                Path(params["camera_calibration"]) if params.get("camera_calibration") else None
            ),
            splat_transform_cli=Path(params["splat_cli"]) if params.get("splat_cli") else None,
            progress_cb=on_progress,
        )

        metrics = dict(manifest.get("metrics") or {})
        colmap_info = manifest.get("colmap") or {}
        metrics["requested_steps"] = requested_steps
        metrics["steps"] = effective_steps
        metrics["is_degraded"] = 1 if effective_steps < requested_steps else 0
        metrics["is_mock"] = 0
        metrics["engine"] = self.engine_key
        metrics["prior_source"] = str(manifest.get("prior_source", ""))
        metrics["rasterizer_backend"] = str(manifest.get("rasterizer_backend", ""))
        metrics["input_count"] = len(job_input.input_paths)
        metrics["registered_count"] = int(colmap_info.get("registered_images") or 0)
        metrics["elapsed_sec"] = round(
            float(manifest.get("total_seconds", time.perf_counter() - started)), 2
        )

        return EngineExecutionResult(
            artifacts=_collect_se_dgs_artifacts(job_input.output_dir),
            metrics={k: v for k, v in metrics.items() if isinstance(v, (int, float, str))},
            duration_ms=max(1, int((time.perf_counter() - started) * 1000)),
            summary=(
                f"SE-DGS v1.5 real reconstruction completed "
                f"({metrics.get('gaussians', 0)} Gaussians, "
                f"{metrics.get('rasterizer_backend', 'cuda')})"
            ),
        )
