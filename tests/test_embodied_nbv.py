"""Unit tests for dual-carrier Embodied-NBV simulation engine."""

from __future__ import annotations

import unittest

import numpy as np

from src.workers.embodied_nbv import (
    ArmKinematics,
    CandidatePose,
    EmbodiedNBVPlanner,
    PART_NAMES,
    RoverKinematics,
    render_exhibit_view,
    solve_6dof_arm_ik,
)


class EmbodiedNBVTests(unittest.TestCase):
    def test_raytracer_height_tradeoff_low_vs_overhead(self) -> None:
        low = render_exhibit_view(45.0, 0.18, 0.79, stride=4)
        overhead = render_exhibit_view(45.0, 0.56, 0.62, stride=4)
        top_ids = {i for i, n in enumerate(PART_NAMES) if n in {"cap", "lens"}}
        low_top_px = int(np.isin(low["part_ids"], list(top_ids)).sum())
        over_top_px = int(np.isin(overhead["part_ids"], list(top_ids)).sum())
        self.assertGreater(over_top_px, low_top_px)
        self.assertTrue((low["depth"] >= 0.0).all())

    def test_rover_and_arm_kinematics_costs_and_ik(self) -> None:
        rover = RoverKinematics()
        cands = rover.candidates()
        self.assertEqual(len(cands), 32)
        p_low = next(c for c in cands if c.azimuth_deg == 0.0 and c.posture == "low")
        p_raised = next(c for c in cands if c.azimuth_deg == 0.0 and c.posture == "raised")
        p_side = next(c for c in cands if c.azimuth_deg == 45.0 and c.posture == "low")
        self.assertLess(rover.motion_cost(p_low, p_raised), rover.motion_cost(p_low, p_side))
        transition_up = rover.describe_transition(p_low, p_raised)
        transition_drive = rover.describe_transition(p_low, p_side)
        self.assertIn("桅杆", transition_up)
        self.assertIn("底盘", transition_drive)
        for forbidden in ("抬头", "贴地", "蛇"):
            self.assertNotIn(forbidden, transition_up)
            self.assertNotIn(forbidden, transition_drive)

        arm = ArmKinematics()
        arm_cands = arm.candidates()
        self.assertEqual(len(arm_cands), 48)
        self.assertEqual(len(arm_cands[0].joints), 6)
        q = solve_6dof_arm_ik(np.array([0.0, 0.36, 0.79]))
        self.assertEqual(len(q), 6)
        self.assertTrue(np.all(np.isfinite(q)))
        q_off = solve_6dof_arm_ik(np.array([0.0, 0.36, 0.79]), target=np.array([0.12, 0.2, 0.0]))
        self.assertNotEqual(q_off[4], 0.0)
        self.assertNotEqual(q_off[5], 0.0)

    def test_nbv_planner_monotonic_recall_and_sfm_overlap_guard(self) -> None:
        rover = RoverKinematics()
        planner = EmbodiedNBVPlanner(rover, plan_stride=4)
        cands = {c.pose_id: c for c in rover.candidates()}
        seeds = [cands["rover_low_000.0"], cands["rover_low_022.5"]]
        plan = planner.plan_sequence(seeds, total_budget=8)
        self.assertEqual(len(plan["steps"]), 8)
        recalls = [s["surface_recall"] for s in plan["steps"]]
        for a, b in zip(recalls, recalls[1:]):
            self.assertGreaterEqual(b, a)
        # First active choice (step 3) must respect SfM overlap rather than jumping straight to 180 deg.
        step3 = plan["steps"][2]
        self.assertGreaterEqual(step3["sfm_overlap_ratio"], 0.25)
        self.assertIsInstance(step3["candidate_heatmap"], list)


if __name__ == "__main__":
    unittest.main()
