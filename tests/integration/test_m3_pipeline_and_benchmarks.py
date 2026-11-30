"""Integration tests for M3 migration, recipes, capability routing, prebuilt import, and eval."""

from __future__ import annotations

import hashlib
import io
import json
from datetime import timedelta
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import inspect

from src.backend.core.config import Settings
from src.backend.infrastructure.db.base import utc_now
from src.backend.infrastructure.db.models import JobRunModel
from src.backend.main import create_app
from src.backend.tools.export_openapi import build_openapi_schema


def _png_bytes(color: tuple[int, int, int]) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (24, 24), color).save(buf, format="PNG")
    return buf.getvalue()


def _setup_scene_and_revision(client: TestClient) -> tuple[str, str]:
    client.post("/api/v1/auth/demo-login")
    scene_id = client.post(
        "/api/v1/scenes",
        json={"title": "M3 流水线测试场景", "source_kind": "sim_arm"},
    ).json()["data"]["scene_id"]
    asset_ids: list[str] = []
    for idx, color in enumerate(((10, 80, 120), (30, 110, 150), (60, 140, 180)), start=1):
        resp = client.post(
            f"/api/v1/scenes/{scene_id}/assets",
            files={"image": (f"v{idx}.png", _png_bytes(color), "image/png")},
            data={"view_label": f"arm_view_{idx}", "origin_kind": "sim_arm"},
        )
        assert resp.status_code == 201
        asset_ids.append(resp.json()["data"]["asset_id"])
    rev_id = client.post(
        f"/api/v1/scenes/{scene_id}/revisions",
        json={"asset_ids": asset_ids},
    ).json()["data"]["revision_id"]
    return scene_id, rev_id


def test_alembic_m3_migration_roundtrip(tmp_path: Path) -> None:
    db_path = tmp_path / "m3.db"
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
            "model_recipes",
            "worker_nodes",
            "job_runs",
            "artifacts",
            "evaluation_reports",
        } <= tables

    command.downgrade(cfg, "20261130_02")
    app_down = create_app(
        Settings(data_dir=tmp_path, database_url=db_url, auto_create_schema=False)
    )
    with TestClient(app_down):
        tables_after = set(inspect(app_down.state.db_engine).get_table_names())
        assert "job_runs" not in tables_after
        assert "evaluation_reports" not in tables_after


