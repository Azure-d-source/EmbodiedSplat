"""Integration tests verifying /api/v1 health probes, ApiResponse envelope, and middleware."""

from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter
from fastapi.testclient import TestClient

from src.backend.core.config import Settings
from src.backend.core.errors import DomainError, ErrorCode
from src.backend.main import create_app


def test_v1_health_live_and_ready_envelope(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    with TestClient(app) as client:
        live_resp = client.get("/api/v1/health/live", headers={"X-Request-ID": "req_custom_m0"})
        assert live_resp.status_code == 200
        assert live_resp.headers["X-Request-ID"] == "req_custom_m0"
        assert live_resp.headers["Cache-Control"] == "no-store"
        live_body = live_resp.json()
        assert live_body["code"] == "OK"
        assert live_body["request_id"] == "req_custom_m0"
        assert live_body["data"] == {
            "status": "alive",
            "version": "2.0.0-m0",
            "profile": "local-demo",
        }
        assert "timestamp" in live_body["meta"]

        ready_resp = client.get("/api/v1/health/ready")
        assert ready_resp.status_code == 200
        ready_body = ready_resp.json()
        assert ready_body["code"] == "OK"
        assert ready_body["request_id"].startswith("req_")
        assert ready_body["data"]["status"] == "ready"
        assert ready_body["data"]["checks"] == {
            "database": "ok",
            "database_dialect": "sqlite",
            "storage": "ok",
            "engines_registered": 7,
        }
        expected_engines = {
            "mock_pipeline",
            "embodied_nbv",
            "brush_3dgs",
            "da3_pointcloud",
            "se_dgs_gsplat",
        }
        assert expected_engines <= set(ready_body["data"]["registered_engines"])


def test_error_envelope_and_origin_protection(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))

    probe_router = APIRouter(prefix="/api/v1/test-only")

    @probe_router.post("/echo")
    def echo_action(count: int) -> dict[str, int]:
        if count < 0:
            raise DomainError(
                ErrorCode.INVALID_REQUEST,
                "count 不能为负数",
                http_status=400,
                details={"count": count},
            )
        return {"count": count}

    app.include_router(probe_router)
    # Keep catch-all SPA static mount at the end of route table
    mount_idx = next(
        i for i, r in enumerate(app.router.routes) if getattr(r, "name", None) == "workbench"
    )
    app.router.routes.append(app.router.routes.pop(mount_idx))

    with TestClient(app) as client:
        # Cross-origin mutation rejected with standard ORIGIN_FORBIDDEN envelope
        csrf_resp = client.post(
            "/api/v1/test-only/echo?count=1",
            headers={"Origin": "https://evil.example.com"},
        )
        assert csrf_resp.status_code == 403
        assert csrf_resp.json()["code"] == "ORIGIN_FORBIDDEN"
        assert csrf_resp.json()["data"] is None

        # DomainError mapped with details and request_id
        dom_resp = client.post(
            "/api/v1/test-only/echo?count=-1",
            headers={"Origin": "http://127.0.0.1:8000", "X-Request-ID": "req_err_1"},
        )
        assert dom_resp.status_code == 400
        dom_body = dom_resp.json()
        assert dom_body["code"] == "INVALID_REQUEST"
        assert dom_body["meta"]["details"] == {"count": -1}
        assert dom_body["request_id"] == "req_err_1"

        # FastAPI validation error mapped to 422 INVALID_REQUEST with fields list
        val_resp = client.post(
            "/api/v1/test-only/echo?count=not_an_int",
            headers={"Origin": "http://127.0.0.1:8000"},
        )
        assert val_resp.status_code == 422
        val_body = val_resp.json()
        assert val_body["code"] == "INVALID_REQUEST"
        assert "query.count" in val_body["meta"]["fields"]


def test_spa_root_and_history_fallback_served(tmp_path: Path) -> None:
    dist_dir = Path(__file__).resolve().parents[2] / "src" / "web" / "dist"
    if not (dist_dir / "index.html").is_file():
        return
    app = create_app(Settings(data_dir=tmp_path, web_dist=dist_dir))
    with TestClient(app) as client:
        root_resp = client.get("/")
        assert root_resp.status_code == 200
        assert "EmbodiedSplat" in root_resp.text

        spa_resp = client.get("/studio")
        assert spa_resp.status_code == 200
        assert "EmbodiedSplat" in spa_resp.text


def test_missing_api_route_cannot_fall_back_to_spa(tmp_path: Path) -> None:
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("<html>工作台</html>", encoding="utf-8")
    app = create_app(Settings(data_dir=tmp_path / "data", web_dist=dist))
    with TestClient(app) as client:
        assert client.get("/applications").status_code == 200
        for route in ("/api", "/api/v1/applications/unknown-endpoint"):
            response = client.get(route)
            assert response.status_code == 404
            assert response.headers["content-type"].startswith("application/json")
