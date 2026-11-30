"""Deterministic CPU-only mock engine for GPU-free testing and offline demos."""

from __future__ import annotations

import hashlib
import json
import struct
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


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _minimal_glb_bytes() -> bytes:
    """Create a valid minimal binary glTF 2.0 container for mock point-cloud tests."""
    gltf_json = json.dumps(
        {
            "asset": {"version": "2.0", "generator": "EmbodiedSplat-MockEngine"},
            "scene": 0,
            "scenes": [{"nodes": []}],
        },
        separators=(",", ":"),
    ).encode("utf-8")
    pad = (4 - (len(gltf_json) % 4)) % 4
    padded_json = gltf_json + (b" " * pad)
    total_length = 12 + 8 + len(padded_json)
    header = struct.pack("<III", 0x46546C67, 2, total_length)
    chunk_header = struct.pack("<II", len(padded_json), 0x4E4F534A)
    return header + chunk_header + padded_json


def _minimal_ply_bytes() -> bytes:
    """Create a minimal valid ASCII PLY point/splat file."""
    return (
        b"ply\n"
        b"format ascii 1.0\n"
        b"comment EmbodiedSplat MockEngine\n"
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
            display_name="Deterministic Mock Pipeline",
            supported_kinds=self._SUPPORTED,
            min_vram_gb=0,
            requires_gpu=False,
            is_mock=True,
            param_schema={
                "type": "object",
                "properties": {
                    "target_points": {"type": "integer", "minimum": 100, "default": 1024},
                    "steps": {"type": "integer", "minimum": 10, "default": 200},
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
            on_progress(25, f"mock:{job_input.job_kind}:prepare")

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

        metrics: dict[str, float | int | str] = {
            "engine": self.engine_key,
            "input_count": len(job_input.input_paths),
        }

        if job_input.job_kind == JobKind.POINT_CLOUD:
            write_artifact(
                "point_cloud_glb",
                "scene.glb",
                _minimal_glb_bytes(),
                "model/gltf-binary",
            )
            metrics["point_count"] = int(job_input.params.get("target_points", 1024))
        elif job_input.job_kind == JobKind.DA3_PURIFY:
            write_artifact(
                "purified_points_ply",
                "purified_points3d.ply",
                _minimal_ply_bytes(),
                "application/octet-stream",
            )
            metrics["purified_points"] = int(job_input.params.get("target_points", 25000))
        elif job_input.job_kind == JobKind.SPLAT:
            write_artifact(
                "gaussian_ply",
                "scene.ply",
                _minimal_ply_bytes(),
                "application/octet-stream",
            )
            metrics["steps"] = int(job_input.params.get("steps", 200))
            metrics["psnr_mean"] = 28.45
            metrics["ssim_mean"] = 0.912
        elif job_input.job_kind == JobKind.EVALUATE:
            eval_payload = json.dumps(
                {
                    "job_id": job_input.job_id,
                    "recipe_version": job_input.recipe_version,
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
            on_progress(100, f"mock:{job_input.job_kind}:done")

        elapsed_ms = max(1, int((time.perf_counter() - started) * 1000))
        return EngineExecutionResult(
            artifacts=artifacts,
            metrics=metrics,
            duration_ms=elapsed_ms,
            summary=f"Mock execution succeeded for {job_input.job_kind}",
        )
