"""Authentication endpoints under /api/v1/auth."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response

from ....application.auth_service import AuthService
from ....core.config import Settings
from ....core.security import SESSION_COOKIE_NAME, SESSION_TTL_DAYS
from ....schemas.auth import (
    AuthSessionData,
    AuthSessionStatusData,
    AuthUserData,
    LoginRequest,
    RegisterRequest,
)
from ....schemas.envelope import ApiResponse, build_success_response
from ..dependencies import get_auth_service, get_current_user, get_optional_user, get_settings

router = APIRouter(prefix="/auth", tags=["认证与会话"])


def _set_session_cookie(response: Response, token: str, settings: Settings) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="strict",
        secure=settings.secure_cookies,
        max_age=SESSION_TTL_DAYS * 86400,
        path="/",
    )


@router.post(
    "/register",
    status_code=201,
    response_model=ApiResponse[AuthSessionData],
)
def register(
    payload: RegisterRequest,
    response: Response,
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> ApiResponse[AuthSessionData]:
    session_data, raw_token = service.register(payload)
    _set_session_cookie(response, raw_token, settings)
    return build_success_response(session_data, message="注册成功")


@router.post("/login", response_model=ApiResponse[AuthSessionData])
def login(
    payload: LoginRequest,
    response: Response,
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> ApiResponse[AuthSessionData]:
    session_data, raw_token = service.login(payload)
    _set_session_cookie(response, raw_token, settings)
    return build_success_response(session_data, message="登录成功")


@router.post("/demo-login", response_model=ApiResponse[AuthSessionData])
def demo_login(
    response: Response,
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> ApiResponse[AuthSessionData]:
    session_data, raw_token = service.demo_login()
    _set_session_cookie(response, raw_token, settings)
    return build_success_response(session_data, message="演示账号登录成功")


@router.post("/logout", response_model=ApiResponse[dict[str, bool]])
def logout(
    request: Request,
    response: Response,
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> ApiResponse[dict[str, bool]]:
    service.logout(request.cookies.get(SESSION_COOKIE_NAME))
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="strict",
        secure=settings.secure_cookies,
    )
    return build_success_response({"logged_out": True}, message="已退出登录")


@router.get("/me", response_model=ApiResponse[AuthUserData])
def me(
    current_user: AuthUserData = Depends(get_current_user),
) -> ApiResponse[AuthUserData]:
    return build_success_response(current_user)


@router.get("/session", response_model=ApiResponse[AuthSessionStatusData])
def session_status(
    current_user: AuthUserData | None = Depends(get_optional_user),
) -> ApiResponse[AuthSessionStatusData]:
    return build_success_response(
        AuthSessionStatusData(
            authenticated=current_user is not None,
            user=current_user,
        )
    )
