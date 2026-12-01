"""Integration tests for M1 Alembic migrations, Auth/Registration, RBAC, and Public Showcase."""

from __future__ import annotations

from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import inspect

from src.backend.core.config import Settings
from src.backend.core.security import SESSION_COOKIE_NAME
from src.backend.infrastructure.db.models import SceneModel
from src.backend.infrastructure.db.session import create_db_engine, create_session_factory
from src.backend.main import create_app


def _make_alembic_config(db_url: str) -> Config:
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
    return cfg


def test_alembic_upgrade_downgrade_roundtrip_and_serve(tmp_path: Path) -> None:
    db_path = tmp_path / "migrated.db"
    db_url = f"sqlite:///{db_path.as_posix()}"
    cfg = _make_alembic_config(db_url)

    command.upgrade(cfg, "head")
    engine = create_db_engine(db_url)
    try:
        tables = set(inspect(engine).get_table_names())
        assert {
            "teams",
            "users",
            "team_members",
            "sessions",
            "scenes",
            "showcase_entries",
            "benchmark_summaries",
            "alembic_version",
        } <= tables
    finally:
        engine.dispose()

    command.downgrade(cfg, "base")
    engine = create_db_engine(db_url)
    try:
        tables_after_down = set(inspect(engine).get_table_names())
        assert "users" not in tables_after_down
        assert "showcase_entries" not in tables_after_down
    finally:
        engine.dispose()

    command.upgrade(cfg, "head")

    app = create_app(
        Settings(
            data_dir=tmp_path,
            database_url=db_url,
            auto_create_schema=False,
        )
    )
    with TestClient(app) as client:
        ready = client.get("/api/v1/health/ready")
        assert ready.status_code == 200
        assert ready.json()["data"]["checks"]["database"] == "ok"


