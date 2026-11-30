"""HTTP request context, X-Request-ID propagation, Origin check, and cache headers."""

from __future__ import annotations

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from ...core.errors import ErrorCode
from ...core.request_context import new_request_id, reset_request_id, set_request_id
from ...schemas.envelope import build_error_response

MUTATING_METHODS: frozenset[str] = frozenset({"POST", "PATCH", "PUT", "DELETE"})


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Assigns request_id, validates Origin on mutations, and sets standard headers."""

    def __init__(self, app: object, *, public_origin: str) -> None:
        super().__init__(app)  # type: ignore[arg-type]
        self._public_origin = public_origin.rstrip("/")

    async def dispatch(
        self,
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        incoming_id = (request.headers.get("x-request-id") or "").strip()
        req_id = incoming_id[:64] if incoming_id else new_request_id()
        token = set_request_id(req_id)
        try:
            sender_origin = request.headers.get("origin")
            resp: Response
            if (
                request.method in MUTATING_METHODS
                and sender_origin is not None
                and sender_origin.rstrip("/") != self._public_origin
            ):
                envelope = build_error_response(
                    ErrorCode.ORIGIN_FORBIDDEN,
                    "请求来源与工作台地址不一致。",
                )
                resp = JSONResponse(status_code=403, content=envelope.model_dump())
            else:
                resp = await call_next(request)

            resp.headers["X-Request-ID"] = req_id
            if request.url.path.startswith("/api/") and "cache-control" not in {
                k.lower() for k in resp.headers
            }:
                resp.headers["Cache-Control"] = "no-store"
            return resp
        finally:
            reset_request_id(token)
