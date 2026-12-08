"""FastAPI application factory for the unified EmbodiedSplat v2 backend."""

from __future__ import annotations

import logging
import os
import subprocess
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from src.engines import create_default_registry

from .application.application_hub_service import ApplicationHubService
from .application.auth_service import AuthService
from .application.benchmark_service import BenchmarkService
from .application.health_service import HealthService
from .application.job_service import JobService
from .application.scene_service import SceneService
from .application.showcase_service import ShowcaseService
from .application.sim_nbv_service import SimNBVService
from .core.config import Settings
from .core.logging import configure_logging
from .infrastructure.db.session import (
    SqlAlchemyHealthProbe,
    create_db_engine,
    create_session_factory,
    ensure_schema_initialized,
)
from .infrastructure.gpu_telemetry import GpuTelemetryProbe
from .infrastructure.media.video_extractor import FfmpegVideoExtractor
from .infrastructure.storage.local_fs import LocalFileStorage
from .interfaces.http.exception_handlers import register_exception_handlers
from .interfaces.http.middleware import RequestContextMiddleware
from .interfaces.http.static_web import WorkbenchStaticFiles
from .interfaces.http.v1.router import v1_router


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the unified FastAPI application."""
    active_settings = settings or Settings()
    configure_logging(active_settings.log_level)

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        storage = await run_in_threadpool(LocalFileStorage, active_settings.data_dir)
        engine = await run_in_threadpool(create_db_engine, active_settings.resolved_database_url)
        session_factory = create_session_factory(engine)
        db_probe = SqlAlchemyHealthProbe(engine)
        registry = create_default_registry()

        auth_service = AuthService(active_settings, session_factory)
        showcase_service = ShowcaseService(session_factory)
        scene_service = SceneService(session_factory, storage, FfmpegVideoExtractor())
        sim_nbv_service = SimNBVService(registry)
        job_service = JobService(active_settings, session_factory, storage, registry)
        benchmark_service = BenchmarkService(session_factory)
        application_hub_service = ApplicationHubService(session_factory)
        health_service = HealthService(
            settings=active_settings,
            db_probe=db_probe,
            storage=storage,
            registry=registry,
        )

        if active_settings.should_auto_create_schema:
            await run_in_threadpool(ensure_schema_initialized, engine)
            await run_in_threadpool(job_service.sync_seed_recipes)
            if active_settings.demo_login_enabled:
                await run_in_threadpool(auth_service.bootstrap_demo_environment)

        application.state.settings = active_settings
        application.state.storage = storage
        application.state.db_engine = engine
        application.state.session_factory = session_factory
        application.state.registry = registry
        application.state.auth_service = auth_service
        application.state.showcase_service = showcase_service
        application.state.scene_service = scene_service
        application.state.sim_nbv_service = sim_nbv_service
        application.state.job_service = job_service
        application.state.benchmark_service = benchmark_service
        application.state.application_hub_service = application_hub_service
        application.state.health_service = health_service
        application.state.gpu_telemetry = GpuTelemetryProbe(active_settings.data_dir)

        worker_proc: subprocess.Popen[bytes] | None = None
        if active_settings.auto_start_worker:
            worker_env = os.environ.copy()
            worker_env["NO_PROXY"] = "127.0.0.1,localhost"
            worker_env["no_proxy"] = "127.0.0.1,localhost"
            worker_env["EMBODIEDSPLAT_WORKER_API_URL"] = active_settings.public_origin
            if active_settings.worker_token:
                worker_env["EMBODIEDSPLAT_WORKER_TOKEN"] = active_settings.worker_token
            if active_settings.auto_worker_mode.strip().lower() == "gpu":
                worker_env.setdefault("EMBODIEDSPLAT_WORKER_IS_MOCK", "false")
                worker_env.setdefault("EMBODIEDSPLAT_WORKER_HAS_GPU", "true")
                worker_env.setdefault("EMBODIEDSPLAT_WORKER_VRAM_GB", "8")
                worker_env.setdefault("EMBODIEDSPLAT_WORKER_PROFILE_NAME", "local-gpu")
                worker_env.setdefault(
                    "EMBODIEDSPLAT_WORKER_SUPPORTED_ENGINES",
                    '["se_dgs_gsplat","brush_3dgs","da3_purify_sim3","da3_pointcloud","embodied_nbv","render_evaluator"]',
                )
            else:
                worker_env.setdefault("EMBODIEDSPLAT_WORKER_IS_MOCK", "true")
            worker_proc = subprocess.Popen(
                [sys.executable, "-m", "src.worker_agent"],
                env=worker_env,
            )
            logging.getLogger("embodiedsplat.api").info(
                "Auto-started local worker subprocess (pid=%s, mode=%s)",
                worker_proc.pid,
                active_settings.auto_worker_mode,
            )

        try:
            yield
        finally:
            if worker_proc is not None and worker_proc.poll() is None:
                worker_proc.terminate()
                try:
                    worker_proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    worker_proc.kill()
            await run_in_threadpool(engine.dispose)

    application = FastAPI(
        title=active_settings.app_name,
        version=active_settings.app_version,
        lifespan=lifespan,
    )
    application.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=active_settings.allowed_hosts,
    )
    application.add_middleware(
        RequestContextMiddleware,
        public_origin=active_settings.public_origin,
    )
    register_exception_handlers(application)
    application.include_router(v1_router)
    application.mount(
        "/",
        WorkbenchStaticFiles(active_settings.web_dist.resolve()),
        name="workbench",
    )
    return application
