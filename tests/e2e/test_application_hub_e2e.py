"""System / E2E test: Application Hub plan -> Studio scene launch -> reconstruction pipeline."""

from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from src.backend.core.config import Settings
from src.backend.main import create_app

ORIGIN_HEADERS = {"Origin": "http://127.0.0.1:8000"}


def _make_png_bytes(color: tuple[int, int, int]) -> bytes:
    img = Image.new("RGB", (64, 64), color=color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_application_hub_to_studio_scene_and_reconstruction_e2e(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    with TestClient(app) as client:
        # 1. Guest explores scenarios & literature, then evaluates a physical rover plan
        scenarios = client.get("/api/v1/applications/scenarios").json()["data"]["items"]
        assert any(s["scenario_id"] == "rover-campus-inspection" for s in scenarios)

        estimate = client.post(
            "/api/v1/applications/estimate",
            headers=ORIGIN_HEADERS,
            json={
                "scenario_id": "rover-campus-inspection",
                "carrier_mode": "rover_physical",
                "hardware_tier": "standard_rover",
                "compute_mode": "local_4060",
                "area_sqm": 32,
                "target_views": 32,
                "has_panoramic_camera": True,
            },
        )
        assert estimate.status_code == 200
        assert estimate.json()["data"]["feasibility_level"] == "ready_now"

        # 2. Authenticate via demo login and save deployment plan
        assert client.post("/api/v1/auth/demo-login", headers=ORIGIN_HEADERS).status_code == 200
        created_plan = client.post(
            "/api/v1/applications/plans",
            headers=ORIGIN_HEADERS,
            json={
                "scenario_id": "rover-campus-inspection",
                "title": "高校科研实验室小车巡检首轮实测",
                "carrier_mode": "rover_physical",
                "hardware_tier": "standard_rover",
                "compute_mode": "local_4060",
                "area_sqm": 32,
                "target_views": 32,
                "has_panoramic_camera": True,
                "notes": "端到端系统验收场景",
            },
        )
        assert created_plan.status_code == 200
        plan_id = created_plan.json()["data"]["plan_id"]

        # 3. One-click launch a real Studio scene from the application plan
        launched = client.post(
            f"/api/v1/applications/plans/{plan_id}/launch-scene",
            headers=ORIGIN_HEADERS,
        )
        assert launched.status_code == 200
        launch_data = launched.json()["data"]
        scene_id = launch_data["scene_id"]
        assert launch_data["recommended_carrier"] == "rover"
        assert launch_data["plan"]["launched_scene_id"] == scene_id
        assert launch_data["plan"]["status"] == "validated"
        assert f"/studio?scene={scene_id}&carrier=rover" == launch_data["studio_url"]

        # 4. Verify the launched scene appears in Studio scenes list
        scenes_list = client.get("/api/v1/scenes").json()["data"]["items"]
        matched_scene = next((s for s in scenes_list if s["scene_id"] == scene_id), None)
        assert matched_scene is not None
        assert matched_scene["source_kind"] == "sim_rover"

        # 5. Upload 2 rover capture frames to the launched scene and freeze a Revision
        asset_ids: list[str] = []
        for idx, color in enumerate(((40, 120, 220), (80, 160, 200))):
            up = client.post(
                f"/api/v1/scenes/{scene_id}/assets",
                headers=ORIGIN_HEADERS,
                files={"image": (f"rover_{idx}.png", _make_png_bytes(color), "image/png")},
                data={
                    "capture_id": f"cap_rover_{idx}",
                    "origin_kind": "sim_rover",
                    "layout_key": "layout_a",
                    "view_label": f"rover-station-{idx}",
                },
            )
            assert up.status_code in (200, 201)
            asset_ids.append(up.json()["data"]["asset_id"])

        rev = client.post(
            f"/api/v1/scenes/{scene_id}/revisions",
            headers=ORIGIN_HEADERS,
            json={"asset_ids": asset_ids},
        )
        assert rev.status_code in (200, 201)
        revision_id = rev.json()["data"]["revision_id"]

        # 6. Verify Embodied-NBV planning still works seamlessly alongside the new module
        nbv = client.post(
            "/api/v1/sim/nbv/plan",
            headers=ORIGIN_HEADERS,
            json={"carrier": "rover", "total_budget": 4, "plan_stride": 4},
        )
        assert nbv.status_code == 200
        assert len(nbv.json()["data"]["steps"]) == 4

        # 7. Submit a mock point-cloud job on the launched scene's revision
        recipes = client.get("/api/v1/recipes").json()["data"]["items"]
        mock_recipe = next(r for r in recipes if r["engine_key"] == "mock_pipeline")
        job_resp = client.post(
            "/api/v1/jobs",
            headers=ORIGIN_HEADERS,
            json={
                "scene_id": scene_id,
                "revision_id": revision_id,
                "recipe_id": mock_recipe["recipe_id"],
            },
        )
        assert job_resp.status_code == 202
        assert job_resp.json()["data"]["status"] == "queued"


def test_applications_spa_route_served(tmp_path: Path) -> None:
    dist_dir = Path(__file__).resolve().parents[2] / "src" / "web" / "dist"
    if not (dist_dir / "index.html").is_file():
        return
    app = create_app(Settings(data_dir=tmp_path, web_dist=dist_dir))
    with TestClient(app) as client:
        resp = client.get("/applications")
        assert resp.status_code == 200
        assert "EmbodiedSplat" in resp.text
