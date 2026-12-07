"""Controlled depth replay for selecting views that discriminate geometry hypotheses.

Run from the repository root: python -m scripts.geometry_verification_probe
"""

from __future__ import annotations

import json
from dataclasses import dataclass

import numpy as np

from src.workers.embodied_nbv import (
    FOCAL,
    HEIGHT,
    WIDTH,
    CandidatePose,
    RoverKinematics,
    camera_pose,
)

Box = tuple[tuple[float, float, float], tuple[float, float, float]]
BODY: Box = ((-0.10, 0.07, -0.15), (0.10, 0.28, 0.14))
SHIELD: Box = ((-0.24, 0.02, 0.13), (0.24, 0.42, 0.16))
SHELF: Box = ((-0.29, -0.03, -0.27), (0.29, 0.02, 0.20))
COMMON = (BODY, SHIELD, SHELF)
STRIDE = 4
DEPTH_NOISE_M = 0.01
VOXEL_M = 0.012


@dataclass(frozen=True)
class Projection:
    depth: np.ndarray
    voxels: set[tuple[int, int, int]]


def project(pose: CandidatePose, boxes: tuple[Box, ...]) -> Projection:
    eye, rotation = camera_pose(pose.azimuth_deg, pose.height_m, pose.radius_m)
    u, v = np.meshgrid(np.arange(0, WIDTH, STRIDE), np.arange(0, HEIGHT, STRIDE))
    bearings = np.stack((
        (u + STRIDE / 2 - WIDTH / 2) / FOCAL,
        (v + STRIDE / 2 - HEIGHT / 2) / FOCAL,
        np.ones_like(u),
    ), axis=-1)
    rays = bearings.reshape(-1, 3) @ rotation
    divisor = np.where(np.abs(rays) < 1e-12, 1e-12, rays)
    depth = np.full(len(rays), np.inf)
    for lower, upper in boxes:
        a = (np.asarray(lower) - eye) / divisor
        b = (np.asarray(upper) - eye) / divisor
        entry = np.minimum(a, b).max(axis=1)
        exit_ = np.maximum(a, b).min(axis=1)
        hit = (entry > 0) & (entry <= exit_)
        depth[hit] = np.minimum(depth[hit], entry[hit])
    valid = np.isfinite(depth)
    points = eye + depth[valid, None] * rays[valid]
    cells = np.unique(np.floor(points / VOXEL_M).astype(int), axis=0)
    return Projection(depth, {tuple(cell) for cell in cells.tolist()})


def run_case(side: int) -> dict:
    rover = RoverKinematics()
    poses = rover.candidates()
    seeds = [
        pose for pose in poses
        if pose.posture == "low" and pose.azimuth_deg in {337.5, 0.0, 22.5}
    ]
    current = next(pose for pose in seeds if pose.azimuth_deg == 0.0)
    # Competing hypotheses for the same connector: flush vs protruding.
    x0, x1 = sorted((side * 0.10, side * 0.18))
    hypotheses = (COMMON, (*COMMON, ((x0, 0.15, -0.06), (x1, 0.20, 0.00))))
    for seed in seeds:
        flush, protruding = (project(seed, boxes) for boxes in hypotheses)
        if not np.array_equal(flush.depth, protruding.depth):
            raise ValueError("Seed frames distinguish the hypotheses before planning")
    known = set().union(*(project(seed, COMMON).voxels for seed in seeds))

    candidates = []
    predicted_depths = {}
    for pose in poses:
        cost = rover.motion_cost(current, pose)
        if pose in seeds or cost > 3.3:
            continue
        flush, protruding = (project(pose, boxes) for boxes in hypotheses)
        both_returns = np.isfinite(flush.depth) & np.isfinite(protruding.depth)
        depth_gap = np.zeros_like(flush.depth)
        depth_gap[both_returns] = np.abs(flush.depth[both_returns] - protruding.depth[both_returns])
        informative = depth_gap >= 3 * DEPTH_NOISE_M
        # Give the coverage baseline the same partial map, independent of the target side.
        coverage = len(flush.voxels - known)
        # Cap any one ray's contribution and apply the same travel penalty to both strategies.
        penalty = 1 + cost
        evidence = np.clip(depth_gap[informative] / DEPTH_NOISE_M, 0, 10).sum()
        candidates.append({
            "pose": pose.pose_id,
            "azimuth_deg": pose.azimuth_deg,
            "height_m": pose.height_m,
            "motion_cost": round(cost, 4),
            "new_voxels": coverage,
            "informative_pixels": int(informative.sum()),
            "coverage_score": float(coverage / penalty),
            "verification_score": float(evidence / penalty),
        })
        predicted_depths[pose.pose_id] = (
            flush.depth[informative],
            protruding.depth[informative],
        )

    picks = {}
    for score in ("coverage_score", "verification_score"):
        pick = max(candidates, key=lambda row: row[score])
        ranges = predicted_depths[pick["pose"]]
        # Use even/odd rays as two disjoint sets to check that both support the same conclusion.
        # Replay uses a controlled observation model with injected, independent depth noise.
        outcomes = []
        rng = np.random.default_rng(21)
        for truth in ranges:
            observed = truth + rng.normal(0.0, DEPTH_NOISE_M, size=len(truth))
            votes = []
            for offset in range(2):
                sample = slice(offset, None, 2)
                errors = [
                    np.abs(predicted[sample] - observed[sample]).sum() for predicted in ranges
                ]
                votes.append(int(np.argmin(errors)) if errors[0] != errors[1] else None)
            outcomes.append(votes[0] if votes[0] == votes[1] else None)
        picks[score] = {**pick, "decisions_for_each_truth": outcomes}

    return {
        "target": "left" if side < 0 else "right",
        "seed_poses": [pose.pose_id for pose in seeds],
        "eligible_poses": len(candidates),
        "picks": picks,
    }


if __name__ == "__main__":
    result = {"hypotheses": ["flush", "protruding"], "cases": [run_case(-1), run_case(1)]}
    print(json.dumps(result, indent=2))
