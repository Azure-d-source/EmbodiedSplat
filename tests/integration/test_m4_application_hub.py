"""Module / integration tests for the Embodied Application Hub (/api/v1/applications)."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from src.backend.core.config import Settings
from src.backend.main import create_app

ORIGIN_HEADERS = {"Origin": "http://127.0.0.1:8000"}


def test_guest_access_to_scenarios_papers_and_estimator(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    with TestClient(app) as client:
        # 1. List scenarios (all + filtered)
        resp = client.get("/api/v1/applications/scenarios")
        assert resp.status_code == 200
        body = resp.json()
        assert body["code"] == "OK"
        assert len(body["data"]["items"]) == 5
        assert body["data"]["total_physical_ready"] == 4
        assert body["data"]["total_virtual_sim"] == 1

        rover_resp = client.get("/api/v1/applications/scenarios?carrier_mode=rover_physical")
        assert rover_resp.status_code == 200
        assert len(rover_resp.json()["data"]["items"]) == 3

        # 2. Get single scenario + 404 on unknown
        detail = client.get("/api/v1/applications/scenarios/arm-virtual-inspection")
        assert detail.status_code == 200
        assert detail.json()["data"]["hardware_cost_cny"] == 0

        missing = client.get("/api/v1/applications/scenarios/does-not-exist")
        assert missing.status_code == 404
        assert missing.json()["code"] == "APPLICATION_SCENARIO_NOT_FOUND"

        # 3. Search academic papers (by category, carrier_tag, and keyword)
        papers_resp = client.get("/api/v1/applications/papers?carrier_tag=mobile_rover")
        assert papers_resp.status_code == 200
        assert papers_resp.json()["data"]["total"] >= 5

        core_papers = client.get("/api/v1/applications/papers?category=core_3dgs")
        assert core_papers.status_code == 200
        core_data = core_papers.json()["data"]
        assert core_data["total"] == len(core_data["items"])
        assert all(p["category"] == "core_3dgs" for p in core_data["items"])
        assert any(p["paper_id"] == "da3-2026" for p in core_data["items"])

        search_resp = client.get("/api/v1/applications/papers?keyword=FisherRF")
        assert search_resp.status_code == 200
        assert search_resp.json()["data"]["total"] == 1
        fisher_paper = search_resp.json()["data"]["items"][0]
        assert fisher_paper["paper_id"] == "fisherrf-2024"
        assert "ECCV 2024" in fisher_paper["venue"]

        # 3b. Official roadmap & achievements (guest readable)
        roadmap_resp = client.get("/api/v1/applications/roadmap")
        assert roadmap_resp.status_code == 200
        roadmap_data = roadmap_resp.json()["data"]
        assert "github.com/Azure-d-source/EmbodiedSplat" in roadmap_data["repo_url"]
        assert len(roadmap_data["achievements"]) == 3
        assert len(roadmap_data["milestones"]) == 4

        # 4. Run engineering estimator (guest accessible)
        est_resp = client.post(
            "/api/v1/applications/estimate",
            headers=ORIGIN_HEADERS,
            json={
                "scenario_id": "rover-campus-inspection",
                "carrier_mode": "rover_physical",
                "hardware_tier": "standard_rover",
                "compute_mode": "local_4060",
                "area_sqm": 40,
                "target_views": 36,
                "has_panoramic_camera": True,
            },
        )
        assert est_resp.status_code == 200
        est_data = est_resp.json()["data"]
        assert est_data["hardware_cost_cny"] == 988
        assert est_data["savings_pct"] > 99.0

        # 5. Plans require authentication
        plans_unauth = client.get("/api/v1/applications/plans")
        assert plans_unauth.status_code == 401
        assert plans_unauth.json()["code"] == "AUTH_UNAUTHORIZED"


def test_plan_crud_status_machine_and_team_isolation(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    with TestClient(app) as client_a, TestClient(app) as client_b:
        # Team A via demo-login
        login_a = client_a.post("/api/v1/auth/demo-login", headers=ORIGIN_HEADERS)
        assert login_a.status_code == 200

        # Team B via register
        reg_b = client_b.post(
            "/api/v1/auth/register",
            headers=ORIGIN_HEADERS,
            json={
                "email": "team_b@example.com",
                "password": "Password123!",
                "display_name": "Team B Member",
                "team_name": "Team B Robotics",
            },
        )
        assert reg_b.status_code == 201

        # Team A creates a physical rover plan
        created = client_a.post(
            "/api/v1/applications/plans",
            headers=ORIGIN_HEADERS,
            json={
                "scenario_id": "rover-heritage-museum",
                "title": "校史馆一层小车建档计划",
                "carrier_mode": "rover_physical",
                "hardware_tier": "standard_rover",
                "compute_mode": "local_4060",
                "area_sqm": 20,
                "target_views": 28,
                "has_panoramic_camera": True,
                "notes": "展柜需加装偏振滤镜",
            },
        )
        assert created.status_code == 200
        plan = created.json()["data"]
        plan_id = plan["plan_id"]
        assert plan["status"] == "draft"
        assert plan["estimate"]["hardware_cost_cny"] == 988

        # Team B cannot see or mutate Team A's plan
        list_b = client_b.get("/api/v1/applications/plans")
        assert list_b.status_code == 200
        assert list_b.json()["data"]["items"] == []

        cross_patch = client_b.patch(
            f"/api/v1/applications/plans/{plan_id}/status",
            headers=ORIGIN_HEADERS,
            json={"status": "validated"},
        )
        assert cross_patch.status_code == 404
        assert cross_patch.json()["code"] == "APPLICATION_PLAN_NOT_FOUND"

        # Invalid status transition (draft -> deployed directly) rejected with 409
        invalid_trans = client_a.patch(
            f"/api/v1/applications/plans/{plan_id}/status",
            headers=ORIGIN_HEADERS,
            json={"status": "deployed"},
        )
        assert invalid_trans.status_code == 409
        assert invalid_trans.json()["code"] == "APPLICATION_PLAN_INVALID_STATUS"

        # Valid status progression: draft -> validated -> field_ready -> deployed
        for next_status in ("validated", "field_ready", "deployed"):
            patch_resp = client_a.patch(
                f"/api/v1/applications/plans/{plan_id}/status",
                headers=ORIGIN_HEADERS,
                json={"status": next_status},
            )
            assert patch_resp.status_code == 200
            assert patch_resp.json()["data"]["status"] == next_status

        # Filter plans by status
        filtered = client_a.get("/api/v1/applications/plans?status=deployed")
        assert filtered.status_code == 200
        assert len(filtered.json()["data"]["items"]) == 1

        # Delete plan
        deleted = client_a.delete(
            f"/api/v1/applications/plans/{plan_id}",
            headers=ORIGIN_HEADERS,
        )
        assert deleted.status_code == 200
        assert deleted.json()["data"]["deleted"] is True

        after_delete = client_a.get("/api/v1/applications/plans")
        assert after_delete.json()["data"]["items"] == []
