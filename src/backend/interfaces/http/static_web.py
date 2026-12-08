"""SPA StaticFiles handler serving built React assets and同源 SuperSplat WASM."""

from __future__ import annotations

from pathlib import Path

from fastapi import HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import Response
from starlette.types import Receive, Scope, Send


class WorkbenchStaticFiles(StaticFiles):
    """Serves Vite dist assets with WASM MIME fix and SPA history fallback."""

    def __init__(self, directory: Path) -> None:
        super().__init__(directory=directory, html=True, check_dir=False)
        self._root = directory
        self.index = directory / "index.html"

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and not await run_in_threadpool(self.index.is_file):
            raise HTTPException(
                status_code=404,
                detail="前端工作台尚未构建，请先执行 npm run build",
            )
        await super().__call__(scope, receive, send)

    async def get_response(self, path: str, scope: Scope) -> Response:
        # StaticFiles normalizes URL paths with the host OS separator before this hook.
        if Path(path).parts[:1] == ("api",):
            raise HTTPException(status_code=404, detail="API 路径不存在")
        try:
            response = await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            if (
                exc.status_code == 404
                and path == "favicon.ico"
                and await run_in_threadpool((self._root / "brand-mark.png").is_file)
            ):
                return await super().get_response("brand-mark.png", scope)
            is_spa_route = (
                exc.status_code == 404
                and "." not in Path(path).name
            )
            if is_spa_route and await run_in_threadpool(self.index.is_file):
                response = await super().get_response("index.html", scope)
                response.headers["cache-control"] = "no-cache, must-revalidate"
                return response
            raise

        normalized = path.replace("\\", "/").lstrip("/")
        lower = normalized.lower()
        if lower.endswith(".wasm") and response.status_code in {200, 206}:
            response.headers["content-type"] = "application/wasm"
        if response.status_code in {200, 206, 304} and (
            lower.endswith(".html")
            or lower.startswith("supersplat/")
            or lower.startswith("applications/assets/")
        ):
            response.headers["cache-control"] = "no-store, must-revalidate"
        return response
