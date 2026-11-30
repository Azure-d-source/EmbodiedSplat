"""Health probe response data schemas."""

from __future__ import annotations

from pydantic import BaseModel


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
