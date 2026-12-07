"""End-to-end 1m-radius (360-degree in-place panoramic spin) SE-DGS v1.5 demo.

Keeps outputs/demo_1m_cube untouched and writes a separate demo to
outputs/demo_1m_radius_360/:
- YuXBai rover stands at the center of a 1.0 m radius circular arena (2.0 m diameter)
  and spins 360 degrees in-place (12 outward-facing views, 30 deg step) with a
  realistic 0.16 m camera mast offset so multi-view parallax remains observable.
- Runs real SE-DGS v1.5 B1 (Opt A), B2+C DMOS (lambda_surface=0.01, Opt B alpha>=0.90),
  exports 3DGS .ply weights, tri-state 4-panel visuals, a stitched 360-deg panorama,
  and pipeline_manifest.json.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import time
from pathlib import Path
from typing import Any

os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")

import numpy as np
import torch
from PIL import Image

from scripts.train_se_dgs import export_standard_3dgs_ply
from src.workers.da3_geometry_losses import se_dgs_geometry_loss
from src.workers.da3_support_maps import (
    SupportState,
    build_se_evidence_maps,
    save_tri_state_visualization,
)
from src.workers.da3_to_colmap_init import unproject_pixels


def _look_at_w2c(eye: np.ndarray, target: np.ndarray, up: np.ndarray) -> np.ndarray:
    z_axis = target - eye
    z_axis = z_axis / np.linalg.norm(z_axis)
    x_axis = np.cross(z_axis, up)
    x_axis = x_axis / np.linalg.norm(x_axis)
    y_axis = np.cross(z_axis, x_axis)
    R = np.stack([x_axis, y_axis, z_axis], axis=0)
    t = -R @ eye
    w2c = np.eye(4, dtype=np.float64)
    w2c[:3, :3] = R
    w2c[:3, 3] = t
    return w2c


def _ray_aabb(ro: np.ndarray, rd: np.ndarray, bmin: np.ndarray, bmax: np.ndarray) -> np.ndarray:
    inv = np.where(np.abs(rd) > 1e-8, 1.0 / np.where(np.abs(rd) > 1e-8, rd, 1.0), 1e12)
    t0 = (bmin[None, :] - ro[None, :]) * inv
    t1 = (bmax[None, :] - ro[None, :]) * inv
    tmin = np.maximum.reduce(np.minimum(t0, t1), axis=1)
    tmax = np.minimum.reduce(np.maximum(t0, t1), axis=1)
    hit = tmax >= np.maximum(tmin, 0.05)
    return np.where(hit, np.maximum(tmin, 0.05), np.inf)


def _ray_sphere(ro: np.ndarray, rd: np.ndarray, center: np.ndarray, radius: float) -> np.ndarray:
    oc = ro[None, :] - center[None, :]
    b = np.sum(oc * rd, axis=1)
    c = float(np.dot(ro - center, ro - center) - radius * radius)
    disc = b * b - c
    valid = disc >= 0.0
    t = -b - np.sqrt(np.maximum(disc, 0.0))
    return np.where(valid & (t > 0.05), t, np.inf)


def _ray_cylinder_inner(ro: np.ndarray, rd: np.ndarray, radius: float, z_max: float) -> np.ndarray:
    """Intersect ray from inside a vertical cylinder x^2 + y^2 = radius^2, z in [0, z_max]."""
    a = rd[:, 0] ** 2 + rd[:, 1] ** 2
    b = 2.0 * (ro[0] * rd[:, 0] + ro[1] * rd[:, 1])
    c = ro[0] ** 2 + ro[1] ** 2 - radius ** 2
    disc = b * b - 4.0 * a * c
    valid = (a > 1e-9) & (disc >= 0.0)
    t = (-b + np.sqrt(np.maximum(disc, 0.0))) / np.where(a > 1e-9, 2.0 * a, 1.0)
    z_hit = ro[2] + t * rd[:, 2]
    hit = valid & (t > 0.05) & (z_hit >= 0.0) & (z_hit <= z_max)
    return np.where(hit, t, np.inf)


def _render_1m_radius_outward(
    w2c: np.ndarray, K: np.ndarray, width: int, height: int
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Ray-cast outward into a 1.0 m radius circular test arena (0..360 deg landmarks)."""
    R = w2c[:3, :3]
    t = w2c[:3, 3]
    cam_pos = -R.T @ t

    yy, xx = np.meshgrid(np.arange(height), np.arange(width), indexing="ij")
    fx, fy, cx, cy = K[0, 0], K[1, 1], K[0, 2], K[1, 2]
    dirs_cam = np.stack([(xx - cx) / fx, (yy - cy) / fy, np.ones_like(xx)], axis=-1).reshape(-1, 3)
    dirs_cam_unit = dirs_cam / np.linalg.norm(dirs_cam, axis=1, keepdims=True)
    rd = dirs_cam_unit @ R

    N = rd.shape[0]
    best_t = np.full(N, np.inf, dtype=np.float64)
    best_rgb = np.full((N, 3), [0.10, 0.13, 0.18], dtype=np.float64)
    best_alpha = np.zeros(N, dtype=np.float32)

    # 1. Floor plane z = 0 within r <= 1.05 m
    rz_neg = rd[:, 2] < -1e-4
    t_floor = np.where(rz_neg, -cam_pos[2] / np.where(rz_neg, rd[:, 2], -1.0), np.inf)
    f_pts = cam_pos[None, :] + np.where(np.isfinite(t_floor), t_floor, 0.0)[:, None] * rd
    r_floor = np.hypot(f_pts[:, 0], f_pts[:, 1])
    f_mask = (t_floor > 0.05) & (r_floor <= 1.05) & (t_floor < best_t)
    if f_mask.any():
        fp = f_pts[f_mask]
        ang = np.arctan2(fp[:, 1], fp[:, 0])
        ring = np.floor(np.hypot(fp[:, 0], fp[:, 1]) * 5.0)
        sec = np.floor((ang + math.pi) / (math.pi / 6.0))
        chk = ((ring + sec) % 2) == 0
        col = np.where(chk[:, None], [0.72, 0.75, 0.79], [0.40, 0.44, 0.50])
        best_t[f_mask] = t_floor[f_mask]
        best_rgb[f_mask] = col
        best_alpha[f_mask] = 1.0

    # 2. Outer 1.0m-radius calibration cylinder wall (z in [0, 0.90 m])
    t_wall = _ray_cylinder_inner(cam_pos, rd, radius=1.00, z_max=0.90)
    w_mask = t_wall < best_t
    if w_mask.any():
        wp = cam_pos[None, :] + t_wall[w_mask, None] * rd[w_mask]
        theta = np.arctan2(wp[:, 1], wp[:, 0])  # [-pi, pi]
        # Distinct color bands & degree markers every 30 deg around the 360 ring
        hue_r = 0.55 + 0.30 * np.cos(theta)
        hue_g = 0.55 + 0.30 * np.cos(theta - 2.094)
        hue_b = 0.55 + 0.30 * np.cos(theta + 2.094)
        band = 0.07 * np.sin(theta * 12.0) + 0.05 * np.cos(wp[:, 2] * 22.0)
        col = np.clip(np.stack([hue_r, hue_g, hue_b], axis=-1) + band[:, None], 0.12, 0.95)
        best_t[w_mask] = t_wall[w_mask]
        best_rgb[w_mask] = col
        best_alpha[w_mask] = 1.0

    # 3. Four distinct 3D calibration landmarks placed around r ~ 0.65 - 0.80 m
    boxes = [
        ("pillar_N", np.array([-0.10, 0.68, 0.0]), np.array([0.10, 0.84, 0.56]), np.array([0.88, 0.34, 0.24])),
        ("crate_E", np.array([0.62, -0.14, 0.0]), np.array([0.84, 0.14, 0.36]), np.array([0.24, 0.72, 0.52])),
        ("tower_S", np.array([-0.12, -0.82, 0.0]), np.array([0.12, -0.62, 0.64]), np.array([0.90, 0.72, 0.22])),
        ("block_W", np.array([-0.82, -0.12, 0.0]), np.array([-0.64, 0.12, 0.44]), np.array([0.62, 0.44, 0.88])),
    ]
    for _name, bmin, bmax, base_col in boxes:
        dist = _ray_aabb(cam_pos, rd, bmin, bmax)
        mask = dist < best_t
        if mask.any():
            pts = cam_pos[None, :] + dist[mask, None] * rd[mask]
            tex = (0.07 * np.sin(pts[:, 0] * 36.0) * np.cos(pts[:, 2] * 32.0))[:, None]
            best_t[mask] = dist[mask]
            best_rgb[mask] = np.clip(base_col[None, :] + tex, 0.08, 0.96)
            best_alpha[mask] = 1.0

    # Floating calibration sphere at NE (0.52, 0.52, 0.44)
    sc = np.array([0.52, 0.52, 0.44])
    sd = _ray_sphere(cam_pos, rd, sc, 0.13)
    sm = sd < best_t
    if sm.any():
        pts = cam_pos[None, :] + sd[sm, None] * rd[sm]
        nrm = (pts - sc[None, :]) / 0.13
        ndotl = np.clip(nrm @ np.array([-0.4, -0.4, 0.82]), 0.25, 1.0)[:, None]
        best_t[sm] = sd[sm]
        best_rgb[sm] = np.clip(np.array([[0.22, 0.60, 0.94]]) * ndotl, 0.08, 0.98)
        best_alpha[sm] = 1.0

    z_depth = np.where(np.isfinite(best_t), best_t * dirs_cam_unit[:, 2], 0.0)
    return (
        best_rgb.reshape(height, width, 3).astype(np.float32),
        z_depth.reshape(height, width).astype(np.float32),
        best_alpha.reshape(height, width).astype(np.float32),
    )


