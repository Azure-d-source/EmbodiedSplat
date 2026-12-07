"""ModelAdapter wrappers invoking verified vision CLI modules in src/workers/."""

from __future__ import annotations

import hashlib
import mimetypes
import os
import subprocess
import sys
import time
from pathlib import Path

from src.workers.tool_paths import (
    ensure_runtime_env,
    find_brush_executable,
    find_da3_model_dir,
    find_splat_transform_cli,
)

from ..contracts import (
    ArtifactSpec,
    EngineCapabilitySpec,
    EngineExecutionInput,
    EngineExecutionResult,
    JobKind,
    ProgressCallback,
)
from ..errors import EngineExecutionError, EngineValidationError


def _collect_output_artifacts(output_dir: Path) -> list[ArtifactSpec]:
    artifacts: list[ArtifactSpec] = []
    for file_path in sorted(output_dir.iterdir()):
        if not file_path.is_file():
            continue
        data = file_path.read_bytes()
        guessed_type, _ = mimetypes.guess_type(file_path.name)
        if file_path.suffix.lower() == ".glb":
            media_type = "model/gltf-binary"
        elif file_path.suffix.lower() in {".ply", ".sog", ".npz"}:
            media_type = "application/octet-stream"
        else:
            media_type = guessed_type or "application/octet-stream"
        artifacts.append(
            ArtifactSpec(
                kind=file_path.stem,
                filename=file_path.name,
                path=file_path,
                sha256=hashlib.sha256(data).hexdigest(),
                size_bytes=len(data),
                media_type=media_type,
            )
        )
    return artifacts


def _run_cli(command: list[str], *, engine_key: str) -> None:
    ensure_runtime_env()
    env = os.environ.copy()
    env.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")
    completed = subprocess.run(command, capture_output=True, text=True, check=False, env=env)
    if completed.returncode != 0:
        detail = (completed.stderr or completed.stdout or "").strip()[-800:]
        raise EngineExecutionError(f"{engine_key} failed (code {completed.returncode}): {detail}")


class DA3PointCloudAdapter:
    """Adapter for src.workers.point_cloud (DA3-BASE depth & point cloud fusion)."""

    engine_key: str = "da3_pointcloud"

    def capability_spec(self) -> EngineCapabilitySpec:
        return EngineCapabilitySpec(
            engine_key=self.engine_key,
            display_name="DA3-BASE 多视角点云推理",
            supported_kinds=(JobKind.POINT_CLOUD,),
            min_vram_gb=4,
            requires_gpu=True,
            is_mock=False,
            param_schema={
                "type": "object",
                "properties": {
                    "with_depth": {"type": "boolean", "default": True},
                    "with_raw": {"type": "boolean", "default": False},
                },
            },
        )

    def validate_inputs(self, job_input: EngineExecutionInput) -> None:
        if job_input.job_kind != JobKind.POINT_CLOUD:
            raise EngineValidationError("DA3PointCloudAdapter requires job_kind=point_cloud")
        if not job_input.input_paths:
            raise EngineValidationError("At least 1 input image is required for DA3 point cloud")

    def execute(
        self,
        job_input: EngineExecutionInput,
        on_progress: ProgressCallback | None = None,
    ) -> EngineExecutionResult:
        started = time.perf_counter()
        self.validate_inputs(job_input)
        resolved_model = find_da3_model_dir(job_input.params.get("model_dir"))
        if resolved_model is None:
            raise EngineValidationError("ORBIT_DA3_MODEL or params.model_dir is required")
        model_dir = str(resolved_model)

        python_exe = str(
            job_input.params.get("python_exe")
            or os.environ.get("ORBIT_DA3_PY")
            or sys.executable
        )
        job_input.output_dir.mkdir(parents=True, exist_ok=True)
        if on_progress is not None:
            on_progress(10, "da3:launch")

        cmd = [
            python_exe,
            "-m",
            "src.workers.point_cloud",
            "--model-dir",
            model_dir,
            "--output-dir",
            str(job_input.output_dir),
        ]
        if job_input.params.get("with_depth", True):
            cmd.append("--with-depth")
        if job_input.params.get("with_raw", False):
            cmd.append("--with-raw")
        cmd.extend(str(p) for p in job_input.input_paths)
        _run_cli(cmd, engine_key=self.engine_key)

        if on_progress is not None:
            on_progress(100, "da3:done")

        return EngineExecutionResult(
            artifacts=_collect_output_artifacts(job_input.output_dir),
            metrics={"input_count": len(job_input.input_paths)},
            duration_ms=max(1, int((time.perf_counter() - started) * 1000)),
            summary="DA3-BASE point cloud fusion completed",
        )


