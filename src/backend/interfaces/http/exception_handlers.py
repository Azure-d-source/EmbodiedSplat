"""Global FastAPI exception handlers mapping errors to unified ApiResponse envelopes."""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from ...core.errors import DomainError, ErrorCode
from ...core.request_context import get_request_id
from ...schemas.envelope import build_error_response

logger = logging.getLogger("embodiedsplat.http")


def register_exception_handlers(app: FastAPI) -> None:
    """Attach unified error handlers to the FastAPI application."""

    @app.exception_handler(DomainError)
    async def handle_domain_error(_request: Request, exc: DomainError) -> JSONResponse:
        envelope = build_error_response(exc.code, exc.message, details=exc.details)
        return JSONResponse(
            status_code=exc.http_status,
            content=envelope.model_dump(),
            headers={"X-Request-ID": get_request_id()},
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        fields = [".".join(str(part) for part in err["loc"]) for err in exc.errors()]
        envelope = build_error_response(
            ErrorCode.INVALID_REQUEST,
            "请求参数不符合接口契约。",
            fields=fields,
        )
        return JSONResponse(
            status_code=422,
            content=envelope.model_dump(),
            headers={"X-Request-ID": get_request_id()},
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server exception: %s", exc)
        envelope = build_error_response(
            ErrorCode.SYS_INTERNAL_ERROR,
            "服务内部异常，请凭 request_id 联系管理员排查。",
        )
        return JSONResponse(
            status_code=500,
            content=envelope.model_dump(),
            headers={"X-Request-ID": get_request_id()},
        )
