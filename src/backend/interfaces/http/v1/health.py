"""Health probe endpoints under /api/v1/health."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request

from ....application.health_service import HealthService
from ....core.config import LOOPBACK_HOSTS, AppProfile
from ....infrastructure.gpu_telemetry import GpuTelemetryProbe
from ....schemas.envelope import ApiResponse, build_success_response
from ....schemas.health import GpuTelemetryData, LivenessData, ReadinessData

router = APIRouter(prefix="/health", tags=["系统探针"])


def get_health_service(request: Request) -> HealthService:
    service: HealthService = request.app.state.health_service
    return service


@router.get("/live", response_model=ApiResponse[LivenessData])
def liveness(
    service: HealthService = Depends(get_health_service),
) -> ApiResponse[LivenessData]:
    return build_success_response(service.liveness())


@router.get("/ready", response_model=ApiResponse[ReadinessData])
def readiness(
    service: HealthService = Depends(get_health_service),
) -> ApiResponse[ReadinessData]:
    return build_success_response(service.readiness())


@router.get("/gpu", response_model=ApiResponse[GpuTelemetryData])
def gpu_telemetry(request: Request) -> ApiResponse[GpuTelemetryData]:
    settings = request.app.state.settings
    if settings.app_profile != AppProfile.LOCAL_DEMO or request.url.hostname not in LOOPBACK_HOSTS:
        return build_success_response(GpuTelemetryData(gpu=None))
    probe: GpuTelemetryProbe = request.app.state.gpu_telemetry
    return build_success_response(GpuTelemetryData(gpu=probe.read()))
