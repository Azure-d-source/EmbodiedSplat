"""Core contracts and data structures for pluggable model engines."""

from collections.abc import Callable
from enum import StrEnum
from pathlib import Path
from typing import Any, Protocol

from pydantic import BaseModel, ConfigDict, Field


class JobKind(StrEnum):
    """Supported compute job kinds across the EmbodiedSplat pipeline."""

    POINT_CLOUD = "point_cloud"
    DA3_PURIFY = "da3_purify"
    SPLAT = "splat"
    EVALUATE = "evaluate"
    NBV_PLAN = "nbv_plan"


class EngineCapabilitySpec(BaseModel):
    """Declarative hardware and capability metadata for a model adapter."""

    model_config = ConfigDict(frozen=True)

    engine_key: str
    display_name: str
    supported_kinds: tuple[JobKind, ...]
    min_vram_gb: int = Field(ge=0)
    requires_gpu: bool = False
    is_mock: bool = False
    param_schema: dict[str, Any] = Field(default_factory=dict)


class HardwareProfile(BaseModel):
    """Hardware profile reported by a worker node or local executor."""

    model_config = ConfigDict(frozen=True)

    profile_name: str
    vram_gb: int = Field(ge=0)
    has_gpu: bool = False
    is_mock: bool = False
    supported_engines: tuple[str, ...] = ()


class EngineExecutionInput(BaseModel):
    """Normalized execution payload passed into any ModelAdapter."""

    job_id: str
    job_kind: JobKind
    recipe_version: str
    input_paths: list[Path] = Field(default_factory=list)
    output_dir: Path
    params: dict[str, Any] = Field(default_factory=dict)
    metadata: dict[str, Any] = Field(default_factory=dict)


class ArtifactSpec(BaseModel):
    """Generated output artifact verified by SHA-256 and byte length."""

    model_config = ConfigDict(frozen=True)

    kind: str
    filename: str
    path: Path
    sha256: str
    size_bytes: int = Field(ge=0)
    media_type: str


class EngineExecutionResult(BaseModel):
    """Standardized output payload returned by any ModelAdapter."""

    artifacts: list[ArtifactSpec] = Field(default_factory=list)
    metrics: dict[str, float | int | str] = Field(default_factory=dict)
    duration_ms: int = Field(ge=0)
    summary: str


ProgressCallback = Callable[[int, str], None]


class ModelAdapter(Protocol):
    """Protocol implemented by every vision, NBV, reconstruction, or mock engine."""

    engine_key: str

    def capability_spec(self) -> EngineCapabilitySpec:
        """Return static capability and minimum VRAM requirements."""
        ...

    def validate_inputs(self, job_input: EngineExecutionInput) -> None:
        """Validate input files and parameters before execution."""
        ...

    def execute(
        self,
        job_input: EngineExecutionInput,
        on_progress: ProgressCallback | None = None,
    ) -> EngineExecutionResult:
        """Run the engine and return verified artifacts and metrics."""
        ...
