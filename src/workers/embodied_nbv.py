"""Dual-carrier Embodied-NBV simulation engine for the rover & 6-DoF Eye-in-Hand arm."""

from __future__ import annotations

import importlib.util
import json
import math
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Protocol

import numpy as np


def _load_capture_module():
    path = Path(__file__).resolve().parents[1] / "web" / "scan-demo" / "capture.py"
    spec = importlib.util.spec_from_file_location("_scan_demo_capture", path)
    if spec is None or spec.loader is None:
        raise ImportError(f"Cannot load {path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_cap = _load_capture_module()
FOCAL = _cap.FOCAL
FOV = _cap.FOV
HEIGHT = _cap.HEIGHT
PARTS = _cap.PARTS
TARGET = _cap.TARGET
WIDTH = _cap.WIDTH
surface_color = _cap.surface_color

PART_NAMES = tuple(part[3] for part in PARTS)
BADGE_PART_INDICES = frozenset(i for i, p in enumerate(PARTS) if p[3] in {"badge"})
TOP_PART_INDICES = frozenset(i for i, p in enumerate(PARTS) if p[3] in {"cap", "lens", "rib"} and p[1][1] > 0.25)


@dataclass(frozen=True)
class CandidatePose:
    pose_id: str
    carrier: str
    azimuth_deg: float
    height_m: float
    radius_m: float
    posture: str
    joints: tuple[float, ...]


class CarrierKinematics(Protocol):
    name: str

    def candidates(self) -> list[CandidatePose]: ...

    def motion_cost(self, prev: CandidatePose, nxt: CandidatePose) -> float: ...

    def describe_transition(self, prev: CandidatePose, nxt: CandidatePose) -> str: ...


def shortest_angle_deg(a: float, b: float) -> float:
    return ((b - a + 180.0) % 360.0) - 180.0


def camera_pose(
    azimuth_deg: float,
    height_m: float,
    radius_m: float = 0.79,
    target: np.ndarray = TARGET,
) -> tuple[np.ndarray, np.ndarray]:
    """Compute eye position and world-to-camera rotation rows [right, down, forward]."""
    radians = math.radians(azimuth_deg)
    eye = np.array([radius_m * math.sin(radians), float(height_m), radius_m * math.cos(radians)], dtype=np.float64)
    forward = target - eye
    forward /= np.linalg.norm(forward)
    up_hint = np.array([0.0, 1.0, 0.0], dtype=np.float64)
    if abs(float(forward @ up_hint)) > 0.999:
        up_hint = np.array([0.0, 0.0, -1.0], dtype=np.float64)
    right = np.cross(forward, up_hint)
    right /= np.linalg.norm(right)
    down = np.cross(forward, right)
    return eye, np.stack([right, down, forward])


def render_exhibit_view(
    azimuth_deg: float,
    height_m: float,
    radius_m: float = 0.79,
    *,
    stride: int = 1,
    target: np.ndarray = TARGET,
) -> dict:
    """Analytically raytrace the R7 exhibit at an arbitrary viewpoint (RGB, depth, normals, part_ids)."""
    eye, rotation = camera_pose(azimuth_deg, height_m, radius_m, target=target)
    h_out = HEIGHT // stride
    w_out = WIDTH // stride
    u = np.arange(0, WIDTH, stride)[:w_out] + 0.5 * stride
    v = np.arange(0, HEIGHT, stride)[:h_out] + 0.5 * stride
    uu, vv = np.meshgrid(u, v)
    bearings = np.stack(
        [(uu - WIDTH / 2.0) / FOCAL, (vv - HEIGHT / 2.0) / FOCAL, np.ones_like(uu)],
        axis=-1,
    ).reshape(-1, 3)
    rays = bearings @ rotation
    ray_norms = np.linalg.norm(rays, axis=1, keepdims=True)
    rays_unit = rays / np.maximum(ray_norms, 1e-12)

    depth = np.full(len(rays), np.inf, dtype=np.float64)
    rgba = np.zeros((len(rays), 4), dtype=np.uint8)
    normals = np.zeros((len(rays), 3), dtype=np.float64)
    part_ids = np.full(len(rays), -1, dtype=np.int32)

    for pid, (shape, center, radius, material) in enumerate(PARTS):
        center_arr = np.asarray(center, dtype=np.float64)
        radius_arr = np.asarray(radius, dtype=np.float64)
        if shape == "box":
            direction = np.where(np.abs(rays) < 1e-10, 1e-10, rays)
            lo = (center_arr - radius_arr - eye) / direction
            hi = (center_arr + radius_arr - eye) / direction
            near = np.minimum(lo, hi)
            axis = near.argmax(axis=1)
            distance = near.max(axis=1)
            hit = (distance > 0) & (distance < depth) & (distance <= np.maximum(lo, hi).min(axis=1))
            normal = -np.eye(3)[axis[hit]] * np.sign(rays[hit, axis[hit]])[:, None]
        else:
            origin = (eye - center_arr) / radius_arr
            ray_scaled = rays / radius_arr
            a = (ray_scaled * ray_scaled).sum(axis=1)
            b = ray_scaled @ origin
            delta = b * b - a * (origin @ origin - 1.0)
            distance = (-b - np.sqrt(np.maximum(0.0, delta))) / a
            hit = (distance > 0) & (distance < depth) & (delta >= 0.0)
            normal = (eye + rays[hit] * distance[hit, None] - center_arr) / (radius_arr ** 2)
            normal /= np.linalg.norm(normal, axis=1, keepdims=True)

        depth[hit] = distance[hit]
        pts_hit = eye + rays[hit] * distance[hit, None]
        rgba[hit, :3] = surface_color(material, pts_hit, normal)
        rgba[hit, 3] = 255
        normals[hit] = normal
        part_ids[hit] = pid

    depth[~np.isfinite(depth)] = 0.0
    return {
        "azimuth_deg": float(azimuth_deg),
        "height_m": float(height_m),
        "radius_m": float(radius_m),
        "eye": eye,
        "rotation": rotation,
        "rgba": rgba.reshape(h_out, w_out, 4),
        "depth": depth.reshape(h_out, w_out),
        "normals": normals.reshape(h_out, w_out, 3),
        "part_ids": part_ids.reshape(h_out, w_out),
        "rays_unit": rays_unit.reshape(h_out, w_out, 3),
        "stride": stride,
    }


class RoverKinematics:
    """Two-wheel balancing rover: planar orbit driving (0.18m) with telescoping mast lift (0.36m)."""

    name = "rover"

    def __init__(
        self,
        azimuths: tuple[float, ...] | None = None,
        low_h: float = 0.18,
        raised_h: float = 0.36,
        radius_m: float = 0.79,
        *,
        lift_h: float | None = None,
    ):
        self.azimuths = azimuths or tuple(i * 22.5 for i in range(16))
        self.low_h = float(low_h)
        self.raised_h = float(lift_h if lift_h is not None else raised_h)
        self.radius_m = float(radius_m)

    def candidates(self) -> list[CandidatePose]:
        out = []
        for az in self.azimuths:
            for posture, h in (("low", self.low_h), ("raised", self.raised_h)):
                _, rot = camera_pose(az, h, self.radius_m)
                pitch = math.asin(max(-1.0, min(1.0, float(-rot[2, 1]))))
                out.append(CandidatePose(
                    pose_id=f"rover_{posture}_{az:05.1f}",
                    carrier=self.name,
                    azimuth_deg=float(az),
                    height_m=float(h),
                    radius_m=self.radius_m,
                    posture=posture,
                    joints=(round(math.radians(az), 5), round(h, 4), round(pitch, 5)),
                ))
        return out

    def motion_cost(self, prev: CandidatePose, nxt: CandidatePose) -> float:
        d_az_deg = abs(shortest_angle_deg(prev.azimuth_deg, nxt.azimuth_deg))
        d_az_rad = math.radians(d_az_deg)
        d_h = abs(nxt.height_m - prev.height_m) / max(self.raised_h - self.low_h, 0.05)
        if d_az_deg < 1e-4:
            # In-place mast elevation/retraction is much cheaper than driving around the exhibit.
            return 0.25 * d_h
        # Differential-drive chassis turn/stop penalty + arc traversal + mast adjustment.
        turn_penalty = 0.12 if d_az_deg > 1e-4 else 0.0
        return 1.0 * d_az_rad + turn_penalty + 0.18 * d_h

    def describe_transition(self, prev: CandidatePose, nxt: CandidatePose) -> str:
        d_az = shortest_angle_deg(prev.azimuth_deg, nxt.azimuth_deg)
        if abs(d_az) < 1e-4:
            return "桅杆原地抬升俯拍" if nxt.height_m > prev.height_m else "桅杆原地降回低姿"
        direction = "右转" if d_az > 0 else "左转"
        mast = "并抬升桅杆" if nxt.height_m > prev.height_m else ("并降回低姿" if nxt.height_m < prev.height_m else "")
        return f"底盘{direction}{abs(d_az):.1f}°驻停{mast}"


def solve_6dof_arm_ik(eye: np.ndarray, target: np.ndarray = TARGET) -> tuple[float, ...]:
    """Analytical 6-DoF joint vector [q1_yaw, q2_shoulder, q3_elbow, q4_wrist_pitch, q5_wrist_yaw, q6_roll]."""
    # Pedestal base centered under workspace at y = 0.10m; spherical wrist aligns camera to target.
    q1 = math.atan2(float(eye[0]), float(eye[2]))
    r = math.hypot(float(eye[0]), float(eye[2]))
    y_rel = float(eye[1]) - 0.10
    l1, l2 = 0.58, 0.56
    dist = min(l1 + l2 - 0.02, max(0.15, math.hypot(r, y_rel)))
    cos_q3 = max(-1.0, min(1.0, (dist * dist - l1 * l1 - l2 * l2) / (2.0 * l1 * l2)))
    q3 = -math.acos(cos_q3)  # Elbow-up configuration
    alpha = math.atan2(y_rel, max(r, 1e-6))
    beta = math.atan2(l2 * math.sin(-q3), l1 + l2 * math.cos(q3))
    q2 = alpha + beta
    look = target - eye
    horiz = max(math.hypot(float(look[0]), float(look[2])), 1e-6)
    pitch = math.atan2(float(look[1]), horiz)
    q4 = pitch - (q2 + q3)
    # Lateral wrist yaw & horizon-leveling flange roll when target is offset from the radial plane.
    lateral_x = float(look[0]) * math.cos(q1) - float(look[2]) * math.sin(q1)
    radial_z = -(float(look[0]) * math.sin(q1) + float(look[2]) * math.cos(q1))
    q5 = math.atan2(lateral_x, max(abs(radial_z), 1e-6))
    q6 = -0.5 * q5
    return tuple(round(v, 5) for v in (q1, q2, q3, q4, q5, q6))


class ArmKinematics:
    """6-DoF Eye-in-Hand robot arm carrier supporting low, mid, and overhead viewpoints."""

    name = "arm_6dof"

    def __init__(self, azimuths: tuple[float, ...] | None = None):
        self.azimuths = azimuths or tuple(i * 22.5 for i in range(16))
        self.levels = (
            ("low", 0.18, 0.79),
            ("mid", 0.36, 0.79),
            ("overhead", 0.56, 0.62),
        )

    def candidates(self) -> list[CandidatePose]:
        out = []
        for az in self.azimuths:
            for posture, h, rad in self.levels:
                eye, _ = camera_pose(az, h, rad)
                joints = solve_6dof_arm_ik(eye)
                out.append(CandidatePose(
                    pose_id=f"arm_{posture}_{az:05.1f}",
                    carrier=self.name,
                    azimuth_deg=float(az),
                    height_m=float(h),
                    radius_m=float(rad),
                    posture=posture,
                    joints=joints,
                ))
        return out

    def motion_cost(self, prev: CandidatePose, nxt: CandidatePose) -> float:
        weights = (0.60, 0.50, 0.40, 0.25, 0.20, 0.10)
        q_prev = prev.joints
        q_next = nxt.joints
        dq0 = abs(((q_next[0] - q_prev[0] + math.pi) % (2.0 * math.pi)) - math.pi)
        cost = weights[0] * dq0
        for k in range(1, 6):
            cost += weights[k] * abs(q_next[k] - q_prev[k])
        return float(cost)

    def describe_transition(self, prev: CandidatePose, nxt: CandidatePose) -> str:
        d_az = shortest_angle_deg(prev.azimuth_deg, nxt.azimuth_deg)
        return f"机械臂末端旋转{d_az:+.1f}°至{nxt.posture}({nxt.height_m:.2f}m)"


def _extract_view_voxels(render_out: dict, voxel_m: float = 0.008) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Extract unique hit voxel coordinates, surface quality scores, and semantic tags from a render."""
    depth = render_out["depth"]
    normals = render_out["normals"]
    rays_unit = render_out["rays_unit"]
    part_ids = render_out["part_ids"]
    eye = render_out["eye"]
    rotation = render_out["rotation"]
    stride = render_out["stride"]

    valid = depth > 0.0
    if not valid.any():
        return np.empty((0, 3), dtype=np.int32), np.empty((0,), dtype=np.float64), np.empty((0,), dtype=np.int32)

    vs, us = np.nonzero(valid)
    u_px = us.astype(np.float64) * stride + 0.5 * stride
    v_px = vs.astype(np.float64) * stride + 0.5 * stride
    z = depth[vs, us]
    xyz_cam = np.column_stack(((u_px - WIDTH / 2.0) * z / FOCAL, (v_px - HEIGHT / 2.0) * z / FOCAL, z))
    world = eye[None, :] + xyz_cam @ rotation

    # Incidence-angle quality: grazing rays have higher uncertainty.
    cos_inc = np.clip(-np.sum(rays_unit[vs, us] * normals[vs, us], axis=1), 0.05, 1.0)

    vox = np.floor(world / voxel_m).astype(np.int32)
    order = np.argsort(-cos_inc, kind="mergesort")
    vox_s = vox[order]
    cos_s = cos_inc[order]
    pids_s = part_ids[vs, us][order]
    _, first = np.unique(vox_s, axis=0, return_index=True)
    first.sort()
    return vox_s[first], cos_s[first], pids_s[first]


class EmbodiedNBVPlanner:
    """Carrier-agnostic Next-Best-View planner with SfM overlap safety window."""

    def __init__(
        self,
        carrier: CarrierKinematics,
        *,
        voxel_m: float = 0.008,
        plan_stride: int = 3,
        alpha_unseen: float = 1.0,
        beta_uncertain: float = 0.45,
        gamma_overlap: float = 0.35,
        lambda_cost: float = 0.12,
    ):
        self.carrier = carrier
        self.voxel_m = voxel_m
        self.plan_stride = plan_stride
        self.alpha_unseen = alpha_unseen
        self.beta_uncertain = beta_uncertain
        self.gamma_overlap = gamma_overlap
        self.lambda_cost = lambda_cost

        self.all_candidates = carrier.candidates()
        self._cand_footprints: dict[str, tuple[dict[tuple[int, int, int], float], set[tuple[int, int, int]]]] = {}
        self.gt_all: set[tuple[int, int, int]] = set()
        self.gt_badge: set[tuple[int, int, int]] = set()
        self.gt_top: set[tuple[int, int, int]] = set()
        self._precompute_footprints()

    def _precompute_footprints(self) -> None:
        # Build ground-truth exhibit surface reference across dense spherical heights for recall evaluation.
        for az in range(0, 360, 15):
            for h, r in ((0.16, 0.79), (0.36, 0.79), (0.56, 0.62)):
                ren = render_exhibit_view(float(az), h, r, stride=self.plan_stride)
                vox, _, pids = _extract_view_voxels(ren, self.voxel_m)
                for row, pid in zip(vox, pids):
                    key = (int(row[0]), int(row[1]), int(row[2]))
                    self.gt_all.add(key)
                    if int(pid) in BADGE_PART_INDICES:
                        self.gt_badge.add(key)
                    if int(pid) in TOP_PART_INDICES:
                        self.gt_top.add(key)

        for cand in self.all_candidates:
            ren = render_exhibit_view(cand.azimuth_deg, cand.height_m, cand.radius_m, stride=self.plan_stride)
            vox, qual, _ = _extract_view_voxels(ren, self.voxel_m)
            qmap = {(int(r[0]), int(r[1]), int(r[2])): float(q) for r, q in zip(vox, qual)}
            self._cand_footprints[cand.pose_id] = (qmap, set(qmap.keys()))

    @staticmethod
    def _sfm_overlap_reward(overlap: float) -> float:
        if 0.25 <= overlap <= 0.70:
            return 1.0
        if overlap < 0.25:
            return -4.0 * (0.25 - overlap)
        return max(0.0, 1.0 - (overlap - 0.70) * 1.5)

    def plan_sequence(
        self,
        seed_poses: list[CandidatePose],
        total_budget: int = 12,
    ) -> dict:
        """Greedily select Next-Best-View trajectory starting from seed_poses."""
        if len(seed_poses) > total_budget:
            raise ValueError("seed_poses cannot exceed total_budget")

        obs_quality: dict[tuple[int, int, int], float] = {}
        selected: list[CandidatePose] = []
        visited_ids: set[str] = set()
        cum_cost = 0.0
        steps_log = []

        def record_capture(pose: CandidatePose, step_idx: int, action: str, step_cost: float, overlap: float, scores_snapshot: list[dict] | None) -> None:
            qmap, _ = self._cand_footprints[pose.pose_id]
            for k, q in qmap.items():
                if q > obs_quality.get(k, 0.0):
                    obs_quality[k] = q
            obs_keys = obs_quality.keys()
            surf_rec = len(obs_keys & self.gt_all) / max(len(self.gt_all), 1)
            badge_rec = len(obs_keys & self.gt_badge) / max(len(self.gt_badge), 1)
            top_rec = len(obs_keys & self.gt_top) / max(len(self.gt_top), 1)
            steps_log.append({
                "step": step_idx,
                "chosen_pose": asdict(pose),
                "action": action,
                "step_motion_cost": round(step_cost, 4),
                "cumulative_motion_cost": round(cum_cost, 4),
                "sfm_overlap_ratio": round(overlap, 4),
                "surface_recall": round(surf_rec, 4),
                "badge_recall": round(badge_rec, 4),
                "top_recall": round(top_rec, 4),
                "observed_voxels": len(obs_quality),
                "candidate_heatmap": scores_snapshot,
            })

        for idx, seed_pose in enumerate(seed_poses, start=1):
            cost = 0.0 if not selected else self.carrier.motion_cost(selected[-1], seed_pose)
            cum_cost += cost
            _, keys = self._cand_footprints[seed_pose.pose_id]
            overlap = len(keys & obs_quality.keys()) / max(len(keys), 1) if obs_quality else 1.0
            selected.append(seed_pose)
            visited_ids.add(seed_pose.pose_id)
            record_capture(seed_pose, idx, "初始锚定机位", cost, overlap, None)

        norm_denom = max(len(self.gt_all) * 0.25, 1.0)
        while len(selected) < total_budget:
            prev = selected[-1]
            obs_keys = obs_quality.keys()
            cand_scores = []
            best_score = -float("inf")
            best_cand = None
            best_meta = (0.0, 0.0)

            for cand in self.all_candidates:
                if cand.pose_id in visited_ids:
                    continue
                qmap, ckeys = self._cand_footprints[cand.pose_id]
                unseen_count = len(ckeys - obs_keys)
                unseen_gain = unseen_count / norm_denom
                uncertain_gain = sum(
                    max(0.0, qmap[k] - obs_quality[k]) for k in (ckeys & obs_keys)
                ) / norm_denom
                overlap = len(ckeys & obs_keys) / max(len(ckeys), 1)
                sfm_rew = self._sfm_overlap_reward(overlap)
                mcost = self.carrier.motion_cost(prev, cand)
                score = (
                    self.alpha_unseen * unseen_gain
                    + self.beta_uncertain * uncertain_gain
                    + self.gamma_overlap * sfm_rew
                    - self.lambda_cost * mcost
                )
                cand_scores.append({
                    "pose_id": cand.pose_id,
                    "azimuth_deg": cand.azimuth_deg,
                    "height_m": cand.height_m,
                    "posture": cand.posture,
                    "score": round(score, 4),
                    "unseen_gain": round(unseen_gain, 4),
                    "uncertain_gain": round(uncertain_gain, 4),
                    "sfm_overlap": round(overlap, 4),
                    "motion_cost": round(mcost, 4),
                })
                if score > best_score:
                    best_score = score
                    best_cand = cand
                    best_meta = (mcost, overlap)

            assert best_cand is not None
            step_cost, overlap = best_meta
            cum_cost += step_cost
            action = self.carrier.describe_transition(prev, best_cand)
            selected.append(best_cand)
            visited_ids.add(best_cand.pose_id)
            record_capture(best_cand, len(selected), action, step_cost, overlap, cand_scores)

        return {
            "schema_version": 1,
            "carrier": self.carrier.name,
            "total_budget": total_budget,
            "voxel_m": self.voxel_m,
            "gt_surface_voxels": len(self.gt_all),
            "gt_badge_voxels": len(self.gt_badge),
            "gt_top_voxels": len(self.gt_top),
            "final_surface_recall": steps_log[-1]["surface_recall"],
            "final_badge_recall": steps_log[-1]["badge_recall"],
            "final_top_recall": steps_log[-1]["top_recall"],
            "total_motion_cost": round(cum_cost, 4),
            "selected_poses": [asdict(p) for p in selected],
            "steps": steps_log,
        }


def evaluate_fixed_sequence(
    carrier: CarrierKinematics,
    poses: list[CandidatePose],
    *,
    voxel_m: float = 0.008,
    plan_stride: int = 3,
) -> dict:
    """Evaluate surface/badge/top recall and motion cost for any fixed baseline pose list."""
    planner = EmbodiedNBVPlanner(carrier, voxel_m=voxel_m, plan_stride=plan_stride)
    obs_quality: dict[tuple[int, int, int], float] = {}
    cum_cost = 0.0
    steps_log = []
    for idx, pose in enumerate(poses, start=1):
        cost = 0.0 if idx == 1 else carrier.motion_cost(poses[idx - 2], pose)
        cum_cost += cost
        ren = render_exhibit_view(pose.azimuth_deg, pose.height_m, pose.radius_m, stride=plan_stride)
        vox, qual, _ = _extract_view_voxels(ren, voxel_m)
        ckeys = set()
        for r, q in zip(vox, qual):
            k = (int(r[0]), int(r[1]), int(r[2]))
            ckeys.add(k)
            if float(q) > obs_quality.get(k, 0.0):
                obs_quality[k] = float(q)
        obs_keys = obs_quality.keys()
        steps_log.append({
            "step": idx,
            "chosen_pose": asdict(pose),
            "step_motion_cost": round(cost, 4),
            "cumulative_motion_cost": round(cum_cost, 4),
            "surface_recall": round(len(obs_keys & planner.gt_all) / max(len(planner.gt_all), 1), 4),
            "badge_recall": round(len(obs_keys & planner.gt_badge) / max(len(planner.gt_badge), 1), 4),
            "top_recall": round(len(obs_keys & planner.gt_top) / max(len(planner.gt_top), 1), 4),
        })
    return {
        "carrier": carrier.name,
        "total_budget": len(poses),
        "final_surface_recall": steps_log[-1]["surface_recall"],
        "final_badge_recall": steps_log[-1]["badge_recall"],
        "final_top_recall": steps_log[-1]["top_recall"],
        "total_motion_cost": round(cum_cost, 4),
        "selected_poses": [asdict(p) for p in poses],
        "steps": steps_log,
    }
