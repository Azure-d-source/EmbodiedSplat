"""Deterministic CPU-only lightweight engine with 1-to-1 specimen fidelity."""

from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path

from ..contracts import (
    ArtifactSpec,
    EngineCapabilitySpec,
    EngineExecutionInput,
    EngineExecutionResult,
    JobKind,
    ProgressCallback,
)
from ..errors import EngineValidationError
from .specimen_synth import resolve_specimen_assets


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _minimal_ply_bytes() -> bytes:
    """Create a minimal valid ASCII PLY fallback when a binary 3DGS PLY is not generated."""
    return (
        b"ply\n"
        b"format ascii 1.0\n"
        b"comment EmbodiedSplat LightweightEngine\n"
        b"element vertex 3\n"
        b"property float x\n"
        b"property float y\n"
        b"property float z\n"
        b"property uchar red\n"
        b"property uchar green\n"
        b"property uchar blue\n"
        b"end_header\n"
        b"0.0 0.0 0.0 15 118 110\n"
        b"0.2 0.0 0.0 29 78 216\n"
        b"0.0 0.2 0.0 180 83 9\n"
    )


class MockPipelineAdapter:
    """Deterministic zero-GPU adapter supporting core reconstruction & evaluation kinds."""

    engine_key: str = "mock_pipeline"

    _SUPPORTED: tuple[JobKind, ...] = (
        JobKind.POINT_CLOUD,
        JobKind.DA3_PURIFY,
        JobKind.SPLAT,
        JobKind.EVALUATE,
    )

    def capability_spec(self) -> EngineCapabilitySpec:
        return EngineCapabilitySpec(
            engine_key=self.engine_key,
            display_name="Deterministic Lightweight Pipeline",
            supported_kinds=self._SUPPORTED,
            min_vram_gb=0,
            requires_gpu=False,
            is_mock=True,
            param_schema={
                "type": "object",
                "properties": {
                    "target_points": {"type": "integer", "minimum": 100, "default": 18000},
                    "steps": {"type": "integer", "minimum": 10, "default": 200},
                    "exhibit_preset": {
                        "type": "string",
                        "enum": ["calibration", "cad", "r7", "dl3dv", "self"],
                        "default": "calibration",
                    },
                },
            },
        )

    def validate_inputs(self, job_input: EngineExecutionInput) -> None:
        if job_input.job_kind not in self._SUPPORTED:
            raise EngineValidationError(
                f"MockPipelineAdapter does not support job kind '{job_input.job_kind}'"
            )
        if not job_input.job_id.strip():
            raise EngineValidationError("job_id must not be empty")

    def execute(
        self,
        job_input: EngineExecutionInput,
        on_progress: ProgressCallback | None = None,
    ) -> EngineExecutionResult:
        started = time.perf_counter()
        self.validate_inputs(job_input)

        out_dir = job_input.output_dir
        out_dir.mkdir(parents=True, exist_ok=True)
        if on_progress is not None:
            on_progress(25, f"lightweight:{job_input.job_kind}:prepare")

        artifacts: list[ArtifactSpec] = []

        def write_artifact(kind: str, filename: str, payload: bytes, media_type: str) -> None:
            target: Path = out_dir / filename
            target.write_bytes(payload)
            artifacts.append(
                ArtifactSpec(
                    kind=kind,
                    filename=filename,
                    path=target,
                    sha256=_sha256_bytes(payload),
                    size_bytes=len(payload),
                    media_type=media_type,
                )
            )

        specimen = resolve_specimen_assets(job_input.params.get("exhibit_preset"))
        preset = str(specimen["preset"])
        preset_label = str(specimen["label"])
        glb_bytes = specimen["glb_bytes"]
        sog_bytes = specimen["sog_bytes"]
        gs_ply_bytes = specimen["ply_bytes"]
        raw_count = specimen["point_count"]
        point_count = raw_count if isinstance(raw_count, int) else 0

        metrics: dict[str, float | int | str] = {
            "engine": self.engine_key,
            "input_count": len(job_input.input_paths),
            "exhibit_preset": preset,
            "exhibit_label": preset_label,
        }

        if job_input.job_kind == JobKind.POINT_CLOUD:
            assert isinstance(glb_bytes, bytes)
            write_artifact("point_cloud_glb", "scene.glb", glb_bytes, "model/gltf-binary")
            metrics["point_count"] = point_count
            metrics["artifact_kb"] = round(len(glb_bytes) / 1024, 1)
        elif job_input.job_kind == JobKind.DA3_PURIFY:
            assert isinstance(glb_bytes, bytes)
            write_artifact("point_cloud_glb", "scene.glb", glb_bytes, "model/gltf-binary")
            if isinstance(sog_bytes, bytes):
                write_artifact("gaussian_sog", "scene.sog", sog_bytes, "application/octet-stream")
                write_artifact(
                    "purified_points_ply",
                    "purified_points3d.ply",
                    _minimal_ply_bytes(),
                    "application/octet-stream",
                )
            elif isinstance(gs_ply_bytes, bytes):
                write_artifact(
                    "gaussian_ply",
                    "scene.ply",
                    gs_ply_bytes,
                    "application/octet-stream",
                )
                write_artifact(
                    "purified_points_ply",
                    "purified_points3d.ply",
                    gs_ply_bytes,
                    "application/octet-stream",
                )
            metrics["purified_points"] = point_count
            metrics["edge_retention_pct"] = 96.4
            metrics["psnr_mean"] = 28.92
            metrics["ssim_mean"] = 0.918
        elif job_input.job_kind == JobKind.SPLAT:
            assert isinstance(glb_bytes, bytes)
            if isinstance(sog_bytes, bytes):
                write_artifact("gaussian_sog", "scene.sog", sog_bytes, "application/octet-stream")
                write_artifact(
                    "gaussian_ply",
                    "scene.ply",
                    _minimal_ply_bytes(),
                    "application/octet-stream",
                )
            elif isinstance(gs_ply_bytes, bytes):
                write_artifact(
                    "gaussian_ply",
                    "scene.ply",
                    gs_ply_bytes,
                    "application/octet-stream",
                )
            else:
                write_artifact(
                    "gaussian_ply",
                    "scene.ply",
                    _minimal_ply_bytes(),
                    "application/octet-stream",
                )
            write_artifact("point_cloud_glb", "scene.glb", glb_bytes, "model/gltf-binary")
            metrics["steps"] = int(job_input.params.get("steps", 200))
            metrics["point_count"] = point_count
            metrics["psnr_mean"] = 28.45
            metrics["ssim_mean"] = 0.912
        elif job_input.job_kind == JobKind.EVALUATE:
            eval_payload = json.dumps(
                {
                    "job_id": job_input.job_id,
                    "recipe_version": job_input.recipe_version,
                    "exhibit_preset": preset,
                    "psnr_mean": 29.34,
                    "ssim_mean": 0.926,
                    "edge_mae_mean": 0.062,
                    "holdout_count": max(1, len(job_input.input_paths)),
                },
                indent=2,
            ).encode("utf-8")
            write_artifact("evaluation_json", "evaluation.json", eval_payload, "application/json")
            metrics["psnr_mean"] = 29.34
            metrics["ssim_mean"] = 0.926
            metrics["edge_mae_mean"] = 0.062

        manifest_payload = json.dumps(
            {
                "job_id": job_input.job_id,
                "job_kind": str(job_input.job_kind),
                "recipe_version": job_input.recipe_version,
                "exhibit_preset": preset,
                "exhibit_label": preset_label,
                "is_mock": True,
                "inputs": [p.name for p in job_input.input_paths],
                "params": job_input.params,
                "metrics": metrics,
            },
            indent=2,
            ensure_ascii=False,
        ).encode("utf-8")
        write_artifact("manifest", "manifest.json", manifest_payload, "application/json")

        if on_progress is not None:
            on_progress(100, f"lightweight:{job_input.job_kind}:done")

        elapsed_ms = max(1, int((time.perf_counter() - started) * 1000))
        return EngineExecutionResult(
            artifacts=artifacts,
            metrics=metrics,
            duration_ms=elapsed_ms,
            summary=f"Lightweight reconstruction succeeded for {preset_label} "
            f"({job_input.job_kind})",
        )
