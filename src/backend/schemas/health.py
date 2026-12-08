"""Health probe response data schemas."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, PositiveFloat, PositiveInt


class LivenessData(BaseModel):
    """Payload returned by /api/v1/health/live."""

    status: str
    version: str
    profile: str


class ReadinessChecks(BaseModel):
    """Component readiness checks reported by /api/v1/health/ready."""

    database: str
    database_dialect: str
    storage: str
    engines_registered: int


class ReadinessData(BaseModel):
    """Payload returned by /api/v1/health/ready."""

    status: str
    version: str
    profile: str
    checks: ReadinessChecks
    registered_engines: list[str]


class GpuBenchmark(BaseModel):
    """Recorded CUDA FP32 matrix multiplication measurement for this physical GPU."""

    measured_at: datetime
    matrix_size: PositiveInt
    samples: PositiveInt
    fp32_tflops: PositiveFloat


class GpuSample(BaseModel):
    """Device-wide readings from NVIDIA's locally installed driver utility."""

    name: str
    utilization_pct: int | None
    memory_used_mib: int | None
    memory_total_mib: int | None
    power_w: float | None
    temperature_c: int | None
    compute_capability: str | None
    sampled_at: datetime
    benchmark: GpuBenchmark | None = None


class GpuTelemetryData(BaseModel):
    gpu: GpuSample | None