def test_guest_showcase_access_and_protected_route_denial(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    with TestClient(app) as client:
        list_resp = client.get("/api/v1/showcase/scenes")
        assert list_resp.status_code == 200
        list_body = list_resp.json()
        assert list_body["code"] == "OK"
        items = list_body["data"]["items"]
        assert len(items) == 1
        assert list_body["meta"]["pagination"]["total"] == 1

        showcase_id = items[0]["showcase_id"]
        detail_resp = client.get(f"/api/v1/showcase/scenes/{showcase_id}")
        assert detail_resp.status_code == 200
        assert detail_resp.json()["data"]["showcase_id"] == showcase_id

        bench_resp = client.get("/api/v1/showcase/benchmarks")
        assert bench_resp.status_code == 200
        assert len(bench_resp.json()["data"]["items"]) >= 4

        me_resp = client.get("/api/v1/auth/me")
        assert me_resp.status_code == 401
        assert me_resp.json()["code"] == "AUTH_UNAUTHORIZED"

        pub_resp = client.post(
            "/api/v1/showcase/publish",
            json={"scene_id": "missing"},
        )
        assert pub_resp.status_code == 401
        assert pub_resp.json()["code"] == "AUTH_UNAUTHORIZED"


def test_register_login_logout_and_demo_login_policy(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    with TestClient(app) as client:
        reg_resp = client.post(
            "/api/v1/auth/register",
            json={
                "email": "Alice@Example.Test",
                "password": "StrongPassword!123",
                "display_name": "Alice",
                "team_name": "Vision Lab A",
            },
        )
        assert reg_resp.status_code == 201
        reg_body = reg_resp.json()
        assert reg_body["code"] == "OK"
        assert reg_body["data"]["user"]["email"] == "alice@example.test"
        assert reg_body["data"]["user"]["role"] == "admin"
        assert SESSION_COOKIE_NAME in client.cookies

        me_resp = client.get("/api/v1/auth/me")
        assert me_resp.status_code == 200
        assert me_resp.json()["data"]["email"] == "alice@example.test"

        dup_resp = client.post(
            "/api/v1/auth/register",
            json={
                "email": "alice@example.test",
                "password": "StrongPassword!123",
                "display_name": "Alice 2",
            },
        )
        assert dup_resp.status_code == 409
        assert dup_resp.json()["code"] == "AUTH_EMAIL_EXISTS"

        logout_resp = client.post("/api/v1/auth/logout")
        assert logout_resp.status_code == 200
        assert client.get("/api/v1/auth/me").status_code == 401
        guest_sess = client.get("/api/v1/auth/session")
        assert guest_sess.status_code == 200
        assert guest_sess.json()["data"]["authenticated"] is False
        assert guest_sess.json()["data"]["user"] is None

        bad_login = client.post(
            "/api/v1/auth/login",
            json={"email": "alice@example.test", "password": "wrong"},
        )
        assert bad_login.status_code == 401
        assert bad_login.json()["code"] == "AUTH_INVALID_CREDENTIALS"

        ok_login = client.post(
            "/api/v1/auth/login",
            json={"email": "alice@example.test", "password": "StrongPassword!123"},
        )
        assert ok_login.status_code == 200
        assert client.get("/api/v1/auth/me").status_code == 200
        authed_sess = client.get("/api/v1/auth/session")
        assert authed_sess.status_code == 200
        assert authed_sess.json()["data"]["authenticated"] is True
        assert authed_sess.json()["data"]["user"]["email"] == "alice@example.test"

        demo_resp = client.post("/api/v1/auth/demo-login")
        assert demo_resp.status_code == 200
        assert demo_resp.json()["data"]["user"]["email"] == "demo@embodiedsplat.local"

    disabled_demo_app = create_app(Settings(data_dir=tmp_path, allow_demo_login=False))
    with TestClient(disabled_demo_app) as client:
        denied = client.post("/api/v1/auth/demo-login")
        assert denied.status_code == 403
        assert denied.json()["code"] == "PERM_FORBIDDEN"


def test_showcase_publish_rbac_and_team_isolation(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    with (
        TestClient(app) as client_a,
        TestClient(app) as client_b,
        TestClient(app) as client_d,
        TestClient(app) as guest,
    ):
        # User A creates Team A (admin)
        reg_a = client_a.post(
            "/api/v1/auth/register",
            json={
                "email": "admin_a@example.test",
                "password": "StrongPassword!123",
                "display_name": "Admin A",
                "team_name": "Team A",
            },
        )
        assert reg_a.status_code == 201
        user_a = reg_a.json()["data"]["user"]

        # Seed a private scene in Team A directly via DB session factory
        session_factory = create_session_factory(app.state.db_engine)
        with session_factory() as db:
            scene = SceneModel(
                team_id=user_a["team_id"],
                creator_id=user_a["user_id"],
                title="机械臂桌面隐蔽遮挡体扫描",
                description="用于验证管理员发布与团队隔离",
                source_kind="sim_arm",
                visibility="private",
                status="active",
            )
            db.add(scene)
            db.commit()
            scene_id = scene.scene_id

        # Member B & Member D join default team as 'member'
        reg_member_b = client_b.post(
            "/api/v1/auth/register",
            json={
                "email": "member_b@example.test",
                "password": "StrongPassword!123",
                "display_name": "Member B",
            },
        )
        assert reg_member_b.status_code == 201
        user_b = reg_member_b.json()["data"]["user"]
        assert user_b["role"] == "member"

        reg_member_d = client_d.post(
            "/api/v1/auth/register",
            json={
                "email": "member_d@example.test",
                "password": "StrongPassword!123",
                "display_name": "Member D",
            },
        )
        assert reg_member_d.status_code == 201

        # Foreign team member cannot publish Team A's private scene (404 isolation)
        member_foreign_pub = client_b.post(
            "/api/v1/showcase/publish",
            json={"scene_id": scene_id, "category": "sim_arm", "summary": "blocked"},
        )
        assert member_foreign_pub.status_code == 404
        assert member_foreign_pub.json()["code"] == "SCENE_NOT_FOUND"

        # Foreign team admin cannot see or publish Team A's private scene (404 isolation)
        with TestClient(app) as foreign_admin:
            foreign_admin.post(
                "/api/v1/auth/register",
                json={
                    "email": "admin_c@example.test",
                    "password": "StrongPassword!123",
                    "display_name": "Admin C",
                    "team_name": "Team C",
                },
            )
            foreign_pub = foreign_admin.post(
                "/api/v1/showcase/publish",
                json={"scene_id": scene_id, "category": "sim_arm", "summary": "isolated"},
            )
            assert foreign_pub.status_code == 404
            assert foreign_pub.json()["code"] == "SCENE_NOT_FOUND"

        # Team A admin publishes Team A's scene -> Guest and Member B can view it
        pub_ok = client_a.post(
            "/api/v1/showcase/publish",
            json={
                "scene_id": scene_id,
                "category": "sim_arm",
                "summary": "6-DoF 眼在手机械臂主动扫描成果",
                "metrics_summary": {"psnr_mean": 30.12},
                "sort_order": 5,
            },
        )
        assert pub_ok.status_code == 200
        showcase_id_a = pub_ok.json()["data"]["showcase_id"]
        guest_view_a = guest.get(f"/api/v1/showcase/scenes/{showcase_id_a}")
        assert guest_view_a.status_code == 200
        assert guest_view_a.json()["data"]["can_delete"] is False

        # Member B sees Team A's public scene (can_delete=False) and gets 403 on delete
        b_view_a = client_b.get(f"/api/v1/showcase/scenes/{showcase_id_a}")
        assert b_view_a.status_code == 200
        assert b_view_a.json()["data"]["can_delete"] is False
        b_del_a = client_b.delete(f"/api/v1/showcase/scenes/{showcase_id_a}")
        assert b_del_a.status_code == 403
        assert b_del_a.json()["code"] == "PERM_FORBIDDEN"

        # Member B creates their own scene in Studio and publishes it to Public Showcase
        b_scene_resp = client_b.post(
            "/api/v1/scenes",
            json={
                "title": "Member B 自采平衡小车展品",
                "description": "普通成员上传至团队公开档案",
                "source_kind": "sim_rover",
            },
        )
        assert b_scene_resp.status_code == 201
        b_scene_id = b_scene_resp.json()["data"]["scene_id"]

        # Same-team Member D cannot publish Member B's private scene (403)
        d_pub_b = client_d.post(
            "/api/v1/showcase/publish",
            json={"scene_id": b_scene_id, "category": "sim_rover", "summary": "not mine"},
        )
        assert d_pub_b.status_code == 403
        assert d_pub_b.json()["code"] == "PERM_FORBIDDEN"

        # Member B publishes their own scene -> visible to all; only owner/admin can delete
        b_pub_ok = client_b.post(
            "/api/v1/showcase/publish",
            json={"scene_id": b_scene_id, "category": "sim_rover", "summary": "小车全景公开存档"},
        )
        assert b_pub_ok.status_code == 200
        b_showcase_id = b_pub_ok.json()["data"]["showcase_id"]
        assert b_pub_ok.json()["data"]["creator_id"] == user_b["user_id"]
        assert b_pub_ok.json()["data"]["can_delete"] is True

        assert guest.get(f"/api/v1/showcase/scenes/{b_showcase_id}").status_code == 200
        d_view_b = client_d.get(f"/api/v1/showcase/scenes/{b_showcase_id}")
        assert d_view_b.json()["data"]["can_delete"] is False
        assert client_d.delete(f"/api/v1/showcase/scenes/{b_showcase_id}").status_code == 403

        # Member B can delete their own public archive entry
        b_del_own = client_b.delete(f"/api/v1/showcase/scenes/{b_showcase_id}")
        assert b_del_own.status_code == 200
        assert guest.get(f"/api/v1/showcase/scenes/{b_showcase_id}").status_code == 404

        # Member B re-publishes, and Admin can delete ANY user's uploaded public archive entry
        b_repub = client_b.post(
            "/api/v1/showcase/publish",
            json={"scene_id": b_scene_id, "category": "sim_rover", "summary": "再次上传"},
        )
        assert b_repub.status_code == 200
        b_showcase_id_2 = b_repub.json()["data"]["showcase_id"]
        admin_view_b = client_a.get(f"/api/v1/showcase/scenes/{b_showcase_id_2}")
        assert admin_view_b.status_code == 200
        assert admin_view_b.json()["data"]["can_delete"] is True
        admin_del_b = client_a.delete(f"/api/v1/showcase/scenes/{b_showcase_id_2}")
        assert admin_del_b.status_code == 200
        assert guest.get(f"/api/v1/showcase/scenes/{b_showcase_id_2}").status_code == 404

        # Team A admin unpublishes their own -> Guest receives 404
        unpub_ok = client_a.post(f"/api/v1/showcase/unpublish/{scene_id}")
        assert unpub_ok.status_code == 200
        assert guest.get(f"/api/v1/showcase/scenes/{showcase_id_a}").status_code == 404
