"""Purify DA3 raw multi-view geometry and inject Sim3-aligned seeds into COLMAP sparse/0."""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import struct
import sys
from dataclasses import dataclass
from pathlib import Path
from time import perf_counter

import numpy as np
from scipy.ndimage import binary_dilation

INVALID_POINT3D_ID = (1 << 64) - 1

CAMERA_MODEL_NUM_PARAMS = {
    0: 3,   # SIMPLE_PINHOLE
    1: 4,   # PINHOLE
    2: 4,   # SIMPLE_RADIAL
    3: 5,   # RADIAL
    4: 8,   # OPENCV
    5: 8,   # OPENCV_FISHEYE
    6: 12,  # FULL_OPENCV
    7: 5,   # FOV
    8: 4,   # SIMPLE_RADIAL_FISHEYE
    9: 5,   # RADIAL_FISHEYE
    10: 12, # THIN_PRISM_FISHEYE
}


@dataclass(frozen=True)
class ColmapCamera:
    camera_id: int
    model_id: int
    width: int
    height: int
    params: tuple[float, ...]


@dataclass(frozen=True)
class ColmapImage:
    image_id: int
    qvec: np.ndarray
    tvec: np.ndarray
    camera_id: int
    name: str
    xys: np.ndarray
    point3d_ids: np.ndarray


@dataclass(frozen=True)
class ColmapPoint3D:
    point3d_id: int
    xyz: np.ndarray
    rgb: np.ndarray
    error: float
    track: list[tuple[int, int]]


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def qvec_to_rotmat(qvec: np.ndarray) -> np.ndarray:
    """Convert COLMAP Hamilton quaternion (w, x, y, z) to a 3x3 rotation matrix."""
    w, x, y, z = [float(v) for v in qvec]
    return np.array([
        [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - w * z), 2.0 * (x * z + w * y)],
        [2.0 * (x * y + w * z), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - w * x)],
        [2.0 * (x * z - w * y), 2.0 * (y * z + w * x), 1.0 - 2.0 * (x * x + y * y)],
    ], dtype=np.float64)


def camera_intrinsics_matrix(camera: ColmapCamera) -> np.ndarray:
    """Build the 3x3 pinhole intrinsics matrix for common COLMAP camera models."""
    p = camera.params
    if camera.model_id in (0, 2, 3, 8, 9):
        fx = fy = p[0]
        cx, cy = p[1], p[2]
    elif camera.model_id in (1, 4, 5, 6, 7, 10):
        fx, fy, cx, cy = p[0], p[1], p[2], p[3]
    else:
        raise ValueError(f"Unsupported COLMAP camera model_id: {camera.model_id}")
    return np.array([
        [fx, 0.0, cx],
        [0.0, fy, cy],
        [0.0, 0.0, 1.0],
    ], dtype=np.float64)


def read_cameras_bin(path: Path) -> dict[int, ColmapCamera]:
    cameras: dict[int, ColmapCamera] = {}
    with path.open("rb") as stream:
        count = struct.unpack("<Q", stream.read(8))[0]
        for _ in range(count):
            camera_id, model_id, width, height = struct.unpack("<IiQQ", stream.read(24))
            num_params = CAMERA_MODEL_NUM_PARAMS.get(model_id)
            if num_params is None:
                raise ValueError(f"Unsupported COLMAP camera model_id={model_id} in {path}")
            params = struct.unpack(f"<{num_params}d", stream.read(8 * num_params))
            cameras[camera_id] = ColmapCamera(camera_id, model_id, width, height, params)
    return cameras


def read_images_bin(path: Path) -> dict[int, ColmapImage]:
    images: dict[int, ColmapImage] = {}
    with path.open("rb") as stream:
        count = struct.unpack("<Q", stream.read(8))[0]
        for _ in range(count):
            image_id = struct.unpack("<I", stream.read(4))[0]
            qvec = np.array(struct.unpack("<4d", stream.read(32)), dtype=np.float64)
            tvec = np.array(struct.unpack("<3d", stream.read(24)), dtype=np.float64)
            camera_id = struct.unpack("<I", stream.read(4))[0]
            name_buf = bytearray()
            while (byte := stream.read(1)) != b"\x00":
                if not byte:
                    raise EOFError(f"Unexpected EOF reading image name in {path}")
                name_buf.extend(byte)
            name = name_buf.decode("utf-8")
            num_points2d = struct.unpack("<Q", stream.read(8))[0]
            raw_2d = stream.read(24 * num_points2d)
            if len(raw_2d) != 24 * num_points2d:
                raise EOFError(f"Unexpected EOF reading points2D for {name} in {path}")
            if num_points2d:
                dt = np.dtype([("x", "<f8"), ("y", "<f8"), ("pid", "<u8")])
                arr = np.frombuffer(raw_2d, dtype=dt)
                xys = np.column_stack((arr["x"], arr["y"])).astype(np.float64, copy=True)
                pids = arr["pid"].astype(np.uint64, copy=True)
            else:
                xys = np.empty((0, 2), dtype=np.float64)
                pids = np.empty((0,), dtype=np.uint64)
            images[image_id] = ColmapImage(image_id, qvec, tvec, camera_id, name, xys, pids)
    return images


