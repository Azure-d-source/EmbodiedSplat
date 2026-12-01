"""Functional tests for RBAC, team isolation, archive guards, and ingestion rules."""

from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from src.backend.core.config import Settings
from src.backend.main import create_app

ORIGIN_HEADERS = {"Origin": "http://127.0.0.1:8000"}


def _png(color: tuple[int, int, int]) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (32, 32), color).save(buf, format="PNG")
    return buf.getvalue()


def test_rbac_team_isolation_and_session_revocation(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))

    with (
        TestClient(app) as admin_a,
        TestClient(app) as member_a,
        TestClient(app) as admin_b,
    ):
        # 1. Create Team A (demo admin) and join Team A as member (no team_name)
        assert admin_a.post("/api/v1/auth/demo-login", headers=ORIGIN_HEADERS).status_code == 200
        reg_member = member_a.post(
            "/api/v1/auth/register",
            headers=ORIGIN_HEADERS,
            json={
                "email": "member.a@example.test",
                "password": "StrongPassword!123",
                "display_name": "Team A Member",
            },
        )
        assert reg_member.status_code == 201
        assert reg_member.json()["data"]["user"]["role"] == "member"

        # Member cannot register new model recipes (admin-only)
        forbidden_recipe = member_a.post(
            "/api/v1/recipes",
            headers=ORIGIN_HEADERS,
            json={
                "recipe_id": "member-hack-v1",
                "job_kind": "splat",
                "name": "Unauthorized",
                "version": "1.0.0",
                "engine_key": "mock_pipeline",
                "min_vram_gb": 0,
            },
        )
        assert forbidden_recipe.status_code == 403
        assert forbidden_recipe.json()["code"] == "PERM_FORBIDDEN"

        # 2. Create Team B admin in an isolated tenant
        reg_b = admin_b.post(
            "/api/v1/auth/register",
            headers=ORIGIN_HEADERS,
            json={
                "email": "admin.b@example.test",
                "password": "StrongPassword!123",
                "display_name": "Team B Admin",
                "team_name": "Team B Lab",
            },
        )
        assert reg_b.status_code == 201
        assert reg_b.json()["data"]["user"]["role"] == "admin"

        scene_a = admin_a.post(
            "/api/v1/scenes",
            headers=ORIGIN_HEADERS,
            json={"title": "Team A Private Scene", "source_kind": "sim_rover"},
        ).json()["data"]["scene_id"]
        asset_a = admin_a.post(
            f"/api/v1/scenes/{scene_a}/assets",
            headers=ORIGIN_HEADERS,
            files={"image": ("a1.png", _png((20, 40, 60)), "image/png")},
            data={"view_label": "a1", "origin_kind": "sim_rover"},
        ).json()["data"]

        # Team B cannot read, modify, or download Team A scene/assets
        assert admin_b.get(f"/api/v1/scenes/{scene_a}").status_code == 404
        assert admin_b.get(asset_a["file_url"]).status_code == 404
        assert (
            admin_b.post(
                f"/api/v1/scenes/{scene_a}/revisions",
                headers=ORIGIN_HEADERS,
                json={"asset_ids": [asset_a["asset_id"]]},
            ).status_code
            == 404
        )

        # Logout revokes session token immediately
        assert member_a.post("/api/v1/auth/logout", headers=ORIGIN_HEADERS).status_code == 200
        assert member_a.get("/api/v1/auth/me").status_code == 401


def test_archive_guards_and_min_frames_validation(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))

    with TestClient(app) as client:
        assert client.post("/api/v1/auth/demo-login", headers=ORIGIN_HEADERS).status_code == 200
        scene_id = client.post(
            "/api/v1/scenes",
            headers=ORIGIN_HEADERS,
            json={"title": "归档与最小帧门禁测试", "source_kind": "sim_arm"},
        ).json()["data"]["scene_id"]

        # Upload 2 frames and freeze revision
        ids: list[str] = []
        for idx in range(2):
            up = client.post(
                f"/api/v1/scenes/{scene_id}/assets",
                headers=ORIGIN_HEADERS,
                files={"image": (f"f{idx}.png", _png((idx * 80, 50, 90)), "image/png")},
                data={"view_label": f"arm_{idx}", "origin_kind": "sim_arm"},
            )
            assert up.status_code == 201
            ids.append(up.json()["data"]["asset_id"])
        rev_id = client.post(
            f"/api/v1/scenes/{scene_id}/revisions",
            headers=ORIGIN_HEADERS,
            json={"asset_ids": ids},
        ).json()["data"]["revision_id"]

        # Non-mock splat recipe requires >= 3 distinct photos
        min_frame_err = client.post(
            "/api/v1/jobs",
            headers=ORIGIN_HEADERS,
            json={
                "scene_id": scene_id,
                "revision_id": rev_id,
                "recipe_id": "brush-3dgs-local-v1",
            },
        )
        assert min_frame_err.status_code == 422
        assert min_frame_err.json()["code"] == "RECIPE_MIN_FRAMES_UNMET"

        # Archive scene blocks uploads, revisions, and job submissions; restore re-enables them
        arch = client.post(f"/api/v1/scenes/{scene_id}/archive", headers=ORIGIN_HEADERS)
        assert arch.status_code == 200
        assert arch.json()["data"]["status"] == "archived"

        blocked_job = client.post(
            "/api/v1/jobs",
            headers=ORIGIN_HEADERS,
            json={
                "scene_id": scene_id,
                "revision_id": rev_id,
                "recipe_id": "mock-splat-v1",
            },
        )
        assert blocked_job.status_code == 409
        assert blocked_job.json()["code"] == "SCENE_ARCHIVED"

        restored = client.post(f"/api/v1/scenes/{scene_id}/restore", headers=ORIGIN_HEADERS)
        assert restored.status_code == 200
        assert restored.json()["data"]["status"] == "active"

        ok_job = client.post(
            "/api/v1/jobs",
            headers=ORIGIN_HEADERS,
            json={
                "scene_id": scene_id,
                "revision_id": rev_id,
                "recipe_id": "mock-splat-v1",
            },
        )
        assert ok_job.status_code == 202
