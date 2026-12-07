"""Independent model engine abstraction layer for EmbodiedSplat."""

import os

os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")

from .contracts import (
    ArtifactSpec,
    EngineCapabilitySpec,
    EngineExecutionInput,
    EngineExecutionResult,
    HardwareProfile,
    JobKind,
    ModelAdapter,
)
from .errors import (
    EngineError,
    EngineExecutionError,
    EngineNotFoundError,
    EngineValidationError,
)
from .registry import (
    CapabilityMatchResult,
    ModelRegistry,
    RecipeSpec,
    create_default_registry,
)

__all__ = [
    "ArtifactSpec",
    "CapabilityMatchResult",
    "EngineCapabilitySpec",
    "EngineError",
    "EngineExecutionError",
    "EngineExecutionInput",
    "EngineExecutionResult",
    "EngineNotFoundError",
    "EngineValidationError",
    "HardwareProfile",
    "JobKind",
    "ModelAdapter",
    "ModelRegistry",
    "RecipeSpec",
    "create_default_registry",
]