def read_points3d_bin(path: Path) -> dict[int, ColmapPoint3D]:
    points: dict[int, ColmapPoint3D] = {}
    with path.open("rb") as stream:
        count = struct.unpack("<Q", stream.read(8))[0]
        for _ in range(count):
            pid, x, y, z, r, g, b, err, track_len = struct.unpack("<Q3d3BdQ", stream.read(51))
            track_raw = stream.read(8 * track_len)
            if len(track_raw) != 8 * track_len:
                raise EOFError(f"Unexpected EOF reading track for point {pid} in {path}")
            track = [struct.unpack("<II", track_raw[i * 8:(i + 1) * 8]) for i in range(track_len)]
            points[pid] = ColmapPoint3D(
                pid,
                np.array([x, y, z], dtype=np.float64),
                np.array([r, g, b], dtype=np.uint8),
                float(err),
                track,
            )
    return points


def write_points3d_bin(
    path: Path,
    existing_points: dict[int, ColmapPoint3D],
    extra_xyz: np.ndarray | None = None,
    extra_rgb: np.ndarray | None = None,
    extra_error: float = 1.0,
) -> int:
    """Write COLMAP points3D.bin preserving existing points and optionally appending seeds."""
    extra_count = 0 if extra_xyz is None else len(extra_xyz)
    if extra_count > 0:
        if extra_rgb is None or len(extra_rgb) != extra_count:
            raise ValueError("extra_xyz and extra_rgb must have identical lengths")
        extra_xyz = np.asarray(extra_xyz, dtype=np.float64)
        extra_rgb = np.clip(np.round(extra_rgb), 0, 255).astype(np.uint8)

    total = len(existing_points) + extra_count
    next_id = (max(existing_points.keys()) + 1) if existing_points else 1

    with path.open("wb") as stream:
        stream.write(struct.pack("<Q", total))
        for pid in sorted(existing_points):
            pt = existing_points[pid]
            stream.write(
                struct.pack(
                    "<Q3d3BdQ",
                    int(pt.point3d_id),
                    float(pt.xyz[0]), float(pt.xyz[1]), float(pt.xyz[2]),
                    int(pt.rgb[0]), int(pt.rgb[1]), int(pt.rgb[2]),
                    float(pt.error),
                    len(pt.track),
                )
            )
            for img_id, pt2d_idx in pt.track:
                stream.write(struct.pack("<II", int(img_id), int(pt2d_idx)))

        for offset in range(extra_count):
            xyz = extra_xyz[offset]
            rgb = extra_rgb[offset]
            stream.write(
                struct.pack(
                    "<Q3d3BdQ",
                    int(next_id + offset),
                    float(xyz[0]), float(xyz[1]), float(xyz[2]),
                    int(rgb[0]), int(rgb[1]), int(rgb[2]),
                    float(extra_error),
                    0,
                )
            )
    return total


def export_colmap_calibrations(registration_dir: Path, image_names: list[str]) -> list[dict]:
    """Export ordered OpenCV world-to-camera extrinsics and intrinsics for point_cloud.py."""
    sparse_dir = registration_dir / "sparse" / "0"
    cameras = read_cameras_bin(sparse_dir / "cameras.bin")
    images = read_images_bin(sparse_dir / "images.bin")
    by_name = {img.name: img for img in images.values()}
    calibrations = []
    for name in image_names:
        if name not in by_name:
            raise KeyError(f"Image {name!r} is not registered in {sparse_dir}")
        img = by_name[name]
        cam = cameras[img.camera_id]
        extrinsics = np.eye(4, dtype=np.float64)
        extrinsics[:3, :3] = qvec_to_rotmat(img.qvec)
        extrinsics[:3, 3] = img.tvec
        intrinsics = camera_intrinsics_matrix(cam)
        calibrations.append({
            "image": name,
            "extrinsics": extrinsics.tolist(),
            "intrinsics": intrinsics.tolist(),
        })
    return calibrations


