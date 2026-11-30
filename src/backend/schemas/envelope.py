"""Unified ApiResponse envelope and pagination metadata definitions."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, Field

from ..core.errors import ErrorCode
from ..core.request_context import get_request_id


def _utc_timestamp() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class PaginationMeta(BaseModel):
    """Standard pagination descriptor embedded inside meta.pagination."""

    page: int = Field(ge=1)
    page_size: int = Field(ge=1)
    total: int = Field(ge=0)
    has_more: bool


class ResponseMeta(BaseModel):
    """Metadata block present in every API envelope."""

    timestamp: str = Field(default_factory=_utc_timestamp)
    pagination: PaginationMeta | None = None
    details: dict[str, Any] | None = None
    fields: list[str] | None = None


class ApiResponse[T](BaseModel):
    """Unified JSON response envelope across all /api/v1 endpoints."""

    code: str = ErrorCode.OK.value
    message: str = "success"
    data: T | None = None
    meta: ResponseMeta = Field(default_factory=ResponseMeta)
    request_id: str = Field(default_factory=get_request_id)


def build_success_response[T](
    data: T,
    *,
    message: str = "success",
    pagination: PaginationMeta | None = None,
    details: dict[str, Any] | None = None,
) -> ApiResponse[T]:
    """Construct a standard success envelope bound to the current request_id."""
    return ApiResponse[T](
        code=ErrorCode.OK.value,
        message=message,
        data=data,
        meta=ResponseMeta(pagination=pagination, details=details),
        request_id=get_request_id(),
    )


def build_error_response(
    code: ErrorCode,
    message: str,
    *,
    details: dict[str, Any] | None = None,
    fields: list[str] | None = None,
) -> ApiResponse[None]:
    """Construct a standard error envelope bound to the current request_id."""
    return ApiResponse[None](
        code=code.value,
        message=message,
        data=None,
        meta=ResponseMeta(details=details, fields=fields),
        request_id=get_request_id(),
    )