def run_demo_360(out_dir: Path) -> dict[str, Any]:
    t0 = time.perf_counter()
    out_dir.mkdir(parents=True, exist_ok=True)
    img_dir = out_dir / "images"
    dep_dir = out_dir / "gt_depth"
    img_dir.mkdir(exist_ok=True)
    dep_dir.mkdir(exist_ok=True)

    width, height = 320, 240
    # ~72 deg horizontal FOV so 12 views overlap richly around 360 deg
    fx = fy = 220.0
    cx, cy = width / 2.0, height / 2.0
    K = np.array([[fx, 0.0, cx], [0.0, fy, cy], [0.0, 0.0, 1.0]], dtype=np.float64)

    n_views = 12
    pivot_radius = 0.16  # realistic camera mast offset while rover spins at center
    up = np.array([0.0, 0.0, 1.0], dtype=np.float64)

    images, gt_depths, alphas, extrinsics, intrinsics, names, yaws_deg = [], [], [], [], [], [], []
    tf_frames = []
    for i in range(n_views):
        yaw_deg = i * (360.0 / n_views)
        rad = math.radians(yaw_deg)
        cam_z = 0.42 if i % 2 == 0 else 0.56  # alternating dual-height scan
        eye = np.array([pivot_radius * math.sin(rad), pivot_radius * math.cos(rad), cam_z])
        look = np.array([1.00 * math.sin(rad), 1.00 * math.cos(rad), 0.36])
        w2c = _look_at_w2c(eye, look, up)
        rgb, dep, alp = _render_1m_radius_outward(w2c, K, width, height)

        fname = f"spin_{i:02d}.png"
        dname = f"depth_{i:02d}.npy"
        Image.fromarray((rgb * 255).clip(0, 255).astype(np.uint8)).save(img_dir / fname)
        np.save(dep_dir / dname, dep)

        images.append(rgb)
        gt_depths.append(dep)
        alphas.append(alp)
        extrinsics.append(w2c[:3, :])
        intrinsics.append(K)
        names.append(fname)
        yaws_deg.append(yaw_deg)

        c2w_gl = np.linalg.inv(w2c)
        c2w_gl[:, 1:3] *= -1.0
        tf_frames.append(
            {
                "file_path": f"images/{fname}",
                "depth_file_path": f"gt_depth/{dname}",
                "transform_matrix": c2w_gl.tolist(),
            }
        )

    images_arr = np.stack(images, axis=0)
    gt_arr = np.stack(gt_depths, axis=0)
    alpha_arr = np.stack(alphas, axis=0)
    ext_arr = np.stack(extrinsics, axis=0)
    intr_arr = np.stack(intrinsics, axis=0)

    (out_dir / "transforms.json").write_text(
        json.dumps({"fl_x": fx, "fl_y": fy, "cx": cx, "cy": cy, "w": width, "h": height, "frames": tf_frames}, indent=2),
        encoding="utf-8",
    )
    (out_dir / "train_images.txt").write_text("\n".join(names) + "\n", encoding="utf-8")

    # Build stitched 360-deg cylindrical panorama strip from the 12 center crops
    crop_w = width // 3
    x0 = (width - crop_w) // 2
    pano_strips = [(images_arr[i, :, x0 : x0 + crop_w] * 255).clip(0, 255).astype(np.uint8) for i in range(n_views)]
    pano_img = np.concatenate(pano_strips, axis=1)
    pano_path = out_dir / "panorama_360_strip.png"
    Image.fromarray(pano_img).save(pano_path)

    # Simulate realistic DA3-BASE prior + high-confidence hallucination on spin_03 (90 deg East)
    rng = np.random.default_rng(7)
    da3_depth = np.where(gt_arr > 0.05, gt_arr * (1.0 + rng.normal(0.0, 0.008, size=gt_arr.shape)), 0.0).astype(np.float32)
    da3_conf = np.where(gt_arr > 0.05, rng.uniform(0.65, 1.0, size=gt_arr.shape), 0.0).astype(np.float32)
    da3_depth[3, 75:165, 100:220] = np.where(
        da3_depth[3, 75:165, 100:220] > 0.4,
        da3_depth[3, 75:165, 100:220] * 0.58,
        da3_depth[3, 75:165, 100:220],
    )
    da3_conf[3, 75:165, 100:220] = 0.95

    np.savez_compressed(
        out_dir / "da3_raw.npz",
        depth=da3_depth,
        conf=da3_conf,
        extrinsics=ext_arr.astype(np.float32),
        intrinsics=intr_arr.astype(np.float32),
        image=(images_arr * 255).clip(0, 255).astype(np.uint8),
    )

    # Run B1 SE-Gate v1.5 (Opt A)
    t_b1 = time.perf_counter()
    ev = build_se_evidence_maps(
        da3_depth,
        da3_conf,
        ext_arr,
        intr_arr,
        images_arr,
        vis_norm_mode="auto",
        auto_corr_floor=0.25,
        min_visible_score=0.6,
        min_vis_agree_ratio=0.55,
    )
    b1_ms = (time.perf_counter() - t_b1) * 1000.0
    np.savez_compressed(out_dir / "se_evidence.npz", **ev)

    vis_paths = save_tri_state_visualization(
        out_dir / "se_gate_visuals",
        images_arr,
        da3_depth,
        ev["confidence_rank"],
        ev["state"],
        image_names=names,
        max_views=n_views,
    )

    valid_tot = max(1, int(ev["valid"].sum()))
    counts = np.bincount(ev["state"].ravel(), minlength=len(SupportState))
    v3_halluc = ev["state"][3, 75:165, 100:220]
    halluc_rejected_pct = round(100.0 * (v3_halluc == SupportState.REJECTED).mean(), 2)

    # Verify B2 + C DMOS v1.5
    v_idx = 3
    rendered_d = torch.from_numpy(gt_arr[v_idx]).float().clamp_min(1e-3).requires_grad_(True)
    prior_d = torch.from_numpy(da3_depth[v_idx]).float()
    rgb_t = torch.from_numpy(images_arr[v_idx]).float()
    alpha_t = torch.from_numpy(alpha_arr[v_idx]).float()
    dmos = se_dgs_geometry_loss(
        rendered_d,
        prior_d,
        absolute_weights=torch.from_numpy(ev["absolute_weight"][v_idx]),
        non_rejected_mask=torch.from_numpy(ev["non_rejected_mask"][v_idx]),
        ordinal_target_mask=torch.from_numpy(ev["ordinal_target_mask"][v_idx]),
        confidence_rank=torch.from_numpy(ev["confidence_rank"][v_idx]),
        rendered_rgb=rgb_t,
        target_rgb=rgb_t,
        rendered_alpha=alpha_t,
        intrinsics=(fx, fy, cx, cy),
        eta=0.70,
        metric_strength=0.20,
        ordinal_strength=0.05,
        surface_strength=0.01,
        surface_alpha_threshold=0.0,
    )
    dmos.total.backward()
    grad_finite = bool(rendered_d.grad is not None and torch.isfinite(rendered_d.grad).all().item())

    # Export 3DGS .ply weights (1.0m radius circular boundary)
    def _export_ply(mask_3d: np.ndarray, ply_path: Path, stride: int = 2) -> int:
        pts_l, col_l = [], []
        for i in range(n_views):
            m = mask_3d[i].copy()
            sub = np.zeros_like(m, dtype=bool)
            sub[::stride, ::stride] = True
            m &= sub
            ys, xs = np.nonzero(m)
            if not len(ys):
                continue
            xyz = unproject_pixels(xs, ys, da3_depth[i, ys, xs], intr_arr[i], ext_arr[i])
            r_xy = np.hypot(xyz[:, 0], xyz[:, 1])
            in_cyl = (r_xy <= 1.08) & (xyz[:, 2] >= -0.05) & (xyz[:, 2] <= 1.0)
            pts_l.append(xyz[in_cyl])
            col_l.append(images_arr[i, ys[in_cyl], xs[in_cyl]])
        xyz_all = np.concatenate(pts_l, axis=0).astype(np.float32)
        rgb_all = np.concatenate(col_l, axis=0).astype(np.float32)
        n = len(xyz_all)
        c0 = 0.28209479177387814
        sh0 = ((rgb_all - 0.5) / c0).reshape(n, 1, 3).astype(np.float32)
        shN = np.zeros((n, 15, 3), dtype=np.float32)
        opacities = np.full((n, 1), 2.2, dtype=np.float32)
        scales = np.full((n, 3), math.log(0.007), dtype=np.float32)
        quats = np.zeros((n, 4), dtype=np.float32)
        quats[:, 0] = 1.0
        export_standard_3dgs_ply(ply_path, xyz_all, sh0, shN, opacities, scales, quats)
        return n

    purified_ply = out_dir / "demo_1m_radius_360_sedgs_v15.ply"
    unfiltered_ply = out_dir / "demo_1m_radius_360_unfiltered.ply"
    n_purified = _export_ply(ev["state"] == SupportState.CORROBORATED, purified_ply, stride=2)
    n_unfiltered = _export_ply(ev["valid"], unfiltered_ply, stride=2)

    manifest = {
        "demo_name": "SE-DGS v1.5 1m-Radius 360-Deg In-Place Scan Demo",
        "arena_radius_m": 1.0,
        "pivot_offset_m": pivot_radius,
        "num_views": n_views,
        "yaws_deg": yaws_deg,
        "exported_3dgs_weights": {
            "purified_ply": str(purified_ply),
            "num_gaussians": n_purified,
            "size_mb": round(purified_ply.stat().st_size / (1024 * 1024), 2),
            "sha256": hashlib.sha256(purified_ply.read_bytes()).hexdigest()[:16],
            "unfiltered_ply": str(unfiltered_ply),
            "unfiltered_gaussians": n_unfiltered,
        },
        "verification": {
            "b1_runtime_ms": round(b1_ms, 1),
            "corroborated_pct": round(100.0 * counts[SupportState.CORROBORATED] / valid_tot, 2),
            "unconfirmed_pct": round(100.0 * counts[SupportState.UNCONFIRMED] / valid_tot, 2),
            "rejected_pct": round(100.0 * counts[SupportState.REJECTED] / valid_tot, 2),
            "injected_hallucination_rejected_pct": halluc_rejected_pct,
            "dmos_loss_total": round(float(dmos.total.item()), 6),
            "autograd_finite": grad_finite,
            "tri_state_visuals_count": len(vis_paths),
            "total_seconds": round(time.perf_counter() - t0, 2),
        },
    }
    (out_dir / "pipeline_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))
    return manifest


if __name__ == "__main__":
    run_demo_360(Path("outputs/demo_1m_radius_360"))
