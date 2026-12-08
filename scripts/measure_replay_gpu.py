"""Record a CUDA FP32 matrix multiplication sample for the local demo GPU."""

from __future__ import annotations

import os
from datetime import UTC, datetime
from statistics import median

from src.backend.core.config import Settings
from src.backend.infrastructure.gpu_telemetry import BENCHMARK_FILE, GpuBenchmarkRecord


def main() -> None:
    import torch

    if not torch.cuda.is_available():
        raise SystemExit("CUDA is unavailable in this Python environment.")
    if os.environ.get("TORCH_ALLOW_TF32_CUBLAS_OVERRIDE") == "1":
        raise SystemExit("Unset TORCH_ALLOW_TF32_CUBLAS_OVERRIDE to measure FP32 with TF32 off.")
    torch.set_float32_matmul_precision("highest")
    device = torch.cuda.current_device()
    properties = torch.cuda.get_device_properties(device)
    size = 4096
    samples = 20
    left = torch.randn((size, size), device=device, dtype=torch.float32)
    right = torch.randn_like(left)
    result = torch.empty_like(left)
    for _ in range(5):
        torch.mm(left, right, out=result)
    torch.cuda.synchronize(device)

    events = [torch.cuda.Event(enable_timing=True) for _ in range(samples + 1)]
    for start in events[:-1]:
        start.record()
        torch.mm(left, right, out=result)
    events[-1].record()
    events[-1].synchronize()
    elapsed_ms = median(
        start.elapsed_time(end) for start, end in zip(events[:-1], events[1:], strict=True)
    )
    measurement = GpuBenchmarkRecord(
        gpu_uuid=f"GPU-{properties.uuid}",
        measured_at=datetime.now(UTC),
        matrix_size=size,
        samples=samples,
        fp32_tflops=round(2 * size**3 / (elapsed_ms / 1000) / 1e12, 3),
    )
    path = Settings().data_dir / BENCHMARK_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(measurement.model_dump_json(indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)
    print(f"{properties.name}: {measurement.fp32_tflops:.2f} TFLOP/s (FP32 GEMM), {path}")


if __name__ == "__main__":
    main()
