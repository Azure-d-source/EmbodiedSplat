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
        supported_engines=("cloud_round2_3dgs", "brush_3dgs"),
    )
    assert registry.can_worker_execute(r2_recipe, cloud_h200).eligible is True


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
