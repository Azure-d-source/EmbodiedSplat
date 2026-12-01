"""Integration tests for M2 ingestion, video extraction, revisions, and dual-carrier NBV."""

from __future__ import annotations

import hashlib
import io
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import inspect

from src.backend.application.scene_service import SceneService
from src.backend.core.config import Settings
from src.backend.infrastructure.media.video_extractor import (
    ExtractedCandidateSpec,
    ExtractedVideoResult,
)
from src.backend.main import create_app


def _make_png_bytes(color: tuple[int, int, int], size: tuple[int, int] = (32, 24)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


class _StubVideoExtractor:
    def extract_candidates(
        self,
        *,
        video_path: Path,
        work_dir: Path,
        start_seconds: float,
        duration_seconds: float | None,
        fps: float,
        max_frames: int,
    ) -> ExtractedVideoResult:
        del work_dir, start_seconds, duration_seconds, fps, max_frames
        frame1 = _make_png_bytes((20, 140, 120))
        frame2 = _make_png_bytes((35, 90, 210))
        return ExtractedVideoResult(
            ffmpeg_version="ffmpeg version stub-7.0",
            video_sha256=hashlib.sha256(video_path.read_bytes()).hexdigest(),
            candidates=[
                ExtractedCandidateSpec(
                    frame_index=1,
                    filename="frame_0001.png",
                    sha256=hashlib.sha256(frame1).hexdigest(),
                    width=32,
                    height=24,
                    size_bytes=len(frame1),
                    data=frame1,
                ),
                ExtractedCandidateSpec(
                    frame_index=2,
                    filename="frame_0002.png",
                    sha256=hashlib.sha256(frame2).hexdigest(),
                    width=32,
                    height=24,
                    size_bytes=len(frame2),
                    data=frame2,
                ),
            ],
        )


def test_alembic_m2_migration_roundtrip(tmp_path: Path) -> None:
    db_path = tmp_path / "m2_migrated.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    ini_path = (
        Path(__file__).resolve().parents[2]
        / "src"
        / "backend"
        / "infrastructure"
        / "db"
        / "alembic.ini"
    )
    cfg = Config(str(ini_path))
    cfg.set_main_option("sqlalchemy.url", db_url)

    command.upgrade(cfg, "head")
    app = create_app(Settings(data_dir=tmp_path, database_url=db_url, auto_create_schema=False))
    with TestClient(app):
        tables = set(inspect(app.state.db_engine).get_table_names())
        assert {
            "media_assets",
            "asset_uploads",
            "video_imports",
            "video_candidates",
            "revisions",
            "revision_assets",
        } <= tables

    command.downgrade(cfg, "20261130_01")
    app_down = create_app(
        Settings(data_dir=tmp_path, database_url=db_url, auto_create_schema=False)
    )
    with TestClient(app_down):
        tables_after = set(inspect(app_down.state.db_engine).get_table_names())
        assert "media_assets" not in tables_after
        assert "revisions" not in tables_after


