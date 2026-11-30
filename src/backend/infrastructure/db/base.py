"""Declarative ORM base class and portable identity/timestamp helpers."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy.orm import DeclarativeBase


def utc_now() -> datetime:
    """Return current timezone-aware UTC datetime."""
    return datetime.now(UTC)


def new_id() -> str:
    """Generate a 32-char lowercase UUID4 hex identifier."""
    return uuid4().hex


class Base(DeclarativeBase):
    """Shared SQLAlchemy 2.0 DeclarativeBase for all v2 backend ORM models."""
