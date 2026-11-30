"""Configuration for the Pull-mode Worker Agent."""

from __future__ import annotations

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class WorkerAgentSettings(BaseSettings):
    """Settings describing a compute node's API endpoint and hardware capabilities."""

    model_config = SettingsConfigDict(env_prefix="EMBODIEDSPLAT_WORKER_", extra="ignore")

    api_url: str = "http://127.0.0.1:8000"
    worker_token: str = ""
    worker_name: str = "local-worker"
    profile_name: str = "mock-cpu"
    vram_gb: int = Field(default=0, ge=0)
    has_gpu: bool = False
    is_mock: bool = True
    supported_engines: tuple[str, ...] = ("mock_pipeline",)
    poll_interval_seconds: float = Field(default=5.0, gt=0.0)
    work_dir: Path = Path("data/v2-worker-staging")