def test_recipes_capability_routing_lease_reclaim_and_rerun(tmp_path: Path) -> None:
    app = create_app(
        Settings(
            data_dir=tmp_path,
            worker_token="top-secret-worker-token",
            allow_mock_fallback=False,
        )
    )
    with TestClient(app) as client:
        scene_id, rev_id = _setup_scene_and_revision(client)

        # Recipes listed & Admin registers a new Round 2 recipe dynamically
        recipes = client.get("/api/v1/recipes").json()["data"]["items"]
        assert any(r["recipe_id"] == "edge-aware-3dgs-r2" for r in recipes)

        new_recipe = client.post(
            "/api/v1/recipes",
            json={
                "recipe_id": "custom-r2-fast-dn",
                "job_kind": "splat",
                "name": "Fast Edge-Aware DN-Splatter R2",
                "version": "2.2.0",
                "engine_key": "cloud_round2_3dgs",
                "min_vram_gb": 24,
                "default_params": {"steps": 12000, "ssim_weight": 0.45},
            },
        )
        assert new_recipe.status_code == 201

        # Submit heavy R2 job (requires 24GB VRAM)
        sub = client.post(
            "/api/v1/jobs",
            json={
                "scene_id": scene_id,
                "revision_id": rev_id,
                "recipe_id": "custom-r2-fast-dn",
            },
        )
        assert sub.status_code == 202
        job_id = sub.json()["data"]["job_id"]

        # Duplicate submit reuses first job idempotently
        sub_dup = client.post(
            "/api/v1/jobs",
            json={
                "scene_id": scene_id,
                "revision_id": rev_id,
                "recipe_id": "custom-r2-fast-dn",
            },
        )
        assert sub_dup.status_code == 200
        assert sub_dup.json()["data"]["job_id"] == job_id

        # Wrong worker token rejected with 401 WORKER_INVALID_TOKEN
        bad_reg = client.post(
            "/api/v1/internal/workers/register",
            json={"name": "bad", "hardware_profile": "local", "vram_gb": 8},
            headers={"X-Worker-Token": "wrong"},
        )
        assert bad_reg.status_code == 401
        assert bad_reg.json()["code"] == "WORKER_INVALID_TOKEN"

        hdr = {"X-Worker-Token": "top-secret-worker-token"}
        # Local 4060 8GB worker cannot claim 24GB job
        w4060_id = client.post(
            "/api/v1/internal/workers/register",
            json={
                "name": "local-4060",
                "hardware_profile": "rtx4060-8gb",
                "vram_gb": 8,
                "has_gpu": True,
                "is_mock": False,
                "supported_engines": ["brush_3dgs", "da3_pointcloud"],
            },
            headers=hdr,
        ).json()["data"]["worker_id"]
        assert (
            client.post(
                "/api/v1/internal/workers/claim",
                json={"worker_id": w4060_id},
                headers=hdr,
            ).json()["data"]["job"]
            is None
        )

        # Cloud H200 141GB worker claims it cleanly
        wh200_id = client.post(
            "/api/v1/internal/workers/register",
            json={
                "name": "cloud-h200",
                "hardware_profile": "h200-141gb",
                "vram_gb": 141,
                "has_gpu": True,
                "is_mock": False,
                "supported_engines": ["cloud_round2_3dgs", "brush_3dgs"],
            },
            headers=hdr,
        ).json()["data"]["worker_id"]
        claimed = client.post(
            "/api/v1/internal/workers/claim",
            json={"worker_id": wh200_id, "lease_seconds": 30},
            headers=hdr,
        ).json()["data"]
        assert claimed["job"]["job_id"] == job_id

        # Simulate expired lease -> next claim reclaims & re-assigns
        with app.state.session_factory() as db:
            row = db.get(JobRunModel, job_id)
            assert row is not None
            row.lease_expires_at = utc_now() - timedelta(seconds=10)
            db.commit()

        reclaimed = client.post(
            "/api/v1/internal/workers/claim",
            json={"worker_id": wh200_id},
            headers=hdr,
        ).json()["data"]
        assert reclaimed["job"]["job_id"] == job_id
        assert reclaimed["job"]["retry_count"] == 1

        # Complete run 1, then rerun with Idempotency-Key -> creates run 2 and preserves run 1
        client.post(
            f"/api/v1/internal/workers/jobs/{job_id}/complete",
            json={"worker_id": wh200_id, "metrics": {"steps": 12000}},
            headers=hdr,
        )
        rerun1 = client.post(
            f"/api/v1/jobs/{job_id}/rerun",
            json={"params_override": {"steps": 16000}},
            headers={"Idempotency-Key": "idem-r2-001"},
        )
        assert rerun1.status_code == 202
        assert rerun1.json()["data"]["run_number"] == 2

        rerun1_dup = client.post(
            f"/api/v1/jobs/{job_id}/rerun",
            json={"params_override": {"steps": 16000}},
            headers={"Idempotency-Key": "idem-r2-001"},
        )
        assert rerun1_dup.status_code == 200
        assert rerun1_dup.json()["data"]["job_id"] == rerun1.json()["data"]["job_id"]

        # Cancel queued run 2
        cancelled = client.post(f"/api/v1/jobs/{rerun1.json()['data']['job_id']}/cancel")
        assert cancelled.status_code == 200
        assert cancelled.json()["data"]["status"] == "cancelled"


