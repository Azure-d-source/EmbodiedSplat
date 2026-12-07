"""Unit tests for ModelRegistry capability routing and MockPipelineAdapter."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from src.engines import (
    EngineExecutionInput,
    EngineNotFoundError,
    HardwareProfile,
    JobKind,
    create_default_registry,
)
from src.worker_agent import WorkerAgent, WorkerAgentSettings


def test_default_registry_seeds_and_capability_routing() -> None:
    registry = create_default_registry()
    recipes = registry.list_recipes()
    recipe_ids = {r.recipe_id for r in recipes}
    expected_ids = {
        "mock-point-cloud-v1",
        "mock-splat-v1",
        "brush-3dgs-local-v1",
        "se-dgs-gsplat-v1",
        "edge-aware-3dgs-r2",
    }
    assert expected_ids <= recipe_ids

    rtx4060 = HardwareProfile(
        profile_name="local-rtx4060",
        vram_gb=8,
        has_gpu=True,
        is_mock=False,
        supported_engines=("da3_pointcloud", "brush_3dgs"),
    )
    brush_recipe = registry.get_recipe("brush-3dgs-local-v1")
    r2_recipe = registry.get_recipe("edge-aware-3dgs-r2")
    assert registry.can_worker_execute(brush_recipe, rtx4060).eligible is True
    r2_match = registry.can_worker_execute(r2_recipe, rtx4060)
    assert r2_match.eligible is False
    assert "engine_unsupported" in r2_match.reason

    cloud_h200 = HardwareProfile(
        profile_name="cloud-h200",
        vram_gb=141,
        has_gpu=True,
        is_mock=False,
        supported_engines=("cloud_round2_3dgs", "brush_3dgs", "se_dgs_gsplat"),
    )
    assert registry.can_worker_execute(r2_recipe, cloud_h200).eligible is True

    rtx4060_full = HardwareProfile(
        profile_name="rtx-4060-local",
        vram_gb=8,
        has_gpu=True,
        is_mock=False,
        supported_engines=("se_dgs_gsplat", "brush_3dgs", "da3_purify_sim3", "da3_pointcloud"),
    )
    sedgs_recipe = registry.get_recipe("se-dgs-gsplat-v1")
    assert registry.can_worker_execute(sedgs_recipe, rtx4060_full).eligible is True
    assert registry.get_adapter("se_dgs_gsplat").capability_spec().is_mock is False


def test_mock_worker_fallback_policy() -> None:
    registry = create_default_registry()
    mock_hw = HardwareProfile(
        profile_name="mock-cpu",
        vram_gb=0,
        has_gpu=False,
        is_mock=True,
        supported_engines=("mock_pipeline",),
    )
    r2_recipe = registry.get_recipe("edge-aware-3dgs-r2")
    assert not registry.can_worker_execute(r2_recipe, mock_hw, allow_mock_fallback=False).eligible
    assert registry.can_worker_execute(r2_recipe, mock_hw, allow_mock_fallback=True).eligible

    with pytest.raises(EngineNotFoundError):
        registry.get_adapter("non_existent_engine")


def test_mock_engine_deterministic_outputs(tmp_path: Path) -> None:
    registry = create_default_registry()
    agent = WorkerAgent(WorkerAgentSettings(), registry)
    profile = agent.build_hardware_profile()
    assert profile.is_mock is True

    progress_events: list[tuple[int, str]] = []
    adapter = registry.get_adapter("mock_pipeline")

    pc_result = adapter.execute(
        EngineExecutionInput(
            job_id="job_pc_01",
            job_kind=JobKind.POINT_CLOUD,
            recipe_version="1.0.0",
            output_dir=tmp_path / "pc",
        ),
        on_progress=lambda pct, msg: progress_events.append((pct, msg)),
    )
    glb = tmp_path / "pc" / "scene.glb"
    assert glb.read_bytes()[:4] == b"glTF"
    assert any(a.filename == "manifest.json" for a in pc_result.artifacts)
    assert progress_events[-1][0] == 100

    eval_result = agent.execute_locally(
        "mock_pipeline",
        EngineExecutionInput(
            job_id="job_eval_01",
            job_kind=JobKind.EVALUATE,
            recipe_version="1.0.0",
            output_dir=tmp_path / "eval",
        ),
    )
    eval_data = json.loads((tmp_path / "eval" / "evaluation.json").read_text(encoding="utf-8"))
    assert eval_data["psnr_mean"] == eval_result.metrics["psnr_mean"]


def test_five_specimen_presets_produce_distinct_renderable_artifacts(tmp_path: Path) -> None:
    registry = create_default_registry()
    adapter = registry.get_adapter("mock_pipeline")
    glb_hashes: dict[str, str] = {}

    for preset in ("calibration", "cad", "r7", "dl3dv", "self"):
        res = adapter.execute(
            EngineExecutionInput(
                job_id=f"job_{preset}",
                job_kind=JobKind.DA3_PURIFY,
                recipe_version="1.0.0",
                output_dir=tmp_path / preset,
                params={"exhibit_preset": preset},
            )
        )
        assert res.metrics["exhibit_preset"] == preset
        glb_art = next(a for a in res.artifacts if a.filename == "scene.glb")
        assert glb_art.size_bytes > 10_000
        assert glb_art.path.read_bytes()[:4] == b"glTF"
        splat_art = next(
            a
            for a in res.artifacts
            if a.filename in ("scene.sog", "scene.ply") and a.size_bytes > 10_000
        )
        assert splat_art.size_bytes > 10_000
        glb_hashes[preset] = glb_art.sha256

    # All 5 specimens must map 1-to-1 to distinct 3D point clouds (zero R7 mis-mapping)
    assert len(set(glb_hashes.values())) == 5


def test_se_dgs_v15_recipe_defaults() -> None:
    registry = create_default_registry()
    recipe = registry.get_recipe("se-dgs-gsplat-v1")
    assert recipe.version == "1.5.0"
    assert recipe.min_vram_gb == 6
    assert recipe.default_params["lambda_surface"] == 0.01
    assert recipe.default_params["vis_norm_mode"] == "auto"
    assert recipe.default_params["auto_corr_floor"] == 0.25
    assert recipe.default_params["surface_alpha_threshold"] == 0.0
