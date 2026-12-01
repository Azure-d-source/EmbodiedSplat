"""Standardized business error codes and DomainError exception."""

from __future__ import annotations

from enum import StrEnum
from typing import Any


class ErrorCode(StrEnum):
    """Canonical error code taxonomy defined by the v1 API contract."""

    OK = "OK"
    SYS_INTERNAL_ERROR = "SYS_INTERNAL_ERROR"
    INVALID_REQUEST = "INVALID_REQUEST"

    AUTH_UNAUTHORIZED = "AUTH_UNAUTHORIZED"
    AUTH_INVALID_CREDENTIALS = "AUTH_INVALID_CREDENTIALS"
    AUTH_EMAIL_EXISTS = "AUTH_EMAIL_EXISTS"

    PERM_FORBIDDEN = "PERM_FORBIDDEN"
    ORIGIN_FORBIDDEN = "ORIGIN_FORBIDDEN"

    SCENE_NOT_FOUND = "SCENE_NOT_FOUND"
    SCENE_ARCHIVED = "SCENE_ARCHIVED"

    ASSET_LIMIT_EXCEEDED = "ASSET_LIMIT_EXCEEDED"
    ASSET_INVALID_IMAGE = "ASSET_INVALID_IMAGE"
    CAPTURE_CONFLICT = "CAPTURE_CONFLICT"
    ASSET_IN_USE = "ASSET_IN_USE"
    ASSET_WITHDRAWN = "ASSET_WITHDRAWN"

    VIDEO_INVALID_FORMAT = "VIDEO_INVALID_FORMAT"
    VIDEO_FFMPEG_UNAVAILABLE = "VIDEO_FFMPEG_UNAVAILABLE"
    VIDEO_EMPTY_SELECTION = "VIDEO_EMPTY_SELECTION"

    REVISION_MIXED_LAYOUT = "REVISION_MIXED_LAYOUT"
    REVISION_EMPTY = "REVISION_EMPTY"
    REVISION_DUPLICATE_ASSET = "REVISION_DUPLICATE_ASSET"

    RECIPE_NOT_FOUND = "RECIPE_NOT_FOUND"
    RECIPE_INACTIVE = "RECIPE_INACTIVE"
    RECIPE_MIN_FRAMES_UNMET = "RECIPE_MIN_FRAMES_UNMET"

    JOB_NOT_FOUND = "JOB_NOT_FOUND"
    JOB_NOT_RERUNNABLE = "JOB_NOT_RERUNNABLE"
    JOB_NO_ELIGIBLE_WORKER = "JOB_NO_ELIGIBLE_WORKER"

    WORKER_INVALID_TOKEN = "WORKER_INVALID_TOKEN"
    WORKER_LEASE_EXPIRED = "WORKER_LEASE_EXPIRED"

    APPLICATION_SCENARIO_NOT_FOUND = "APPLICATION_SCENARIO_NOT_FOUND"
    APPLICATION_PLAN_NOT_FOUND = "APPLICATION_PLAN_NOT_FOUND"
    APPLICATION_PLAN_INVALID_STATUS = "APPLICATION_PLAN_INVALID_STATUS"


class DomainError(Exception):
    """Business/domain exception mapped to a unified ApiResponse error envelope."""

    def __init__(
        self,
        code: ErrorCode,
        message: str,
        *,
        http_status: int = 400,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.http_status = http_status
        self.details = details
