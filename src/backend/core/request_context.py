"""Per-request correlation ID context tracking."""

from __future__ import annotations

from contextvars import ContextVar, Token
from uuid import uuid4

_request_id_var: ContextVar[str] = ContextVar("embodiedsplat_request_id", default="req_system")


def new_request_id() -> str:
    """Generate a traceable request identifier."""
    return f"req_{uuid4().hex[:16]}"


def get_request_id() -> str:
    """Return the active request ID for the current execution context."""
    return _request_id_var.get()


def set_request_id(request_id: str) -> Token[str]:
    """Bind a request ID to the current async/thread context."""
    return _request_id_var.set(request_id)


def reset_request_id(token: Token[str]) -> None:
    """Restore the previous request ID context."""
    _request_id_var.reset(token)