def test_scene_lifecycle_public_clone_and_isolation(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    with TestClient(app) as client_a, TestClient(app) as client_b:
        assert client_a.post("/api/v1/auth/demo-login").status_code == 200
        showcase = client_a.get("/api/v1/showcase/scenes").json()["data"]["items"][0]
        cloned = client_a.post(f"/api/v1/scenes/import-public/{showcase['showcase_id']}")
        assert cloned.status_code == 201
        scene_id = cloned.json()["data"]["scene_id"]
        assert cloned.json()["data"]["source_kind"] == "public_dataset"

        renamed = client_a.patch(
            f"/api/v1/scenes/{scene_id}",
            json={"title": "重命名后的公开样例工作台副本"},
        )
        assert renamed.status_code == 200
        assert renamed.json()["data"]["title"] == "重命名后的公开样例工作台副本"

        archived = client_a.post(f"/api/v1/scenes/{scene_id}/archive")
        assert archived.status_code == 200
        assert archived.json()["data"]["status"] == "archived"

        blocked = client_a.patch(f"/api/v1/scenes/{scene_id}", json={"title": "blocked"})
        assert blocked.status_code == 409
        assert blocked.json()["code"] == "SCENE_ARCHIVED"

        restored = client_a.post(f"/api/v1/scenes/{scene_id}/restore")
        assert restored.status_code == 200
        assert restored.json()["data"]["status"] == "active"

        # Foreign team isolation returns 404
        client_b.post(
            "/api/v1/auth/register",
            json={
                "email": "foreign@example.test",
                "password": "StrongPassword!123",
                "display_name": "Foreign",
                "team_name": "Foreign Team",
            },
        )
        assert client_b.get(f"/api/v1/scenes/{scene_id}").status_code == 404


def test_asset_upload_dedup_withdraw_and_revision_freeze(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    with TestClient(app) as client, TestClient(app) as outsider:
        client.post("/api/v1/auth/demo-login")
        scene_id = client.post(
            "/api/v1/scenes",
            json={"title": "双载体仿真采集测试", "source_kind": "sim_rover"},
        ).json()["data"]["scene_id"]

        img1 = _make_png_bytes((10, 120, 90))
        img2 = _make_png_bytes((200, 60, 40))

        # Invalid image rejected
        bad = client.post(
            f"/api/v1/scenes/{scene_id}/assets",
            files={"image": ("broken.png", b"not-an-image", "image/png")},
            data={"view_label": "正面"},
        )
        assert bad.status_code == 422
        assert bad.json()["code"] == "ASSET_INVALID_IMAGE"

        # Upload first image (layout_a)
        up1 = client.post(
            f"/api/v1/scenes/{scene_id}/assets",
            files={"image": ("v1.png", img1, "image/png")},
            data={
                "view_label": "rover_low_000",
                "capture_id": "cap-001",
                "origin_kind": "sim_rover",
                "layout_key": "layout_a",
            },
        )
        assert up1.status_code == 201
        asset1 = up1.json()["data"]

        # Duplicate SHA-256 with new capture_id deduplicates to same asset_id
        up1_dup = client.post(
            f"/api/v1/scenes/{scene_id}/assets",
            files={"image": ("v1_copy.png", img1, "image/png")},
            data={
                "view_label": "rover_low_000_copy",
                "capture_id": "cap-002",
                "origin_kind": "sim_rover",
                "layout_key": "layout_a",
            },
        )
        assert up1_dup.status_code == 200
        assert up1_dup.json()["data"]["asset_id"] == asset1["asset_id"]

        history = client.get(f"/api/v1/scenes/{scene_id}/assets/{asset1['asset_id']}/uploads")
        assert history.status_code == 200
        assert len(history.json()["data"]["items"]) == 2

        # Same capture_id with different bytes -> 409 CAPTURE_CONFLICT
        conflict = client.post(
            f"/api/v1/scenes/{scene_id}/assets",
            files={"image": ("v2.png", img2, "image/png")},
            data={
                "view_label": "正面",
                "capture_id": "cap-001",
                "layout_key": "layout_a",
            },
        )
        assert conflict.status_code == 409
        assert conflict.json()["code"] == "CAPTURE_CONFLICT"

        # Upload second image under layout_b -> mixing layouts in revision rejected
        up2_b = client.post(
            f"/api/v1/scenes/{scene_id}/assets",
            files={"image": ("v2.png", img2, "image/png")},
            data={
                "view_label": "rover_raised_090",
                "capture_id": "cap-003",
                "origin_kind": "sim_rover",
                "layout_key": "layout_b",
            },
        )
        assert up2_b.status_code == 201
        asset2_b = up2_b.json()["data"]

        mixed_rev = client.post(
            f"/api/v1/scenes/{scene_id}/revisions",
            json={"asset_ids": [asset1["asset_id"], asset2_b["asset_id"]]},
        )
        assert mixed_rev.status_code == 422
        assert mixed_rev.json()["code"] == "REVISION_MIXED_LAYOUT"

        # Freeze revision on layout_a (201) then idempotent repeat (200)
        rev1 = client.post(
            f"/api/v1/scenes/{scene_id}/revisions",
            json={"asset_ids": [asset1["asset_id"]]},
        )
        assert rev1.status_code == 201
        assert rev1.json()["data"]["version"] == 1
        rev1_again = client.post(
            f"/api/v1/scenes/{scene_id}/revisions",
            json={"asset_ids": [asset1["asset_id"]]},
        )
        assert rev1_again.status_code == 200
        assert rev1_again.json()["data"]["revision_id"] == rev1.json()["data"]["revision_id"]

        # Asset in revision cannot be withdrawn (409 ASSET_IN_USE)
        del_in_use = client.delete(f"/api/v1/scenes/{scene_id}/assets/{asset1['asset_id']}")
        assert del_in_use.status_code == 409
        assert del_in_use.json()["code"] == "ASSET_IN_USE"

        # Unused asset can be withdrawn, then cannot be frozen (409 ASSET_WITHDRAWN)
        del_unused = client.delete(f"/api/v1/scenes/{scene_id}/assets/{asset2_b['asset_id']}")
        assert del_unused.status_code == 200
        frozen_withdrawn = client.post(
            f"/api/v1/scenes/{scene_id}/revisions",
            json={"asset_ids": [asset2_b["asset_id"]]},
        )
        assert frozen_withdrawn.status_code == 409
        assert frozen_withdrawn.json()["code"] == "ASSET_WITHDRAWN"

        # File serving works for team and returns 404 to guest/foreigner
        file_ok = client.get(asset1["file_url"])
        assert file_ok.status_code == 200
        assert file_ok.content == img1
        assert outsider.get(asset1["file_url"]).status_code == 404


def test_video_import_and_dual_carrier_nbv_endpoints(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    with TestClient(app) as client:
        # Inject deterministic stub video extractor for MP4 test without requiring external MP4
        app.state.scene_service = SceneService(
            app.state.session_factory,
            app.state.storage,
            _StubVideoExtractor(),
        )
        client.post("/api/v1/auth/demo-login")
        scene_id = client.post(
            "/api/v1/scenes",
            json={"title": "视频抽帧与 NBV 测试", "source_kind": "video_frame"},
        ).json()["data"]["scene_id"]

        vid_resp = client.post(
            f"/api/v1/scenes/{scene_id}/videos?filename=walkthrough.mp4&fps=2&max_frames=12",
            content=b"\x00\x00\x00\x18ftypmp42fake-mp4-stream",
            headers={"content-type": "video/mp4"},
        )
        assert vid_resp.status_code == 201
        vid_data = vid_resp.json()["data"]
        assert len(vid_data["candidates"]) == 2

        cand_ids = [c["candidate_id"] for c in vid_data["candidates"]]
        imported = client.post(
            f"/api/v1/scenes/{scene_id}/videos/{vid_data['video_id']}/import",
            json={"candidate_ids": cand_ids, "layout_key": "video_pass_1"},
        )
        assert imported.status_code == 201
        assert len(imported.json()["data"]["items"]) == 2
        assert imported.json()["data"]["items"][0]["origin_kind"] == "video_frame"

        # Dual-carrier catalog & real Embodied-NBV trajectory planning
        carriers_resp = client.get("/api/v1/sim/carriers")
        assert carriers_resp.status_code == 200
        carriers = {c["carrier_id"]: c for c in carriers_resp.json()["data"]["items"]}
        assert set(carriers) == {"arm", "rover"}
        assert carriers["arm"]["pure_vision_only"] is True
        assert carriers["arm"]["supports_grasping"] is False
        assert "urdf" in carriers["arm"]["supported_model_formats"]

        rover_plan = client.post(
            "/api/v1/sim/nbv/plan",
            json={"carrier": "rover", "total_budget": 4, "plan_stride": 6},
        )
        assert rover_plan.status_code == 200
        assert rover_plan.json()["data"]["carrier"] == "rover"
        assert len(rover_plan.json()["data"]["selected_poses"]) == 4
        assert rover_plan.json()["data"]["final_surface_recall"] > 0

        arm_plan = client.post(
            "/api/v1/sim/nbv/plan",
            json={"carrier": "arm", "total_budget": 4, "plan_stride": 6},
        )
        assert arm_plan.status_code == 200
        assert arm_plan.json()["data"]["carrier"] == "arm_6dof"
        assert len(arm_plan.json()["data"]["selected_poses"]) == 4


def test_asset_force_delete_replace_and_job_delete(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    with TestClient(app) as client:
        client.post("/api/v1/auth/demo-login")
        scene_id = client.post(
            "/api/v1/scenes",
            json={"title": "照片替换与成果删除闭环测试", "source_kind": "sim_snake"},
        ).json()["data"]["scene_id"]

        img1 = _make_png_bytes((20, 120, 180))
        img2 = _make_png_bytes((180, 90, 30))
        img_replacement = _make_png_bytes((45, 190, 95), size=(48, 36))

        a1 = client.post(
            f"/api/v1/scenes/{scene_id}/assets",
            files={"image": ("f1.png", img1, "image/png")},
            data={"view_label": "layout_a:rover_low_az0", "origin_kind": "sim_rover"},
        ).json()["data"]
        a2 = client.post(
            f"/api/v1/scenes/{scene_id}/assets",
            files={"image": ("f2.png", img2, "image/png")},
            data={"view_label": "layout_a:rover_low_az90", "origin_kind": "sim_rover"},
        ).json()["data"]

        rev = client.post(
            f"/api/v1/scenes/{scene_id}/revisions",
            json={"asset_ids": [a1["asset_id"], a2["asset_id"]]},
        ).json()["data"]

        # 1. Default withdraw on frozen asset still returns 409 ASSET_IN_USE
        blocked = client.delete(f"/api/v1/scenes/{scene_id}/assets/{a1['asset_id']}")
        assert blocked.status_code == 409
        assert blocked.json()["code"] == "ASSET_IN_USE"

        # 2. Atomic replace works even after freezing, swapping in new image cleanly
        replaced_resp = client.put(
            f"/api/v1/scenes/{scene_id}/assets/{a1['asset_id']}/replace",
            files={"image": ("f1_retake.png", img_replacement, "image/png")},
            data={"view_label": "layout_a:rover_raised_az0", "origin_kind": "sim_rover"},
        )
        assert replaced_resp.status_code == 200
        new_asset = replaced_resp.json()["data"]
        assert new_asset["asset_id"] != a1["asset_id"]
        assert new_asset["width"] == 48 and new_asset["height"] == 36
        assert new_asset["view_label"] == "layout_a:rover_raised_az0"

        # 3. Force delete removes frozen asset a2 from active list while preserving DB integrity
        forced = client.delete(f"/api/v1/scenes/{scene_id}/assets/{a2['asset_id']}?force=true")
        assert forced.status_code == 200
        assert forced.json()["data"]["withdrawn"] is True

        active_ids = [
            item["asset_id"]
            for item in client.get(f"/api/v1/scenes/{scene_id}/assets").json()["data"]["items"]
        ]
        assert active_ids == [new_asset["asset_id"]]

        # 4. Submit & delete a reconstruction job cleanly
        job_resp = client.post(
            "/api/v1/jobs",
            json={
                "scene_id": scene_id,
                "revision_id": rev["revision_id"],
                "recipe_id": "mock-point-cloud-v1",
            },
        )
        assert job_resp.status_code == 202
        job_id = job_resp.json()["data"]["job_id"]

        del_job = client.delete(f"/api/v1/jobs/{job_id}")
        assert del_job.status_code == 200
        assert del_job.json()["data"]["deleted"] is True
        remaining_jobs = client.get(f"/api/v1/scenes/{scene_id}/jobs").json()["data"]["items"]
        assert remaining_jobs == []
