"""Application service for system liveness and readiness verification."""

from __future__ import annotations

from src.engines import ModelRegistry

from ..core.config import Settings
from ..core.errors import DomainError, ErrorCode
from ..domain.ports import DatabaseProbePort, StoragePort
from ..schemas.health import LivenessData, ReadinessChecks, ReadinessData


class HealthService:
    """Orchestrates liveness and readiness checks without HTTP framework coupling."""

    def __init__(
        self,
        settings: Settings,
        db_probe: DatabaseProbePort,
        storage: StoragePort,
        registry: ModelRegistry,
    ) -> None:
        self._settings = settings
        self._db_probe = db_probe
        self._storage = storage
        self._registry = registry

    def liveness(self) -> LivenessData:
        return LivenessData(
            status="alive",
            version=self._settings.app_version,
            profile=self._settings.app_profile.value,
        )

    def readiness(self) -> ReadinessData:
        db_ok = self._db_probe.ping()
        storage_ok = self._storage.check_writable()
        engines = [adapter.engine_key for adapter in self._registry.list_adapters()]
        dialect = self._db_probe.dialect_name()

        if not db_ok or not storage_ok:
            raise DomainError(
                ErrorCode.SYS_INTERNAL_ERROR,
                "系统依赖未就绪，请检查数据库或存储目录权限。",
                http_status=503,
                details={
                    "database": "ok" if db_ok else "error",
                    "database_dialect": dialect,
                    "storage": "ok" if storage_ok else "error",
                },
            )

        return ReadinessData(
            status="ready",
            version=self._settings.app_version,
            profile=self._settings.app_profile.value,
            checks=ReadinessChecks(
                database="ok",
                database_dialect=dialect,
                storage="ok",
                engines_registered=len(engines),
            ),
            registered_engines=engines,
        )