class DA3PurifySim3Adapter:
    """Adapter for src.workers.da3_to_colmap_init (Edge-preserving DA3 purification + Sim3)."""

    engine_key: str = "da3_purify_sim3"

    def capability_spec(self) -> EngineCapabilitySpec:
        return EngineCapabilitySpec(
            engine_key=self.engine_key,
            display_name="保边型 DA3 净化与 Sim3 注入",
            supported_kinds=(JobKind.DA3_PURIFY,),
            min_vram_gb=2,
            requires_gpu=False,
            is_mock=False,
            param_schema={
                "type": "object",
                "properties": {
                    "mode": {"type": "string", "default": "edge-preserving"},
                    "target_points": {"type": "integer", "default": 25000},
                    "seed": {"type": "integer", "default": 42},
                },
            },
        )

    def validate_inputs(self, job_input: EngineExecutionInput) -> None:
        if job_input.job_kind != JobKind.DA3_PURIFY:
            raise EngineValidationError("DA3PurifySim3Adapter requires job_kind=da3_purify")
        for required_key in ("base_registration_dir", "raw_npz", "train_images_list"):
            if not job_input.params.get(required_key):
                raise EngineValidationError(f"params.{required_key} is required for DA3 purify")

    def execute(
        self,
        job_input: EngineExecutionInput,
        on_progress: ProgressCallback | None = None,
    ) -> EngineExecutionResult:
        started = time.perf_counter()
        self.validate_inputs(job_input)
        job_input.output_dir.mkdir(parents=True, exist_ok=True)
        if on_progress is not None:
            on_progress(15, "purify:launch")

        cmd = [
            sys.executable,
            "-m",
            "src.workers.da3_to_colmap_init",
            "--base-registration-dir",
            str(job_input.params["base_registration_dir"]),
            "--raw-npz",
            str(job_input.params["raw_npz"]),
            "--train-images-list",
            str(job_input.params["train_images_list"]),
            "--output-registration-dir",
            str(job_input.output_dir),
            "--mode",
            str(job_input.params.get("mode", "edge-preserving")),
            "--target-points",
            str(int(job_input.params.get("target_points", 25000))),
            "--seed",
            str(int(job_input.params.get("seed", 42))),
        ]
        if job_input.params.get("holdout_list"):
            cmd.extend(["--holdout-list", str(job_input.params["holdout_list"])])
        _run_cli(cmd, engine_key=self.engine_key)

        if on_progress is not None:
            on_progress(100, "purify:done")

        return EngineExecutionResult(
            artifacts=_collect_output_artifacts(job_input.output_dir),
            metrics={"target_points": int(job_input.params.get("target_points", 25000))},
            duration_ms=max(1, int((time.perf_counter() - started) * 1000)),
            summary="Edge-preserving DA3 Sim3 initialization completed",
        )


