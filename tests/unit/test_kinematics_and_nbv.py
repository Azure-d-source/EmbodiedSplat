"""Unit tests for dual-carrier kinematics, NBV adapter consistency, and constraints."""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
import pytest

from src.engines import EngineExecutionInput, EngineValidationError, JobKind
from src.engines.adapters.embodied_nbv import CARRIER_CATALOG, EmbodiedNBVAdapter
from src.workers.embodied_nbv import (
    ArmKinematics,
    EmbodiedNBVPlanner,
    RoverKinematics,
    solve_6dof_arm_ik,
)


def test_rover_kinematics_postures_and_transitions_have_no_snake_remnants() -> None:
    rover = RoverKinematics()
    cands = rover.candidates()
    assert len(cands) == 32
    postures = {c.posture for c in cands}
    assert postures == {"low", "raised"}
    assert all(c.pose_id.startswith(("rover_low_", "rover_raised_")) for c in cands)
    assert all(len(c.joints) == 3 for c in cands)

    p_low = next(c for c in cands if c.azimuth_deg == 0.0 and c.posture == "low")
    p_raised = next(c for c in cands if c.azimuth_deg == 0.0 and c.posture == "raised")
    p_side = next(c for c in cands if c.azimuth_deg == 45.0 and c.posture == "low")

    assert rover.motion_cost(p_low, p_raised) < rover.motion_cost(p_low, p_side)
    assert rover.motion_cost(p_low, p_low) == 0.0

    for text in (
        rover.describe_transition(p_low, p_raised),
        rover.describe_transition(p_raised, p_low),
        rover.describe_transition(p_low, p_side),
    ):
        assert all(bad not in text for bad in ("蛇", "抬头", "贴地", "仿生"))


def test_arm_6dof_ik_produces_finite_joints_and_wrist_compensation() -> None:
    arm = ArmKinematics()
    cands = arm.candidates()
    assert len(cands) == 48
    assert {c.posture for c in cands} == {"low", "mid", "overhead"}
    assert all(len(c.joints) == 6 for c in cands)

    q_centered = solve_6dof_arm_ik(np.array([0.0, 0.36, 0.79]))
    assert len(q_centered) == 6
    assert all(math.isfinite(val) for val in q_centered)

    q_offset = solve_6dof_arm_ik(
        np.array([0.0, 0.36, 0.79]),
        target=np.array([0.15, 0.22, 0.0]),
    )
    assert q_offset[4] != 0.0
    assert q_offset[5] != 0.0


def test_nbv_adapter_catalog_postures_match_kinematics_candidates() -> None:
    adapter = EmbodiedNBVAdapter()
    carriers = {item["carrier_id"]: item for item in adapter.list_carriers()}
    assert set(carriers) == {"arm", "rover"}

    for cid, meta in carriers.items():
        assert meta["pure_vision_only"] is True
        assert meta["supports_grasping"] is False
        declared_postures = {p["name"] for p in meta["postures"]}
        plan = adapter.plan_trajectory(carrier=cid, total_budget=6, plan_stride=6)
        emitted_postures = {p["posture"] for p in plan["selected_poses"]}
        assert emitted_postures <= declared_postures
        assert CARRIER_CATALOG[cid].carrier_id == cid


def test_nbv_planner_and_adapter_reject_invalid_inputs(tmp_path: Path) -> None:
    adapter = EmbodiedNBVAdapter()

    with pytest.raises(EngineValidationError):
        adapter.plan_trajectory(carrier="unknown_carrier", total_budget=4)

    with pytest.raises(EngineValidationError):
        adapter.plan_trajectory(carrier="rover", total_budget=0)

    with pytest.raises(EngineValidationError):
        adapter.plan_trajectory(carrier="rover", seed_pose_ids=["missing_pose"], total_budget=4)

    with pytest.raises(EngineValidationError):
        adapter.validate_inputs(
            EngineExecutionInput(
                job_id="bad-kind",
                job_kind=JobKind.SPLAT,
                recipe_version="1.0.0",
                output_dir=tmp_path,
            )
        )

    planner = EmbodiedNBVPlanner(RoverKinematics(), plan_stride=6)
    with pytest.raises(ValueError):
        planner.plan_sequence(planner.all_candidates[:5], total_budget=3)
