"""FastAPI dependency providers for services and authenticated user context."""

from __future__ import annotations

import hmac

from fastapi import Depends, Request

from ...application.application_hub_service import ApplicationHubService
from ...application.auth_service import AuthService
from ...application.benchmark_service import BenchmarkService
from ...application.job_service import JobService
from ...application.scene_service import SceneService
from ...application.showcase_service import ShowcaseService
from ...application.sim_nbv_service import SimNBVService
from ...core.config import Settings
from ...core.errors import DomainError, ErrorCode
from ...core.security import SESSION_COOKIE_NAME
from ...schemas.auth import AuthUserData


def get_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def get_auth_service(request: Request) -> AuthService:
    service: AuthService = request.app.state.auth_service
    return service


def get_showcase_service(request: Request) -> ShowcaseService:
    service: ShowcaseService = request.app.state.showcase_service
    return service


def get_scene_service(request: Request) -> SceneService:
    service: SceneService = request.app.state.scene_service
    return service


def get_sim_nbv_service(request: Request) -> SimNBVService:
    service: SimNBVService = request.app.state.sim_nbv_service
    return service


def get_job_service(request: Request) -> JobService:
    service: JobService = request.app.state.job_service
    return service


def get_benchmark_service(request: Request) -> BenchmarkService:
    service: BenchmarkService = request.app.state.benchmark_service
    return service


def get_application_hub_service(request: Request) -> ApplicationHubService:
    service: ApplicationHubService = request.app.state.application_hub_service
    return service


def require_worker_token(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> None:
    expected = (settings.worker_token or "").strip()
    if not expected:
        return
    provided = (request.headers.get("x-worker-token") or "").strip()
    if not hmac.compare_digest(provided, expected):
        raise DomainError(
            ErrorCode.WORKER_INVALID_TOKEN,
            "Worker 认证令牌无效或缺失。",
            http_status=401,
        )


def get_current_user(
    request: Request,
    auth_service: AuthService = Depends(get_auth_service),
) -> AuthUserData:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    return auth_service.authenticate_token(token)


def get_optional_user(
    request: Request,
    auth_service: AuthService = Depends(get_auth_service),
) -> AuthUserData | None:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        return None
    try:
        return auth_service.authenticate_token(token)
    except DomainError:
        return None


def require_admin(
    current_user: AuthUserData = Depends(get_current_user),
) -> AuthUserData:
    if current_user.role != "admin":
        raise DomainError(
            ErrorCode.PERM_FORBIDDEN,
            "仅团队管理员可执行此操作。",
            http_status=403,
        )
    return current_user