class Brush3DGSAdapter:
    """Adapter for src.workers.reconstruct_gaussians (PyCOLMAP + Brush + SplatTransform SOG)."""

    engine_key: str = "brush_3dgs"

    def capability_spec(self) -> EngineCapabilitySpec:
        return EngineCapabilitySpec(
            engine_key=self.engine_key,
            display_name="Brush v0.3.0 3DGS 与 SOG 压缩",
            supported_kinds=(JobKind.SPLAT,),
            min_vram_gb=6,
            requires_gpu=True,
            is_mock=False,
            param_schema={
                "type": "object",
                "properties": {
                    "steps": {"type": "integer", "minimum": 100, "default": 8000},
                    "ssim_weight": {"type": "number", "default": 0.2},
                },
            },
        )

    def validate_inputs(self, job_input: EngineExecutionInput) -> None:
        if job_input.job_kind != JobKind.SPLAT:
            raise EngineValidationError("Brush3DGSAdapter requires job_kind=splat")
        if len(job_input.input_paths) < 3:
            raise EngineValidationError("At least 3 input images are required for 3DGS")

    def execute(
        self,
        job_input: EngineExecutionInput,
        on_progress: ProgressCallback | None = None,
    ) -> EngineExecutionResult:
        started = time.perf_counter()
        self.validate_inputs(job_input)
        resolved_brush = find_brush_executable(job_input.params.get("brush_exe"))
        if resolved_brush is None:
            raise EngineValidationError("ORBIT_BRUSH or params.brush_exe is required")
        brush_exe = str(resolved_brush)

        python_exe = str(
            job_input.params.get("python_exe")
            or os.environ.get("ORBIT_GS_PY")
            or sys.executable
        )
        job_input.output_dir.mkdir(parents=True, exist_ok=True)
        if on_progress is not None:
            on_progress(10, "3dgs:launch")

        cmd = [
            python_exe,
            "-m",
            "src.workers.reconstruct_gaussians",
            "--brush-exe",
            brush_exe,
            "--steps",
            str(int(job_input.params.get("steps", 8000))),
            "--ssim-weight",
            str(float(job_input.params.get("ssim_weight", 0.2))),
            "--output-dir",
            str(job_input.output_dir),
        ]
        resolved_sog = find_splat_transform_cli(job_input.params.get("splat_cli"))
        if resolved_sog is not None:
            cmd.extend(["--splat-transform-cli", str(resolved_sog)])
        cmd.extend(str(p) for p in job_input.input_paths)
        _run_cli(cmd, engine_key=self.engine_key)

        if on_progress is not None:
            on_progress(100, "3dgs:done")

        return EngineExecutionResult(
            artifacts=_collect_output_artifacts(job_input.output_dir),
            metrics={"steps": int(job_input.params.get("steps", 8000))},
            duration_ms=max(1, int((time.perf_counter() - started) * 1000)),
            summary="Brush 3DGS reconstruction completed",
        )


class RenderEvaluatorAdapter:
    """Adapter for src.workers.evaluate_renderings (PSNR / SSIM / Strong-Edge MAE)."""

    engine_key: str = "render_evaluator"

    def capability_spec(self) -> EngineCapabilitySpec:
        return EngineCapabilitySpec(
            engine_key=self.engine_key,
            display_name="固定留出视角渲染质量评测器",
            supported_kinds=(JobKind.EVALUATE,),
            min_vram_gb=0,
            requires_gpu=False,
            is_mock=False,
            param_schema={
                "type": "object",
                "properties": {
                    "reference_dir": {"type": "string"},
                    "render_dir": {"type": "string"},
                    "holdout_list": {"type": "string"},
                },
            },
        )

    def validate_inputs(self, job_input: EngineExecutionInput) -> None:
        if job_input.job_kind != JobKind.EVALUATE:
            raise EngineValidationError("RenderEvaluatorAdapter requires job_kind=evaluate")
        for key in ("reference_dir", "render_dir", "holdout_list"):
            if not job_input.params.get(key):
                raise EngineValidationError(f"params.{key} is required for render evaluation")

    def execute(
        self,
        job_input: EngineExecutionInput,
        on_progress: ProgressCallback | None = None,
    ) -> EngineExecutionResult:
        started = time.perf_counter()
        self.validate_inputs(job_input)
        job_input.output_dir.mkdir(parents=True, exist_ok=True)
        out_json = job_input.output_dir / "evaluation.json"
        if on_progress is not None:
            on_progress(20, "eval:launch")

        cmd = [
            sys.executable,
            "-m",
            "src.workers.evaluate_renderings",
            "--reference-dir",
            str(job_input.params["reference_dir"]),
            "--render-dir",
            str(job_input.params["render_dir"]),
            "--holdout-list",
            str(job_input.params["holdout_list"]),
            "--output",
            str(out_json),
        ]
        _run_cli(cmd, engine_key=self.engine_key)

        if on_progress is not None:
            on_progress(100, "eval:done")

        return EngineExecutionResult(
            artifacts=_collect_output_artifacts(job_input.output_dir),
            metrics={"output_file": out_json.name},
            duration_ms=max(1, int((time.perf_counter() - started) * 1000)),
            summary="Holdout rendering evaluation completed",
        )
