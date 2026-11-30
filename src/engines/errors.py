"""Typed exception hierarchy for the independent model engine layer."""


class EngineError(Exception):
    """Base exception raised by model adapters and registry operations."""


class EngineNotFoundError(EngineError):
    """Raised when a requested engine key or recipe is not registered."""


class EngineValidationError(EngineError):
    """Raised when input files or parameters fail adapter validation."""


class EngineExecutionError(EngineError):
    """Raised when an adapter fails during execution."""
