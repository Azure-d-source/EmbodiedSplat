"""System / E2E test: Health -> App Hub -> Dual-Carrier NBV -> Pipeline -> Benchmark -> Showcase."""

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

ORIGIN_HEADERS = {"Origin": "http://127.0.0.1:8000"}


def _png_bytes(color: tuple[int, int, int]) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color).save(buf, format="PNG")
    return buf.getvalue()


def test_system_dual_carrier_nbv_pipeline_benchmark_and_showcase_e2e(tmp_path: Path) -> None:
    worker_token = "sys-e2e-token-2026"
    app = create_app(
        Settings(
            data_dir=tmp_path / "server",
            worker_token=worker_token,
            allow_mock_fallback=True,
        )
    )
    registry = create_default_registry()

    with (
        TestClient(app) as client,
        TestClient(app) as guest,
        TestClient(app) as worker_asgi,
    ):
        # 1. System readiness & guest public discovery
        ready = guest.get("/api/v1/health/ready")
        assert ready.status_code == 200
        assert ready.json()["data"]["status"] == "ready"
        assert guest.get("/api/v1/applications/scenarios").status_code == 200

        # 2. Authenticate and launch scene from virtual 6-DoF arm application blueprint
        assert client.post("/api/v1/auth/demo-login", headers=ORIGIN_HEADERS).status_code == 200
        plan = client.post(
            "/api/v1/applications/plans",
            headers=ORIGIN_HEADERS,
            json={
                "scenario_id": "arm-virtual-inspection",
                "title": "系统验收 · 机械臂虚拟工位全链路",
                "carrier_mode": "arm_virtual",
                "hardware_tier": "virtual_sim_only",
                "compute_mode": "local_4060",
                "area_sqm": 4.0,
                "target_views": 16,
                "has_panoramic_camera": False,
            },
        )
        assert plan.status_code == 200
        plan_id = plan.json()["data"]["plan_id"]

        launched = client.post(
            f"/api/v1/applications/plans/{plan_id}/launch-scene",
            headers=ORIGIN_HEADERS,
        )
        assert launched.status_code == 200
        launch_data = launched.json()["data"]
        scene_id = launch_data["scene_id"]
        assert launch_data["recommended_carrier"] == "arm"
        assert launch_data["studio_url"] == f"/studio?scene={scene_id}&carrier=arm"

        # 3. Verify dual-carrier NBV endpoints emit consistent postures for rover & arm
        rover_nbv = client.post(
            "/api/v1/sim/nbv/plan",
            headers=ORIGIN_HEADERS,
            json={"carrier": "rover", "total_budget": 6, "plan_stride": 6},
        ).json()["data"]
        assert {p["posture"] for p in rover_nbv["selected_poses"]} <= {"low", "raised"}

        arm_nbv = client.post(
            "/api/v1/sim/nbv/plan",
            headers=ORIGIN_HEADERS,
            json={"carrier": "arm", "total_budget": 6, "plan_stride": 6},
        ).json()["data"]
        assert {p["posture"] for p in arm_nbv["selected_poses"]} <= {"low", "mid", "overhead"}

        # 4. Ingest multi-source frames (sim_rover + sim_arm) and freeze Revision
        asset_ids: list[str] = []
        for idx, (kind, color) in enumerate(
            (
                ("sim_rover", (30, 120, 210)),
                ("sim_arm", (220, 110, 40)),
                ("sim_arm", (60, 180, 130)),
            ),
            start=1,
        ):
            up = client.post(
                f"/api/v1/scenes/{scene_id}/assets",
                headers=ORIGIN_HEADERS,
                files={"image": (f"cap_{idx}.png", _png_bytes(color), "image/png")},
                data={
                    "view_label": f"layout_a:{kind}_{idx}",
                    "origin_kind": kind,
                    "layout_key": "layout_a",
                },
            )
            assert up.status_code == 201
            asset_ids.append(up.json()["data"]["asset_id"])

        rev_id = client.post(
            f"/api/v1/scenes/{scene_id}/revisions",
            headers=ORIGIN_HEADERS,
            json={"asset_ids": asset_ids},
        ).json()["data"]["revision_id"]

        # 5. Submit all 4 reconstruction/evaluation pipeline stages
        submitted_jobs: list[str] = []
        for recipe_id in (
            "mock-point-cloud-v1",
            "da3-purify-edge-v1",
            "mock-splat-v1",
            "render-eval-v1",
        ):
            resp = client.post(
                "/api/v1/jobs",
                headers=ORIGIN_HEADERS,
                json={
                    "scene_id": scene_id,
                    "revision_id": rev_id,
                    "recipe_id": recipe_id,
                    "params_override": {"exhibit_preset": "cad"},
                },
            )
            assert resp.status_code == 202
            submitted_jobs.append(resp.json()["data"]["job_id"])

        agent = WorkerAgent(
            WorkerAgentSettings(
                worker_name="sys-e2e-worker",
                profile_name="mock-cpu",
                vram_gb=0,
                has_gpu=False,
                is_mock=True,
                supported_engines=("mock_pipeline",),
                work_dir=tmp_path / "worker",
            ),
            registry,
            client=WorkerHttpClient(
                api_url="http://testserver",
                worker_token=worker_token,
                http_client=worker_asgi,
            ),
        )
        for expected_job_id in submitted_jobs:
            assert agent.run_once() == expected_job_id
        assert agent.run_once() is None

        # 6. Verify revision results, SHA-256 artifact integrity, and benchmark table exports
        results = client.get(f"/api/v1/scenes/{scene_id}/revisions/{rev_id}/results").json()["data"]
        assert set(results["by_kind"]) == {"point_cloud", "da3_purify", "splat", "evaluate"}
        splat_job = results["by_kind"]["splat"]["latest_succeeded"]
        glb_art = next(a for a in splat_job["artifacts"] if a["filename"] == "scene.glb")
        dl = client.get(glb_art["download_url"])
        assert dl.status_code == 200
        assert hashlib.sha256(dl.content).hexdigest() == glb_art["sha256"]

        eval_job_id = results["by_kind"]["evaluate"]["latest_succeeded"]["job_id"]
        cmp_resp = client.post(
            "/api/v1/benchmarks/compare",
            headers=ORIGIN_HEADERS,
            json={"job_ids": [eval_job_id]},
        )
        assert cmp_resp.status_code == 200
        assert len(cmp_resp.json()["data"]["rows"]) == 1

        md_export = client.post(
            "/api/v1/benchmarks/export?format=markdown",
            headers=ORIGIN_HEADERS,
            json={"job_ids": [eval_job_id]},
        )
        assert md_export.status_code == 200
        assert "PSNR" in md_export.text

        # 7. Publish scene to public showcase and verify unauthenticated guest visibility
        pub = client.post(
            "/api/v1/showcase/publish",
            headers=ORIGIN_HEADERS,
            json={
                "scene_id": scene_id,
                "category": "dual_carrier",
                "summary": "系统全链路端到端验证展品",
                "preview_glb_url": glb_art["download_url"],
                "sort_order": 1,
            },
        )
        assert pub.status_code == 200
        showcase_id = pub.json()["data"]["showcase_id"]

        guest_detail = guest.get(f"/api/v1/showcase/scenes/{showcase_id}")
        assert guest_detail.status_code == 200
        assert guest_detail.json()["data"]["scene_id"] == scene_id