def _normalize_extrinsics(extrinsics: np.ndarray) -> np.ndarray:
    arr = np.asarray(extrinsics, dtype=np.float64)
    if arr.ndim != 3:
        raise ValueError(f"Expected 3D extrinsics array, got shape {arr.shape}")
    if arr.shape[1:] == (4, 4):
        return arr
    if arr.shape[1:] == (3, 4):
        out = np.broadcast_to(np.eye(4, dtype=np.float64), (arr.shape[0], 4, 4)).copy()
        out[:, :3, :4] = arr
        return out
    raise ValueError(f"Unexpected extrinsics shape: {arr.shape}")


def compute_depth_discontinuity_mask(
    depth: np.ndarray,
    valid: np.ndarray,
    edge_grad_thresh: float = 0.04,
    edge_erode_px: int = 2,
) -> np.ndarray:
    """Return True for pixels on or near steep relative depth jumps (flying-pixel regions)."""
    h, w = depth.shape
    jump = np.zeros((h, w), dtype=bool)
    eps = 1e-6

    if w > 1:
        pair_valid_h = valid[:, :-1] & valid[:, 1:]
        rel_h = np.abs(depth[:, :-1] - depth[:, 1:]) / np.maximum(
            np.maximum(depth[:, :-1], depth[:, 1:]), eps
        )
        edge_h = pair_valid_h & (rel_h > edge_grad_thresh)
        jump[:, :-1] |= edge_h
        jump[:, 1:] |= edge_h

    if h > 1:
        pair_valid_v = valid[:-1, :] & valid[1:, :]
        rel_v = np.abs(depth[:-1, :] - depth[1:, :]) / np.maximum(
            np.maximum(depth[:-1, :], depth[1:, :]), eps
        )
        edge_v = pair_valid_v & (rel_v > edge_grad_thresh)
        jump[:-1, :] |= edge_v
        jump[1:, :] |= edge_v

    if edge_erode_px > 0 and jump.any():
        jump = binary_dilation(jump, structure=np.ones((3, 3), dtype=bool), iterations=edge_erode_px)
    return jump


def cell_first_voxel_sample(
    xyz: np.ndarray,
    rgb: np.ndarray,
    scores: np.ndarray,
    target_points: int,
    voxel_fraction: float = 0.004,
) -> tuple[np.ndarray, np.ndarray, dict]:
    """Deterministically keep the highest-confidence point per spatial voxel."""
    n = len(xyz)
    if n == 0:
        return xyz, rgb, {"input_points": 0, "kept_points": 0, "voxel_size": 0.0}

    p05 = np.percentile(xyz, 5, axis=0)
    p95 = np.percentile(xyz, 95, axis=0)
    diag = float(np.linalg.norm(p95 - p05))
    if diag <= 1e-9:
        diag = float(np.linalg.norm(xyz.max(axis=0) - xyz.min(axis=0))) or 1.0

    order = np.argsort(-scores, kind="mergesort")
    xyz_sorted = xyz[order]
    rgb_sorted = rgb[order]

    def run_quantize(frac: float) -> tuple[np.ndarray, float]:
        voxel = max(diag * frac, 1e-7)
        cells = np.floor((xyz_sorted - p05) / voxel).astype(np.int64)
        _, first_idx = np.unique(cells, axis=0, return_index=True)
        first_idx.sort()
        return first_idx, voxel

    idx, voxel_size = run_quantize(voxel_fraction)
    # Adapt voxel size upward only if cell-first exceeds target_points, preserving uniform coverage.
    if len(idx) > target_points > 0:
        low, high = voxel_fraction, voxel_fraction * 20.0
        best_idx, best_voxel = idx, voxel_size
        for _ in range(10):
            mid = 0.5 * (low + high)
            cand_idx, cand_voxel = run_quantize(mid)
            if len(cand_idx) <= target_points:
                best_idx, best_voxel = cand_idx, cand_voxel
                high = mid
            else:
                low = mid
        idx, voxel_size = best_idx, best_voxel
        if len(idx) > target_points:
            idx = idx[:target_points]

    return xyz_sorted[idx], rgb_sorted[idx], {
        "input_points": int(n),
        "kept_points": int(len(idx)),
        "scene_diag_5_95": round(diag, 6),
        "voxel_size": round(voxel_size, 6),
    }


def unproject_pixels(
    u: np.ndarray,
    v: np.ndarray,
    depth_vals: np.ndarray,
    intrinsic: np.ndarray,
    extrinsic_w2c: np.ndarray,
) -> np.ndarray:
    """Unproject pixel centers (u, v) with depths into world coordinates."""
    fx, fy = float(intrinsic[0, 0]), float(intrinsic[1, 1])
    cx, cy = float(intrinsic[0, 2]), float(intrinsic[1, 2])
    x_cam = (u - cx) * depth_vals / fx
    y_cam = (v - cy) * depth_vals / fy
    pts_cam = np.column_stack((x_cam, y_cam, depth_vals))
    rot = extrinsic_w2c[:3, :3]
    tvec = extrinsic_w2c[:3, 3]
    return (pts_cam - tvec[None, :]) @ rot