def test_prebuilt_cloud_import_and_benchmark_lab_compare_export(tmp_path: Path) -> None:
    app = create_app(Settings(data_dir=tmp_path))
    with TestClient(app) as client, TestClient(app) as guest:
        client.post("/api/v1/auth/demo-login")
        scene_id = client.post(
            "/api/v1/scenes",
            json={"title": "H200 Round 2 对比导入场景", "source_kind": "public_dataset"},
        ).json()["data"]["scene_id"]

        ply_bytes = b"ply\nformat ascii 1.0\nelement vertex 0\nend_header\n"
        eval_base = json.dumps(
            {
                "psnr_mean": 23.05,
                "ssim_mean": 0.818,
                "edge_mae_mean": 0.294,
                "holdout_count": 8,
                "per_view_metrics": [{"view": "000_holdout", "psnr": 22.9}],
            }
        )
        eval_r2 = json.dumps(
            {
                "psnr_mean": 29.34,
                "ssim_mean": 0.921,
                "edge_mae_mean": 0.062,
                "holdout_count": 8,
                "per_view_metrics": [{"view": "000_holdout", "psnr": 29.5}],
            }
        )

        imp_base = client.post(
            f"/api/v1/scenes/{scene_id}/imports/prebuilt",
            data={
                "method_name": "Baseline-3DGS",
                "recipe_version": "r1-baseline",
                "carrier_type": "snake_low",
                "eval_json": eval_base,
            },
            files=[("files", ("baseline.ply", ply_bytes, "application/octet-stream"))],
        )
        assert imp_base.status_code == 201
        base_data = imp_base.json()["data"]
        assert base_data["evaluation_created"] is True
        base_job_id = base_data["job"]["job_id"]
        art_url = base_data["job"]["artifacts"][0]["download_url"]

        # Download artifact works for team and is blocked (404) for unauthenticated guest
        dl = client.get(art_url)
        assert dl.status_code == 200
        assert hashlib.sha256(dl.content).hexdigest() == base_data["job"]["artifacts"][0]["sha256"]
        assert guest.get(art_url).status_code == 404

        imp_r2 = client.post(
            f"/api/v1/scenes/{scene_id}/imports/prebuilt",
            data={
                "method_name": "EdgeAware-Ours",
                "recipe_version": "r2-ours",
                "carrier_type": "snake_dual",
                "eval_json": eval_r2,
            },
            files=[("files", ("ours.sog", b"MOCKSOG", "application/octet-stream"))],
        )
        assert imp_r2.status_code == 201
        r2_job_id = imp_r2.json()["data"]["job"]["job_id"]

        # Benchmark Lab reports & ablation comparison
        reports = client.get(f"/api/v1/benchmarks/reports?scene_id={scene_id}")
        assert reports.status_code == 200
        assert len(reports.json()["data"]["items"]) == 2

        comp = client.post(
            "/api/v1/benchmarks/compare",
            json={"job_ids": [base_job_id, r2_job_id], "baseline_job_id": base_job_id},
        )
        assert comp.status_code == 200
        rows = {r["job_id"]: r for r in comp.json()["data"]["rows"]}
        assert rows[r2_job_id]["delta_psnr"] == 6.29
        assert rows[r2_job_id]["delta_edge_mae"] == -0.232
        assert len(comp.json()["data"]["per_view_comparison"]) == 1

        csv_resp = client.post(
            "/api/v1/benchmarks/export?format=csv",
            json={"job_ids": [base_job_id, r2_job_id], "baseline_job_id": base_job_id},
        )
        assert csv_resp.status_code == 200
        assert "EdgeAware-Ours" in csv_resp.text

        md_resp = client.post(
            "/api/v1/benchmarks/export?format=markdown",
            json={"job_ids": [base_job_id, r2_job_id], "baseline_job_id": base_job_id},
        )
        assert md_resp.status_code == 200
        assert "EdgeAware-Ours" in md_resp.json()["markdown"]


def test_openapi_export_contains_v1_contracts() -> None:
    schema = build_openapi_schema()
    paths = schema.get("paths", {})
    assert "/api/v1/jobs" in paths
    assert "/api/v1/benchmarks/compare" in paths
    assert "/api/v1/sim/nbv/plan" in paths
