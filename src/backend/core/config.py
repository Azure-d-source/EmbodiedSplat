"""Dual-mode application settings supporting local-demo (SQLite) and team-prod (PostgreSQL)."""

from __future__ import annotations

from enum import StrEnum
from pathlib import Path
from urllib.parse import urlsplit

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LOOPBACK_HOSTS: frozenset[str] = frozenset({"127.0.0.1", "localhost", "::1"})


class AppProfile(StrEnum):
    """Supported runtime deployment profiles for the single unified backend."""

    LOCAL_DEMO = "local-demo"
    TEAM_PROD = "team-prod"


class Settings(BaseSettings):
    """Centralized runtime settings loaded from environment variables."""

    model_config = SettingsConfigDict(env_prefix="EMBODIEDSPLAT_", extra="ignore")

    app_name: str = "行视棱境 API"
    app_version: str = "2.0.0-m0"
    app_profile: AppProfile = AppProfile.LOCAL_DEMO
    data_dir: Path = Path("data/v2-runtime")
    web_dist: Path = Path("src/web/dist")
    database_url: str | None = None
    public_origin: str = "http://127.0.0.1:8000"
    worker_token: str | None = None
    allow_demo_login: bool | None = None
    auto_create_schema: bool | None = None
    allow_mock_fallback: bool = True
    auto_start_worker: bool = False
    auto_worker_mode: str = "mock"
    log_level: str = "INFO"

    @model_validator(mode="after")
    def validate_profile_constraints(self) -> Settings:
        if self.app_profile == AppProfile.TEAM_PROD and not (self.database_url or "").strip():
            raise ValueError("EMBODIEDSPLAT_DATABASE_URL is required in team-prod profile")

        origin = urlsplit(self.public_origin)
        if not origin.scheme or not origin.hostname:
            raise ValueError("EMBODIEDSPLAT_PUBLIC_ORIGIN must be a valid HTTP/HTTPS origin")

        if origin.hostname not in LOOPBACK_HOSTS and not (self.worker_token or "").strip():
            raise ValueError(
                "EMBODIEDSPLAT_WORKER_TOKEN is required when serving on a non-loopback origin"
            )
        return self

    @property
    def resolved_database_url(self) -> str:
        """Return explicit database URL or build default SQLite path for local-demo."""
        if self.database_url and self.database_url.strip():
            return self.database_url.strip()
        db_file = (self.data_dir.resolve() / "embodiedsplat.db").as_posix()
        return f"sqlite:///{db_file}"

    @property
    def demo_login_enabled(self) -> bool:
        """Whether one-click demo login endpoint is enabled."""
        if self.allow_demo_login is not None:
            return self.allow_demo_login
        return self.app_profile == AppProfile.LOCAL_DEMO

    @property
    def should_auto_create_schema(self) -> bool:
        """Whether lifespan should run Base.metadata.create_all automatically."""
        if self.auto_create_schema is not None:
            return self.auto_create_schema
        return self.app_profile == AppProfile.LOCAL_DEMO

    @property
    def secure_cookies(self) -> bool:
        """Enable Secure attribute on session cookies when served over HTTPS."""
        return urlsplit(self.public_origin).scheme == "https"

    @property
    def allowed_hosts(self) -> list[str]:
        """Trusted hostnames accepted by TrustedHostMiddleware."""
        hosts = {"127.0.0.1", "localhost", "testserver"}
        origin_host = urlsplit(self.public_origin).hostname
        if origin_host:
            hosts.add(origin_host)
        return sorted(hosts)