def purify_da3_raw(
    raw_npz: Path,
    *,
    mode: str = "edge-preserving",
    target_points: int = 25_000,
    edge_grad_thresh: float = 0.04,
    edge_erode_px: int = 2,
    conf_quantile: float = 0.35,
    neighbor_views: int = 6,
    reprojection_rel_thresh: float = 0.05,
    min_consistent_views: int = 2,
    voxel_fraction: float = 0.004,
    seed: int = 42,
) -> tuple[np.ndarray, np.ndarray, dict]:
    """Extract either naive or edge-preserving multi-view consistent 3D seeds from DA3 raw.npz."""
    if mode not in {"edge-preserving", "naive"}:
        raise ValueError(f"Unsupported mode: {mode}")

    with np.load(raw_npz) as data:
        images = np.asarray(data["image"], dtype=np.uint8)
        depths = np.asarray(data["depth"], dtype=np.float64)
        confs = np.asarray(data["conf"], dtype=np.float64)
        extrinsics = _normalize_extrinsics(data["extrinsics"])
        intrinsics = np.asarray(data["intrinsics"], dtype=np.float64)
        sky_mask = np.asarray(data["sky_mask"], dtype=bool) if "sky_mask" in data else None

    v_count, h, w = depths.shape
    base_valid = np.isfinite(depths) & (depths > 1e-6) & np.isfinite(confs)
    if sky_mask is not None:
        base_valid &= ~sky_mask

    if mode == "naive":
        rng = np.random.default_rng(seed)
        per_view_xyz = []
        per_view_rgb = []
        total_valid = int(base_valid.sum())
        for i in range(v_count):
            vs, us = np.nonzero(base_valid[i])
            if len(us) == 0:
                continue
            pts = unproject_pixels(
                us.astype(np.float64),
                vs.astype(np.float64),
                depths[i, vs, us],
                intrinsics[i],
                extrinsics[i],
            )
            per_view_xyz.append(pts)
            per_view_rgb.append(images[i, vs, us])
        all_xyz = np.vstack(per_view_xyz) if per_view_xyz else np.empty((0, 3), dtype=np.float64)
        all_rgb = np.vstack(per_view_rgb) if per_view_rgb else np.empty((0, 3), dtype=np.uint8)
        if len(all_xyz) > target_points > 0:
            choice = rng.choice(len(all_xyz), size=target_points, replace=False)
            choice.sort()
            sampled_xyz = all_xyz[choice]
            sampled_rgb = all_rgb[choice]
        else:
            sampled_xyz, sampled_rgb = all_xyz, all_rgb
        return sampled_xyz, sampled_rgb, {
            "mode": "naive",
            "views": v_count,
            "base_valid_pixels": total_valid,
            "final_points": int(len(sampled_xyz)),
            "seed": seed,
        }

    # Edge-preserving v1: depth discontinuity erosion + confidence gate + multi-view consistency + cell-first voxel sampling
    cam_centers = np.array([-(extrinsics[i, :3, :3].T @ extrinsics[i, :3, 3]) for i in range(v_count)])
    required_neighbors = min(min_consistent_views, max(0, v_count - 1))

    stage_counts = {
        "base_valid": int(base_valid.sum()),
        "after_edge_erosion": 0,
        "after_conf_gate": 0,
        "after_multiview_consistency": 0,
    }
    kept_xyz_list = []
    kept_rgb_list = []
    kept_conf_list = []

    for i in range(v_count):
        valid_i = base_valid[i]
        if not valid_i.any():
            continue
        edge_jump = compute_depth_discontinuity_mask(
            depths[i], valid_i, edge_grad_thresh=edge_grad_thresh, edge_erode_px=edge_erode_px
        )
        non_edge = valid_i & ~edge_jump
        stage_counts["after_edge_erosion"] += int(non_edge.sum())
        if not non_edge.any():
            continue

        conf_thresh = float(np.quantile(confs[i, non_edge], conf_quantile))
        conf_mask = non_edge & (confs[i] >= conf_thresh)
        stage_counts["after_conf_gate"] += int(conf_mask.sum())
        if not conf_mask.any():
            continue

        vs, us = np.nonzero(conf_mask)
        pts_w = unproject_pixels(
            us.astype(np.float64),
            vs.astype(np.float64),
            depths[i, vs, us],
            intrinsics[i],
            extrinsics[i],
        )
        pts_rgb = images[i, vs, us]
        pts_conf = confs[i, vs, us]

        if required_neighbors > 0:
            dists = np.linalg.norm(cam_centers - cam_centers[i], axis=1)
            neighbors = [j for j in np.argsort(dists) if j != i][:neighbor_views]
            consistent_votes = np.zeros(len(pts_w), dtype=np.int32)
            for j in neighbors:
                rot_j = extrinsics[j, :3, :3]
                tvec_j = extrinsics[j, :3, 3]
                pts_cam_j = pts_w @ rot_j.T + tvec_j[None, :]
                z_j = pts_cam_j[:, 2]
                in_front = z_j > 1e-6
                if not in_front.any():
                    continue
                k_j = intrinsics[j]
                u_j = (pts_cam_j[:, 0] / np.where(in_front, z_j, 1.0)) * k_j[0, 0] + k_j[0, 2]
                v_j = (pts_cam_j[:, 1] / np.where(in_front, z_j, 1.0)) * k_j[1, 1] + k_j[1, 2]
                ui = np.rint(u_j).astype(np.int64)
                vi = np.rint(v_j).astype(np.int64)
                in_bounds = in_front & (ui >= 0) & (ui < w) & (vi >= 0) & (vi < h)
                if not in_bounds.any():
                    continue
                idx_b = np.nonzero(in_bounds)[0]
                valid_j = base_valid[j, vi[idx_b], ui[idx_b]]
                idx_v = idx_b[valid_j]
                if len(idx_v) == 0:
                    continue
                d_j = depths[j, vi[idx_v], ui[idx_v]]
                rel_err = np.abs(z_j[idx_v] - d_j) / np.maximum(np.maximum(z_j[idx_v], d_j), 1e-6)
                consistent_votes[idx_v[rel_err < reprojection_rel_thresh]] += 1

            keep = consistent_votes >= required_neighbors
            pts_w = pts_w[keep]
            pts_rgb = pts_rgb[keep]
            pts_conf = pts_conf[keep]

        stage_counts["after_multiview_consistency"] += int(len(pts_w))
        if len(pts_w):
            kept_xyz_list.append(pts_w)
            kept_rgb_list.append(pts_rgb)
            kept_conf_list.append(pts_conf)

    if not kept_xyz_list:
        raise ValueError("Purification filtered out all DA3 points; relax thresholds.")

    merged_xyz = np.vstack(kept_xyz_list)
    merged_rgb = np.vstack(kept_rgb_list)
    merged_conf = np.concatenate(kept_conf_list)

    sampled_xyz, sampled_rgb, voxel_stats = cell_first_voxel_sample(
        merged_xyz,
        merged_rgb,
        merged_conf,
        target_points=target_points,
        voxel_fraction=voxel_fraction,
    )

    return sampled_xyz, sampled_rgb, {
        "mode": "edge-preserving",
        "views": v_count,
        "parameters": {
            "edge_grad_thresh": edge_grad_thresh,
            "edge_erode_px": edge_erode_px,
            "conf_quantile": conf_quantile,
            "neighbor_views": neighbor_views,
            "reprojection_rel_thresh": reprojection_rel_thresh,
            "min_consistent_views": min_consistent_views,
            "voxel_fraction": voxel_fraction,
            "target_points": target_points,
        },
        "stage_counts": stage_counts,
        "voxel_sampling": voxel_stats,
        "final_points": int(len(sampled_xyz)),
    }


