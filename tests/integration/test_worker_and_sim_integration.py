"""Module & Integration tests for WorkerAgent, capability routing, NBV jobs, and Showcase."""

from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from src.backend.core.config import Settings
from src.backend.main import create_app
from src.engines import create_default_registry
from src.worker_agent import WorkerAgent, WorkerAgentSettings, WorkerHttpClient

ORIGIN_HEADERS = {"Origin": "http://127.0.0.1:8000"}


def _png(color: tuple[int, int, int]) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (48, 48), color).save(buf, format="PNG")
    return buf.getvalue()


def test_worker_capability_routing_and_nbv_job_execution(tmp_path: Path) -> None:
    worker_token = "mod-worker-token-xyz"
    app = create_app(
        Settings(
            data_dir=tmp_path / "server",
            worker_token=worker_token,
            allow_mock_fallback=False,
        )
    )
    registry = create_default_registry()

    with TestClient(app) as client, TestClient(app) as worker_asgi:
        assert client.post("/api/v1/auth/demo-login", headers=ORIGIN_HEADERS).status_code == 200
        scene_id = client.post(
            "/api/v1/scenes",
            headers=ORIGIN_HEADERS,
            json={"title": "模块集成联调场景", "source_kind": "sim_rover"},
        ).json()["data"]["scene_id"]

        asset_ids: list[str] = []
        for idx in range(3):
            resp = client.post(
                f"/api/v1/scenes/{scene_id}/assets",
                headers=ORIGIN_HEADERS,
                files={"image": (f"r_{idx}.png", _png((10 + idx * 30, 80, 140)), "image/png")},
                data={
                    "view_label": f"rover_raised_{idx * 30:03d}",
                    "origin_kind": "sim_rover",
                    "layout_key": "layout_a",
                },
            )
            assert resp.status_code == 201
            asset_ids.append(resp.json()["data"]["asset_id"])

        rev_id = client.post(
            f"/api/v1/scenes/{scene_id}/revisions",
            headers=ORIGIN_HEADERS,
            json={"asset_ids": asset_ids},
        ).json()["data"]["revision_id"]

        # Submit a 24GB cloud recipe and a 0GB real embodied-nbv recipe
        cloud_job_id = client.post(
            "/api/v1/jobs",
            headers=ORIGIN_HEADERS,
            json={
                "scene_id": scene_id,
                "revision_id": rev_id,
                "recipe_id": "edge-aware-3dgs-r2",
            },
        ).json()["data"]["job_id"]

        nbv_job_id = client.post(
            "/api/v1/jobs",
            headers=ORIGIN_HEADERS,
            json={
                "scene_id": scene_id,
                "revision_id": rev_id,
                "recipe_id": "embodied-nbv-v1",
                "params_override": {"carrier": "rover", "total_budget": 4, "plan_stride": 6},
            },
        ).json()["data"]["job_id"]

        # Real 8GB local worker supporting embodied_nbv should skip 24GB cloud job and run NBV job
        worker_client = WorkerHttpClient(
            api_url="http://testserver",
            worker_token=worker_token,
            http_client=worker_asgi,
        )
        agent = WorkerAgent(
            WorkerAgentSettings(
                worker_name="local-rtx4060-node",
                profile_name="rtx-4060-local",
                vram_gb=8,
                has_gpu=True,
                is_mock=False,
                supported_engines=("embodied_nbv", "brush_3dgs"),
                work_dir=tmp_path / "worker",
            ),
            registry,
            client=worker_client,
        )
        agent.register()
        agent.heartbeat()
        claimed = agent.run_once()
        assert claimed == nbv_job_id
        assert agent.run_once() is None

        cloud_job = client.get(f"/api/v1/jobs/{cloud_job_id}").json()["data"]
        assert cloud_job["status"] == "queued"

        nbv_job = client.get(f"/api/v1/jobs/{nbv_job_id}").json()["data"]
        assert nbv_job["status"] == "succeeded"
        assert nbv_job["metrics"]["surface_recall"] > 0
        filenames = {a["filename"] for a in nbv_job["artifacts"]}
        assert {"nbv_plan.json", "manifest.json"} <= filenames

        workers = client.get("/api/v1/workers").json()["data"]["items"]
        assert len(workers) == 1
        assert workers[0]["vram_gb"] == 8


def test_worker_reports_engine_failure_cleanly_on_invalid_params(tmp_path: Path) -> None:
    worker_token = "fail-test-token"
    app = create_app(
        Settings(
            data_dir=tmp_path / "server",
            worker_token=worker_token,
            allow_mock_fallback=False,
        )
    )
    registry = create_default_registry()

    with TestClient(app) as client, TestClient(app) as worker_asgi:
        assert client.post("/api/v1/auth/demo-login", headers=ORIGIN_HEADERS).status_code == 200
        scene_id = client.post(
            "/api/v1/scenes",
            headers=ORIGIN_HEADERS,
            json={"title": "异常回传测试场景", "source_kind": "sim_arm"},
        ).json()["data"]["scene_id"]
        asset_id = client.post(
            f"/api/v1/scenes/{scene_id}/assets",
            headers=ORIGIN_HEADERS,
            files={"image": ("f1.png", _png((100, 120, 140)), "image/png")},
            data={"view_label": "arm_low_000", "origin_kind": "sim_arm"},
        ).json()["data"]["asset_id"]
        rev_id = client.post(
            f"/api/v1/scenes/{scene_id}/revisions",
            headers=ORIGIN_HEADERS,
            json={"asset_ids": [asset_id]},
        ).json()["data"]["revision_id"]

        bad_job_id = client.post(
            "/api/v1/jobs",
            headers=ORIGIN_HEADERS,
            json={
                "scene_id": scene_id,
                "revision_id": rev_id,
                "recipe_id": "embodied-nbv-v1",
                "params_override": {"carrier": "invalid_carrier"},
            },
        ).json()["data"]["job_id"]

        agent = WorkerAgent(
            WorkerAgentSettings(
                worker_name="nbv-validator",
                profile_name="cpu-nbv",
                vram_gb=0,
                has_gpu=False,
                is_mock=False,
                supported_engines=("embodied_nbv",),
                work_dir=tmp_path / "worker",
            ),
            registry,
            client=WorkerHttpClient(
                api_url="http://testserver",
                worker_token=worker_token,
                http_client=worker_asgi,
            ),
        )
        assert agent.run_once() == bad_job_id
        failed = client.get(f"/api/v1/jobs/{bad_job_id}").json()["data"]
        assert failed["status"] == "failed"
        assert failed["error_code"] == "ENGINE_EXECUTION_FAILED"
        assert "Unsupported carrier" in failed["error_message"]
