"""Local filesystem implementation of StoragePort with path-traversal protection."""

from __future__ import annotations

import os
from pathlib import Path, PurePosixPath
from uuid import uuid4


class LocalFileStorage:
    """Atomic, traversal-safe local disk storage implementation."""

    def __init__(self, root_dir: Path) -> None:
        self._root = root_dir.resolve()
        self._root.mkdir(parents=True, exist_ok=True)

    @property
    def root_dir(self) -> Path:
        return self._root

    def resolve_path(self, key: str) -> Path:
        normalized = PurePosixPath(key.replace("\\", "/"))
        if normalized.is_absolute() or ".." in normalized.parts or not normalized.parts:
            raise ValueError(f"Unsafe storage key: {key!r}")
        candidate = (self._root / Path(*normalized.parts)).resolve()
        try:
            candidate.relative_to(self._root)
        except ValueError as exc:
            raise ValueError(f"Storage key escapes root directory: {key!r}") from exc
        return candidate

    def write_bytes(self, key: str, data: bytes) -> Path:
        target = self.resolve_path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        temp_path = target.with_name(f".{target.name}.{uuid4().hex}.tmp")
        try:
            temp_path.write_bytes(data)
            os.replace(temp_path, target)
        finally:
            if temp_path.exists():
                temp_path.unlink(missing_ok=True)
        return target

    def read_bytes(self, key: str) -> bytes:
        return self.resolve_path(key).read_bytes()

    def exists(self, key: str) -> bool:
        return self.resolve_path(key).is_file()

    def delete(self, key: str) -> None:
        self.resolve_path(key).unlink(missing_ok=True)

    def check_writable(self) -> bool:
        probe_key = f".healthcheck/{uuid4().hex}.probe"
        try:
            self.write_bytes(probe_key, b"ok")
            self.delete(probe_key)
            return True
        except OSError:
            return False