def purify_rgbd_frames_to_points(
    depths: np.ndarray,
    images: np.ndarray,
    extrinsics: np.ndarray,
    intrinsics: np.ndarray,
    *,
    target_points: int = 30_000,
    edge_grad_thresh: float = 0.05,
    edge_erode_px: int = 1,
    voxel_fraction: float = 0.004,
) -> tuple[np.ndarray, np.ndarray, dict]:
    """Purify calibrated RGB-D frames via depth-edge erosion + cell-first voxel sampling.

    Reusable for both simulation RGB-D initialization and H200 Round 2 prepare.py.
    """
    depths = np.asarray(depths, dtype=np.float64)
    images = np.asarray(images, dtype=np.uint8)
    extrinsics = _normalize_extrinsics(extrinsics)
    intrinsics = np.asarray(intrinsics, dtype=np.float64)
    v_count, h, w = depths.shape

    pts_list, rgb_list, score_list = [], [], []
    base_total, non_edge_total = 0, 0
    for i in range(v_count):
        valid_i = np.isfinite(depths[i]) & (depths[i] > 1e-6)
        base_total += int(valid_i.sum())
        if not valid_i.any():
            continue
        edge_jump = compute_depth_discontinuity_mask(
            depths[i], valid_i, edge_grad_thresh=edge_grad_thresh, edge_erode_px=edge_erode_px
        )
        non_edge = valid_i & ~edge_jump
        non_edge_total += int(non_edge.sum())
        if not non_edge.any():
            continue
        vs, us = np.nonzero(non_edge)
        pts_w = unproject_pixels(
            us.astype(np.float64) + 0.5,
            vs.astype(np.float64) + 0.5,
            depths[i, vs, us],
            intrinsics[i],
            extrinsics[i],
        )
        pts_list.append(pts_w)
        rgb_list.append(images[i, vs, us, :3])
        # Prefer closer, sharper interior measurements when picking voxel representatives.
        score_list.append(1.0 / np.maximum(depths[i, vs, us], 0.05))

    if not pts_list:
        raise ValueError("No valid non-edge RGB-D pixels found")
    all_xyz = np.vstack(pts_list)
    all_rgb = np.vstack(rgb_list)
    all_scores = np.concatenate(score_list)
    sampled_xyz, sampled_rgb, vox = cell_first_voxel_sample(
        all_xyz, all_rgb, all_scores, target_points=target_points, voxel_fraction=voxel_fraction
    )
    return sampled_xyz, sampled_rgb, {
        "views": v_count,
        "base_valid_pixels": base_total,
        "after_edge_erosion": non_edge_total,
        "voxel_sampling": vox,
    }


