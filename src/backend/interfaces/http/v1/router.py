"""Root router aggregating all /api/v1 domain routers."""

from __future__ import annotations

from fastapi import APIRouter

from .applications import router as applications_router
from .auth import router as auth_router
from .benchmarks import router as benchmarks_router
from .health import router as health_router
from .internal_workers import router as internal_workers_router
from .jobs import (
    artifacts_router,
    jobs_router,
    recipes_router,
    scene_jobs_router,
    workers_router,
)
from .rover_capture import router as rover_capture_router
from .scenes import assets_router
from .scenes import router as scenes_router
from .showcase import router as showcase_router
from .sim import router as sim_router

v1_router = APIRouter(prefix="/api/v1")
v1_router.include_router(health_router)
v1_router.include_router(auth_router)
v1_router.include_router(showcase_router)
v1_router.include_router(scenes_router)
v1_router.include_router(scene_jobs_router)
v1_router.include_router(assets_router)
v1_router.include_router(sim_router)
v1_router.include_router(recipes_router)
v1_router.include_router(workers_router)
v1_router.include_router(jobs_router)
v1_router.include_router(artifacts_router)
v1_router.include_router(benchmarks_router)
v1_router.include_router(applications_router)
v1_router.include_router(internal_workers_router)

v1_router.include_router(rover_capture_router)
