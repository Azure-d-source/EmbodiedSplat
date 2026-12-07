"""L3 full pipeline E2E test: Register -> Upload -> Freeze -> Submit -> Worker Pull -> Results."""

from __future__ import annotations

import hashlib
import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from src.backend.core.config import Settings
from src.backend.main import create_app
from src.engines import create_default_registry
from src.worker_agent import WorkerAgent, WorkerAgentSettings, WorkerHttpClient


def _png_bytes(color: tuple[int, int, int]) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (32, 32), color).save(buf, format="PNG")
    return buf.getvalue()


def test_full_pipeline_e2e_over_http(tmp_path: Path) -> None:
    worker_token = "e2e-worker-token-123"
    app = create_app(
        Settings(
            data_dir=tmp_path / "server",
            worker_token=worker_token,
            allow_mock_fallback=True,
        )
    )
    registry = create_default_registry()

    with TestClient(app) as user_client, TestClient(app) as worker_asgi:
        # 1. Register user & create scene
        reg = user_client.post(
            "/api/v1/auth/register",
            json={
                "email": "e2e@example.test",
                "password": "StrongPassword!123",
                "display_name": "E2E Researcher",
                "team_name": "E2E Spatial Lab",
            },
        )
        assert reg.status_code == 201

        scene_id = user_client.post(
            "/api/v1/scenes",
            json={"title": "E2E 闭环重建验证", "source_kind": "sim_rover"},
        ).json()["data"]["scene_id"]

        # 2. Upload 3 photos & freeze revision
        asset_ids: list[str] = []
        for idx, color in enumerate(((12, 110, 100), (24, 130, 140), (45, 90, 200)), start=1):
            up = user_client.post(
                f"/api/v1/scenes/{scene_id}/assets",
                files={"image": (f"frame_{idx:02d}.png", _png_bytes(color), "image/png")},
                data={
                    "view_label": f"rover_pose_{idx}",
                    "origin_kind": "sim_rover",
                    "layout_key": "layout_a",
                },
            )
            assert up.status_code == 201
            asset_ids.append(up.json()["data"]["asset_id"])

        rev_id = user_client.post(
            f"/api/v1/scenes/{scene_id}/revisions",
            json={"asset_ids": asset_ids},
        ).json()["data"]["revision_id"]

        # 3. Submit point_cloud, splat, and evaluate jobs
        job_ids: list[str] = []
        for recipe_id in ("mock-point-cloud-v1", "mock-splat-v1", "render-eval-v1"):
            sub = user_client.post(
                "/api/v1/jobs",
                json={
                    "scene_id": scene_id,
                    "revision_id": rev_id,
                    "recipe_id": recipe_id,
                },
            )
            assert sub.status_code == 202
            job_ids.append(sub.json()["data"]["job_id"])

        # 4. Run WorkerAgent pull loop over real HTTP endpoints
        http_adapter = WorkerHttpClient(
            api_url="http://testserver",
            worker_token=worker_token,
            http_client=worker_asgi,
        )
        agent = WorkerAgent(
            WorkerAgentSettings(
                worker_name="e2e-mock-worker",
                profile_name="mock-cpu",
                vram_gb=0,
                has_gpu=False,
                is_mock=True,
                supported_engines=("mock_pipeline",),
                work_dir=tmp_path / "worker_staging",
            ),
            registry,
            client=http_adapter,
        )
        agent.register()
        claimed_ids = [agent.run_once(), agent.run_once(), agent.run_once()]
        assert set(claimed_ids) == set(job_ids)
        assert agent.run_once() is None

        # 5. Verify revision results, artifact download integrity, and auto-created eval report
        results_resp = user_client.get(
            f"/api/v1/scenes/{scene_id}/revisions/{rev_id}/results"
        )
        assert results_resp.status_code == 200
        by_kind = results_resp.json()["data"]["by_kind"]
        assert set(by_kind) == {"point_cloud", "splat", "evaluate"}

        glb_art = next(
            a
            for a in by_kind["point_cloud"]["latest_succeeded"]["artifacts"]
            if a["filename"] == "scene.glb"
        )
        glb_resp = user_client.get(glb_art["download_url"])
        assert glb_resp.status_code == 200
        assert glb_resp.content[:4] == b"glTF"
        assert hashlib.sha256(glb_resp.content).hexdigest() == glb_art["sha256"]

        reports_resp = user_client.get(f"/api/v1/benchmarks/reports?scene_id={scene_id}")
        assert reports_resp.status_code == 200
        reports = reports_resp.json()["data"]["items"]
        assert len(reports) == 1
        assert reports[0]["psnr_mean"] > 15.0
        assert 0.0 < reports[0]["edge_mae_mean"] < 1.0