def umeyama_sim3(src: np.ndarray, dst: np.ndarray) -> tuple[float, np.ndarray, np.ndarray]:
    """Compute similarity transform (scale, R, t) mapping src -> dst: dst ~ s * (R @ src) + t."""
    if len(src) < 3 or src.shape != dst.shape:
        raise ValueError("Need at least 3 matched 3D point pairs for Umeyama Sim3")
    mu_src = src.mean(axis=0)
    mu_dst = dst.mean(axis=0)
    src_c = src - mu_src
    dst_c = dst - mu_dst
    var_src = float(np.mean(np.sum(src_c * src_c, axis=1)))
    if var_src <= 1e-12:
        raise ValueError("Degenerate source points for Sim3 estimation")
    cov = (dst_c.T @ src_c) / len(src)
    u, singular_vals, vt = np.linalg.svd(cov)
    sign_diag = np.ones(3, dtype=np.float64)
    if np.linalg.det(u) * np.linalg.det(vt) < 0:
        sign_diag[2] = -1.0
    rot = u @ np.diag(sign_diag) @ vt
    scale = float(np.sum(singular_vals * sign_diag) / var_src)
    trans = mu_dst - scale * (rot @ mu_src)
    return scale, rot, trans


def apply_sim3(points: np.ndarray, scale: float, rot: np.ndarray, trans: np.ndarray) -> np.ndarray:
    return scale * (points @ rot.T) + trans[None, :]


def ransac_umeyama_sim3(
    src: np.ndarray,
    dst: np.ndarray,
    *,
    inlier_thresh: float,
    iterations: int = 600,
    seed: int = 42,
) -> tuple[float, np.ndarray, np.ndarray, np.ndarray]:
    """Robustly estimate Sim3 from noisy 3D-3D correspondences."""
    n = len(src)
    if n < 3:
        raise ValueError(f"Need at least 3 3D-3D correspondences for Sim3, got {n}")
    rng = np.random.default_rng(seed)
    best_inliers = None
    best_count = -1
    best_err = float("inf")

    for _ in range(iterations):
        sample = rng.choice(n, size=min(4, n), replace=False)
        try:
            scale, rot, trans = umeyama_sim3(src[sample], dst[sample])
        except ValueError:
            continue
        if not np.isfinite(scale) or scale <= 1e-6:
            continue
        preds = apply_sim3(src, scale, rot, trans)
        dists = np.linalg.norm(preds - dst, axis=1)
        inliers = dists < inlier_thresh
        count = int(inliers.sum())
        mean_inlier_err = float(dists[inliers].mean()) if count > 0 else float("inf")
        if count > best_count or (count == best_count and mean_inlier_err < best_err):
            best_count = count
            best_err = mean_inlier_err
            best_inliers = inliers

    if best_inliers is None or best_count < 3:
        raise ValueError("RANSAC Sim3 failed to find a valid consensus set")

    scale, rot, trans = umeyama_sim3(src[best_inliers], dst[best_inliers])
    # One re-weighted refinement pass over tight inliers.
    dists = np.linalg.norm(apply_sim3(src, scale, rot, trans) - dst, axis=1)
    refined_inliers = dists < inlier_thresh
    if int(refined_inliers.sum()) >= 3:
        scale, rot, trans = umeyama_sim3(src[refined_inliers], dst[refined_inliers])
        best_inliers = refined_inliers
    return scale, rot, trans, best_inliers


