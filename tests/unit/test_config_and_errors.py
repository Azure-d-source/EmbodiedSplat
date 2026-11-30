"""Unit tests for dual-mode Settings, LocalFileStorage, and DomainError."""

from __future__ import annotations

from pathlib import Path

import pytest

from src.backend.core.config import AppProfile, Settings
from src.backend.infrastructure.storage.local_fs import LocalFileStorage


def test_settings_local_demo_defaults(tmp_path: Path) -> None:
    settings = Settings(data_dir=tmp_path)
    assert settings.app_profile == AppProfile.LOCAL_DEMO
    assert settings.demo_login_enabled is True
    assert settings.secure_cookies is False
    assert settings.resolved_database_url.startswith("sqlite:///")
    assert settings.resolved_database_url.endswith("embodiedsplat.db")


def test_settings_team_prod_requires_database_url(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="DATABASE_URL"):
        Settings(app_profile=AppProfile.TEAM_PROD, data_dir=tmp_path)


def test_settings_non_loopback_origin_requires_worker_token(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="WORKER_TOKEN"):
        Settings(
            app_profile=AppProfile.TEAM_PROD,
            data_dir=tmp_path,
            database_url="postgresql+psycopg://u:p@127.0.0.1:5432/db",
            public_origin="https://embodiedsplat.example.com",
        )


def test_settings_team_prod_valid_https(tmp_path: Path) -> None:
    settings = Settings(
        app_profile=AppProfile.TEAM_PROD,
        data_dir=tmp_path,
        database_url="postgresql+psycopg://u:p@127.0.0.1:5432/db",
        public_origin="https://embodiedsplat.example.com",
        worker_token="secret-worker-token",
    )
    assert settings.demo_login_enabled is False
    assert settings.secure_cookies is True
    assert "embodiedsplat.example.com" in settings.allowed_hosts


def test_local_storage_blocks_path_traversal(tmp_path: Path) -> None:
    storage = LocalFileStorage(tmp_path)
    with pytest.raises(ValueError, match="Unsafe storage key"):
        storage.write_bytes("../escape.txt", b"bad")
    with pytest.raises(ValueError, match="Unsafe storage key"):
        storage.resolve_path("/etc/passwd")

    written = storage.write_bytes("assets/sample.txt", b"hello")
    assert written.is_file()
    assert storage.read_bytes("assets/sample.txt") == b"hello"
    assert storage.check_writable() is True
