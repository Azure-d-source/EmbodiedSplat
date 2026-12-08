"""Read local GPU driver telemetry and match benchmark evidence to the same card."""

from __future__ import annotations

import csv
import subprocess
from datetime import UTC, datetime
from math import isfinite
from pathlib import Path
from threading import Lock
from time import monotonic

from ..schemas.health import GpuBenchmark, GpuSample

BENCHMARK_FILE = "replay-gpu-benchmark.json"


class GpuBenchmarkRecord(GpuBenchmark):
    gpu_uuid: str


def _optional_int(value: str) -> int | None:
    return int(value) if value.isdecimal() else None


def _optional_float(value: str) -> float | None:
    try:
        number = float(value)
        return number if isfinite(number) else None
    except ValueError:
        return None


def _read_benchmark(path: Path) -> GpuBenchmarkRecord | None:
    try:
        return GpuBenchmarkRecord.model_validate_json(path.read_bytes())
    except (OSError, ValueError):
        return None


class GpuTelemetryProbe:
    def __init__(self, data_dir: Path) -> None:
        self._benchmark_path = data_dir / BENCHMARK_FILE
        self._lock = Lock()
        self._sample: GpuSample | None = None
        self._next_sample_at = 0.0

    def read(self) -> GpuSample | None:
        with self._lock:
            if monotonic() >= self._next_sample_at:
                self._sample = self._collect()
                self._next_sample_at = monotonic() + 1.5
            return self._sample

    def _collect(self) -> GpuSample | None:
        try:
            result = subprocess.run(
                [
                    "nvidia-smi",
                    "--query-gpu=uuid,name,utilization.gpu,memory.used,memory.total,"
                    "power.draw,temperature.gpu,compute_cap",
                    "--format=csv,noheader,nounits",
                ],
                capture_output=True,
                encoding="utf-8",
                errors="replace",
                timeout=2,
                check=True,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        except (OSError, subprocess.SubprocessError):
            return None

        rows = [
            [value.strip() for value in row]
            for row in csv.reader(result.stdout.splitlines(), skipinitialspace=True)
            if len(row) == 8 and row[0].startswith("GPU-")
        ]
        if not rows:
            return None

        benchmark = _read_benchmark(self._benchmark_path)
        if benchmark is not None:
            matches = [row for row in rows if row[0].casefold() == benchmark.gpu_uuid.casefold()]
            row = matches[0] if matches else rows[0]
        else:
            row = rows[0]
        uuid, name, utilization, used, total, power, temperature, capability = row
        measured = None
        if benchmark is not None and uuid.casefold() == benchmark.gpu_uuid.casefold():
            measured = GpuBenchmark.model_validate(benchmark.model_dump(exclude={"gpu_uuid"}))

        return GpuSample(
            name=name,
            utilization_pct=_optional_int(utilization),
            memory_used_mib=_optional_int(used),
            memory_total_mib=_optional_int(total),
            power_w=_optional_float(power),
            temperature_c=_optional_int(temperature),
            compute_capability=capability if capability.replace(".", "", 1).isdecimal() else None,
            sampled_at=datetime.now(UTC),
            benchmark=measured,
        )