def build_da3_colmap_correspondences(
    raw_npz: Path,
    train_image_names: list[str],
    colmap_cameras: dict[int, ColmapCamera],
    colmap_images: dict[int, ColmapImage],
    colmap_points3d: dict[int, ColmapPoint3D],
) -> tuple[np.ndarray, np.ndarray]:
    """Collect (DA3_3D, COLMAP_3D) pairs using ONLY training views (never holdouts)."""
    with np.load(raw_npz) as data:
        depths = np.asarray(data["depth"], dtype=np.float64)
        extrinsics = _normalize_extrinsics(data["extrinsics"])
        intrinsics = np.asarray(data["intrinsics"], dtype=np.float64)
        sky_mask = np.asarray(data["sky_mask"], dtype=bool) if "sky_mask" in data else None

    if depths.shape[0] != len(train_image_names):
        raise ValueError(
            f"raw.npz view count ({depths.shape[0]}) != train_image_names ({len(train_image_names)})"
        )

    by_name = {img.name: img for img in colmap_images.values()}
    _, h_da3, w_da3 = depths.shape
    src_pts = []
    dst_pts = []

    for i, name in enumerate(train_image_names):
        if name not in by_name:
            raise KeyError(f"Training image {name!r} not found in COLMAP images.bin")
        img = by_name[name]
        cam = colmap_cameras[img.camera_id]
        valid_mask = img.point3d_ids != INVALID_POINT3D_ID
        if not valid_mask.any():
            continue

        xys = img.xys[valid_mask]
        pids = img.point3d_ids[valid_mask]
        u_da3 = xys[:, 0] * (w_da3 / float(cam.width))
        v_da3 = xys[:, 1] * (h_da3 / float(cam.height))
        ui = np.rint(u_da3).astype(np.int64)
        vi = np.rint(v_da3).astype(np.int64)
        in_bounds = (ui >= 0) & (ui < w_da3) & (vi >= 0) & (vi < h_da3)
        if not in_bounds.any():
            continue

        ui = ui[in_bounds]
        vi = vi[in_bounds]
        pids = pids[in_bounds]
        d_vals = depths[i, vi, ui]
        d_ok = np.isfinite(d_vals) & (d_vals > 1e-6)
        if sky_mask is not None:
            d_ok &= ~sky_mask[i, vi, ui]
        if not d_ok.any():
            continue

        pts_da3 = unproject_pixels(
            ui[d_ok].astype(np.float64),
            vi[d_ok].astype(np.float64),
            d_vals[d_ok],
            intrinsics[i],
            extrinsics[i],
        )
        pts_colmap = np.array([colmap_points3d[int(pid)].xyz for pid in pids[d_ok]], dtype=np.float64)
        src_pts.append(pts_da3)
        dst_pts.append(pts_colmap)

    if not src_pts:
        raise ValueError("No valid 3D-3D correspondences found between DA3 training views and COLMAP sparse/0")
    return np.vstack(src_pts), np.vstack(dst_pts)


