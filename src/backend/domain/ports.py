"""Abstract infrastructure ports consumed by application services."""

from __future__ import annotations

from pathlib import Path
from typing import Protocol


class StoragePort(Protocol):
    """Abstract binary storage port (LocalFS in v1, S3/OSS-ready in future)."""

    def write_bytes(self, key: str, data: bytes) -> Path:
        """Persist bytes atomically under the logical storage key."""
        ...

    def read_bytes(self, key: str) -> bytes:
        """Read bytes for the given logical storage key."""
        ...

    def exists(self, key: str) -> bool:
        """Return True if the object exists in storage."""
        ...

    def delete(self, key: str) -> None:
        """Remove an object if present."""
        ...

    def resolve_path(self, key: str) -> Path:
        """Resolve a safe local path for streaming or worker staging."""
        ...

    def check_writable(self) -> bool:
        """Verify storage root is writable for readiness checks."""
        ...


class DatabaseProbePort(Protocol):
    """Port for verifying database readiness without leaking ORM details."""

    def ping(self) -> bool:
        """Execute a lightweight connectivity check."""
        ...

    def dialect_name(self) -> str:
        """Return active SQL dialect name (e.g. sqlite, postgresql)."""
        ...