def inject_da3_into_registration(
    base_registration_dir: Path,
    raw_npz: Path,
    train_image_names: list[str],
    output_registration_dir: Path,
    *,
    mode: str = "edge-preserving",
    target_points: int = 25_000,
    keep_colmap_points: bool = True,
    holdout_names: list[str] | None = None,
    bbox_expand_margin: float = 1.5,
    seed: int = 42,
) -> dict:
    """Purify DA3 geometry, align to COLMAP sparse/0 via Sim3, and write a new registration dir."""
    output_registration_dir = output_registration_dir.resolve()
    if output_registration_dir.exists():
        raise FileExistsError(f"Output registration directory already exists: {output_registration_dir}")

    holdout_set = set(holdout_names or [])
    if overlap := (set(train_image_names) & holdout_set):
        raise ValueError(f"Data leakage detected: holdout frames present in training list: {sorted(overlap)}")

    t0 = perf_counter()
    base_sparse = base_registration_dir / "sparse" / "0"
    cameras = read_cameras_bin(base_sparse / "cameras.bin")
    images = read_images_bin(base_sparse / "images.bin")
    points3d = read_points3d_bin(base_sparse / "points3D.bin")

    da3_xyz, da3_rgb, purify_stats = purify_da3_raw(
        raw_npz, mode=mode, target_points=target_points, seed=seed
    )

    src_corr, dst_corr = build_da3_colmap_correspondences(
        raw_npz, train_image_names, cameras, images, points3d
    )
    colmap_xyz_all = np.array([pt.xyz for pt in points3d.values()], dtype=np.float64)
    colmap_diag = float(
        np.linalg.norm(np.percentile(colmap_xyz_all, 95, axis=0) - np.percentile(colmap_xyz_all, 5, axis=0))
    )
    inlier_thresh = max(0.025 * colmap_diag, 1e-4)

    scale, rot, trans, inliers = ransac_umeyama_sim3(
        src_corr, dst_corr, inlier_thresh=inlier_thresh, seed=seed
    )
    inlier_residuals = np.linalg.norm(
        apply_sim3(src_corr[inliers], scale, rot, trans) - dst_corr[inliers], axis=1
    )

    aligned_xyz = apply_sim3(da3_xyz, scale, rot, trans)

    # Generous bounding box from COLMAP sparse points to discard extreme far-field outliers.
    p01 = np.percentile(colmap_xyz_all, 1, axis=0)
    p99 = np.percentile(colmap_xyz_all, 99, axis=0)
    span = np.maximum(p99 - p01, 1e-3)
    lo = p01 - bbox_expand_margin * span
    hi = p99 + bbox_expand_margin * span
    in_bbox = np.all((aligned_xyz >= lo) & (aligned_xyz <= hi), axis=1)
    aligned_xyz = aligned_xyz[in_bbox]
    aligned_rgb = da3_rgb[in_bbox]

    # Create output registration directory preserving cameras/images/rigs/frames bit-for-bit.
    output_registration_dir.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(base_registration_dir / "images", output_registration_dir / "images")
    out_sparse = output_registration_dir / "sparse" / "0"
    out_sparse.mkdir(parents=True)
    for bin_name in ("cameras.bin", "images.bin", "frames.bin", "rigs.bin"):
        src_bin = base_sparse / bin_name
        if src_bin.is_file():
            shutil.copy2(src_bin, out_sparse / bin_name)

    existing_to_keep = points3d if keep_colmap_points else {}
    total_written = write_points3d_bin(
        out_sparse / "points3D.bin", existing_to_keep, aligned_xyz, aligned_rgb
    )

    manifest = {
        "schema_version": 1,
        "mode": mode,
        "base_registration_dir": str(base_registration_dir.resolve()),
        "raw_npz": str(raw_npz.resolve()),
        "raw_npz_sha256": sha256_file(raw_npz),
        "train_image_count": len(train_image_names),
        "train_images": train_image_names,
        "excluded_holdout_images": sorted(holdout_set),
        "purification": purify_stats,
        "alignment": {
            "correspondences_total": int(len(src_corr)),
            "inliers": int(inliers.sum()),
            "inlier_ratio": round(float(inliers.mean()), 4),
            "inlier_threshold": round(inlier_thresh, 6),
            "colmap_diag_5_95": round(colmap_diag, 6),
            "sim3_scale": round(scale, 6),
            "sim3_rotation": rot.tolist(),
            "sim3_translation": trans.tolist(),
            "inlier_residual_median": round(float(np.median(inlier_residuals)), 6),
            "inlier_residual_p90": round(float(np.percentile(inlier_residuals, 90)), 6),
            "relative_median_error_percent": round(100.0 * float(np.median(inlier_residuals)) / max(colmap_diag, 1e-9), 4),
        },
        "points": {
            "colmap_kept": len(existing_to_keep),
            "da3_pre_bbox": int(len(da3_xyz)),
            "da3_post_bbox": int(len(aligned_xyz)),
            "total_points3d_written": total_written,
        },
        "elapsed_seconds": round(perf_counter() - t0, 3),
    }
    (output_registration_dir / "init_manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-registration-dir", required=True, type=Path)
    parser.add_argument("--raw-npz", required=True, type=Path)
    parser.add_argument("--train-images-list", required=True, type=Path, help="Text file of training image filenames matching raw.npz order")
    parser.add_argument("--holdout-list", type=Path, help="Optional holdout filenames verified excluded from training")
    parser.add_argument("--output-registration-dir", required=True, type=Path)
    parser.add_argument("--mode", choices=("edge-preserving", "naive"), default="edge-preserving")
    parser.add_argument("--target-points", type=int, default=25_000)
    parser.add_argument("--no-keep-colmap-points", action="store_true")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    train_names = [line.strip() for line in args.train_images_list.read_text(encoding="utf-8-sig").splitlines() if line.strip()]
    holdout_names = (
        [line.strip() for line in args.holdout_list.read_text(encoding="utf-8-sig").splitlines() if line.strip()]
        if args.holdout_list else None
    )
    manifest = inject_da3_into_registration(
        args.base_registration_dir,
        args.raw_npz,
        train_names,
        args.output_registration_dir,
        mode=args.mode,
        target_points=args.target_points,
        keep_colmap_points=not args.no_keep_colmap_points,
        holdout_names=holdout_names,
        seed=args.seed,
    )
    print(json.dumps(manifest["points"], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
