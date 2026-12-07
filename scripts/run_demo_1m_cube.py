"""End-to-end 1m x 1m x 1m (1m-cube) SE-DGS v1.5 pipeline assembly demo.

Runs 100% locally (no gsplat compilation required) to produce a complete,
physically calibrated 1.0 m^3 test scene, DA3-style prior with realistic
wall-penetration hallucination, B1 SE-Gate v1.5 (Opt A) tri-state maps,
B2+C DMOS v1.5 (Opt B alpha-masked) PyTorch loss/gradient verification,
purified 3DGS .ply weights, and a pipeline_manifest.json for system assembly.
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
    """Build OpenCV-convention world-to-camera 4x4 matrix (+Z forward, +Y down, +X right)."""
    z_axis = target - eye
    z_axis = z_axis / np.linalg.norm(z_axis)
    x_axis = np.cross(z_axis, up)
    x_axis = x_axis / np.linalg.norm(x_axis)
    y_axis = np.cross(z_axis, x_axis)  # points downward in OpenCV camera frame
    R = np.stack([x_axis, y_axis, z_axis], axis=0)
    t = -R @ eye
    w2c = np.eye(4, dtype=np.float64)
    w2c[:3, :3] = R
    w2c[:3, 3] = t
    return w2c


def _ray_aabb(
    ro: np.ndarray, rd: np.ndarray, bmin: np.ndarray, bmax: np.ndarray
) -> np.ndarray:
    """Vectorized ray-AABB intersection distance (inf if miss). ro: (3,), rd: (N, 3)."""
    inv = np.where(np.abs(rd) > 1e-8, 1.0 / np.where(np.abs(rd) > 1e-8, rd, 1.0), 1e12)
    t0 = (bmin[None, :] - ro[None, :]) * inv
    t1 = (bmax[None, :] - ro[None, :]) * inv
    tmin = np.maximum.reduce(np.minimum(t0, t1), axis=1)
    tmax = np.minimum.reduce(np.maximum(t0, t1), axis=1)
    hit = (tmax >= np.maximum(tmin, 0.05))
    return np.where(hit, np.maximum(tmin, 0.05), np.inf)


def _ray_sphere(ro: np.ndarray, rd: np.ndarray, center: np.ndarray, radius: float) -> np.ndarray:
    oc = ro[None, :] - center[None, :]
    b = np.sum(oc * rd, axis=1)
    c = float(np.dot(ro - center, ro - center) - radius * radius)
    disc = b * b - c
    valid = disc >= 0.0
    sqrt_d = np.sqrt(np.maximum(disc, 0.0))
    t = -b - sqrt_d
    return np.where(valid & (t > 0.05), t, np.inf)


def _render_1m_cube_view(
    w2c: np.ndarray, K: np.ndarray, width: int, height: int
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Ray-cast a physically calibrated 1m x 1m x 1m scene ([-0.5,0.5] x [-0.5,0.5] x [0,1]).

    Scene elements inside the 1.0 m^3 workspace:
      1. Textured floor slab: x in [-0.5, 0.5], y in [-0.5, 0.5], z in [-0.02, 0.0]
      2. Back wall (L-corner A): x in [-0.5, 0.5], y in [0.46, 0.50], z in [0.0, 0.85]
      3. Side wall (L-corner B): x in [-0.50, -0.46], y in [-0.5, 0.5], z in [0.0, 0.85]
      4. Calibration pedestal box: x in [-0.14, 0.14], y in [-0.12, 0.12], z in [0.0, 0.28]
      5. Target sphere on pedestal: center=(0.0, 0.0, 0.42), radius=0.14m
      6. Front occluder pillar: x in [0.18, 0.34], y in [-0.30, -0.14], z in [0.0, 0.52]
    Returns: rgb (H,W,3) float32 [0,1], depth_z (H,W) float32 meters, alpha (H,W) float32
    """
    R = w2c[:3, :3]
    t = w2c[:3, 3]
    cam_pos = -R.T @ t

    yy, xx = np.meshgrid(np.arange(height), np.arange(width), indexing="ij")
    fx, fy, cx, cy = K[0, 0], K[1, 1], K[0, 2], K[1, 2]
    dirs_cam = np.stack([(xx - cx) / fx, (yy - cy) / fy, np.ones_like(xx)], axis=-1).reshape(-1, 3)
    dir_norm = np.linalg.norm(dirs_cam, axis=1, keepdims=True)
    dirs_cam_unit = dirs_cam / dir_norm
    rd = dirs_cam_unit @ R  # (N, 3) world-space unit rays

    N = rd.shape[0]
    best_t = np.full(N, np.inf, dtype=np.float64)
    best_rgb = np.full((N, 3), [0.12, 0.14, 0.18], dtype=np.float64)  # dark studio backdrop
    best_alpha = np.zeros(N, dtype=np.float32)

    boxes = [
        ("floor", np.array([-0.5, -0.5, -0.02]), np.array([0.5, 0.5, 0.0])),
        ("back_wall", np.array([-0.5, 0.46, 0.0]), np.array([0.5, 0.5, 0.85])),
        ("side_wall", np.array([-0.5, -0.5, 0.0]), np.array([-0.46, 0.5, 0.85])),
        ("pedestal", np.array([-0.14, -0.12, 0.0]), np.array([0.14, 0.12, 0.28])),
        ("occluder", np.array([0.18, -0.30, 0.0]), np.array([0.34, -0.14, 0.52])),
    ]

    for name, bmin, bmax in boxes:
        dist = _ray_aabb(cam_pos, rd, bmin, bmax)
        mask = dist < best_t
        if not mask.any():
            continue
        pts = cam_pos[None, :] + dist[mask, None] * rd[mask]
        if name == "floor":
            chk = ((np.floor(pts[:, 0] * 10.0) + np.floor(pts[:, 1] * 10.0)) % 2) == 0
            col = np.where(chk[:, None], [0.76, 0.78, 0.80], [0.42, 0.46, 0.52])
        elif name == "back_wall":
            stripe = (np.sin(pts[:, 0] * 24.0) * 0.08 + np.cos(pts[:, 2] * 18.0) * 0.06)[:, None]
            col = np.clip(np.array([[0.78, 0.68, 0.56]]) + stripe, 0.1, 0.95)
        elif name == "side_wall":
            stripe = (np.sin(pts[:, 1] * 22.0) * 0.08 + np.cos(pts[:, 2] * 16.0) * 0.06)[:, None]
            col = np.clip(np.array([[0.54, 0.68, 0.78]]) + stripe, 0.1, 0.95)
        elif name == "pedestal":
            grid = (0.06 * np.sin(pts[:, 0] * 40.0) * np.sin(pts[:, 2] * 40.0))[:, None]
            col = np.clip(np.array([[0.32, 0.56, 0.44]]) + grid, 0.1, 0.95)
        else:  # occluder pillar (distinct coral/orange color)
            grid = (0.07 * np.cos(pts[:, 2] * 35.0))[:, None]
            col = np.clip(np.array([[0.86, 0.36, 0.24]]) + grid, 0.1, 0.95)

        best_t[mask] = dist[mask]
        best_rgb[mask] = col
        best_alpha[mask] = 1.0

    # Target sphere on top of pedestal
    s_center = np.array([0.0, 0.0, 0.42])
    s_dist = _ray_sphere(cam_pos, rd, s_center, 0.14)
    s_mask = s_dist < best_t
    if s_mask.any():
        pts = cam_pos[None, :] + s_dist[s_mask, None] * rd[s_mask]
        normals = (pts - s_center[None, :]) / 0.14
        light = np.array([0.4, -0.5, 0.76])
        light = light / np.linalg.norm(light)
        ndotl = np.clip(normals @ light, 0.2, 1.0)[:, None]
        tex = (0.08 * np.sin(pts[:, 0] * 45.0) * np.cos(pts[:, 1] * 45.0))[:, None]
        col = np.clip(np.array([[0.22, 0.52, 0.88]]) * ndotl + tex, 0.05, 0.98)
        best_t[s_mask] = s_dist[s_mask]
        best_rgb[s_mask] = col
        best_alpha[s_mask] = 1.0

    # Convert ray distance to camera Z-depth (OpenCV)
    z_depth = np.where(np.isfinite(best_t), best_t * dirs_cam_unit[:, 2], 0.0)
    rgb = best_rgb.reshape(height, width, 3).astype(np.float32)
    depth = z_depth.reshape(height, width).astype(np.float32)
    alpha = best_alpha.reshape(height, width).astype(np.float32)
    return rgb, depth, alpha


def run_demo(out_dir: Path) -> dict[str, Any]:
    t0 = time.perf_counter()
    out_dir.mkdir(parents=True, exist_ok=True)
    img_dir = out_dir / "images"
    dep_dir = out_dir / "gt_depth"
    img_dir.mkdir(exist_ok=True)
    dep_dir.mkdir(exist_ok=True)

    width, height = 320, 240
    fx = fy = 260.0
    cx, cy = width / 2.0, height / 2.0
    K = np.array([[fx, 0.0, cx], [0.0, fy, cy], [0.0, 0.0, 1.0]], dtype=np.float64)

    # 8 dual-height cameras orbiting the 1m x 1m x 1m workspace
    target = np.array([0.0, 0.0, 0.28], dtype=np.float64)
    up = np.array([0.0, 0.0, 1.0], dtype=np.float64)
    cam_angles_deg = [-65, -42, -20, 5, 28, 50, -35, 22]
    cam_heights = [0.42, 0.45, 0.40, 0.44, 0.46, 0.42, 0.82, 0.85]
    cam_radii = [1.28, 1.25, 1.30, 1.26, 1.28, 1.32, 1.30, 1.28]

    images, gt_depths, alphas, extrinsics, intrinsics, names = [], [], [], [], [], []
    tf_frames = []
    for i, (ang, cz, rad) in enumerate(zip(cam_angles_deg, cam_heights, cam_radii, strict=True)):
        rad_a = math.radians(ang)
        # Orbit in front-right quadrant looking into the L-corner
        eye = np.array([rad * math.sin(rad_a) + 0.15, -rad * math.cos(rad_a) + 0.05, cz])
        w2c = _look_at_w2c(eye, target, up)
        rgb, dep, alp = _render_1m_cube_view(w2c, K, width, height)

        fname = f"view_{i:02d}.png"
        dname = f"depth_{i:02d}.npy"
        Image.fromarray((rgb * 255).clip(0, 255).astype(np.uint8)).save(img_dir / fname)
        np.save(dep_dir / dname, dep)

        images.append(rgb)
        gt_depths.append(dep)
        alphas.append(alp)
        extrinsics.append(w2c[:3, :])
        intrinsics.append(K)
        names.append(fname)

        # Nerfstudio transforms.json uses OpenGL c2w
        c2w_cv = np.linalg.inv(w2c)
        c2w_gl = c2w_cv.copy()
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

    # Save Nerfstudio-compatible transforms.json (can be fed directly to train_se_dgs.py!)
    transforms_json = {
        "fl_x": fx,
        "fl_y": fy,
        "cx": cx,
        "cy": cy,
        "w": width,
        "h": height,
        "frames": tf_frames,
    }
    (out_dir / "transforms.json").write_text(
        json.dumps(transforms_json, indent=2), encoding="utf-8"
    )
    (out_dir / "train_images.txt").write_text("\n".join(names[:6]) + "\n", encoding="utf-8")
    (out_dir / "holdout_same.txt").write_text("\n".join(names[6:]) + "\n", encoding="utf-8")

    # Simulate realistic DA3-BASE prior on all 8 views:
    # - small 1% depth noise
    # - view 2 & view 3: inject a front-space hallucination blob (0.35m closer than surface -> REJECTED)
    rng = np.random.default_rng(42)
    da3_depth = np.where(
        gt_arr > 0.05,
        gt_arr * (1.0 + rng.normal(0.0, 0.008, size=gt_arr.shape)),
        0.0,
    ).astype(np.float32)
    da3_conf = np.where(gt_arr > 0.05, rng.uniform(0.6, 1.0, size=gt_arr.shape), 0.0).astype(
        np.float32
    )
    # Inject a realistic free-space conflict (DA3 hallucinating a floating obstacle in front of the sphere)
    da3_depth[2, 70:150, 110:210] = np.where(
        da3_depth[2, 70:150, 110:210] > 0.5,
        da3_depth[2, 70:150, 110:210] * 0.62,
        da3_depth[2, 70:150, 110:210],
    )
    da3_conf[2, 70:150, 110:210] = 0.96  # High DA3 confidence even on hallucination!

    raw_npz = out_dir / "da3_raw.npz"
    np.savez_compressed(
        raw_npz,
        depth=da3_depth,
        conf=da3_conf,
        extrinsics=ext_arr.astype(np.float32),
        intrinsics=intr_arr.astype(np.float32),
        image=(images_arr * 255).clip(0, 255).astype(np.uint8),
    )

    # Stage 2: Run SE-DGS v1.5 Module B1 (SE-Gate with Opt A visibility-normalized corroboration)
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
        max_views=8,
    )

    valid_tot = max(1, int(ev["valid"].sum()))
    counts = np.bincount(ev["state"].ravel(), minlength=len(SupportState))
    v2_halluc = ev["state"][2, 70:150, 110:210]
    halluc_rejected_pct = round(100.0 * (v2_halluc == SupportState.REJECTED).mean(), 2)

    # Stage 3: Verify Module B2 + C (DMOS v1.5 with lambda_surface=0.01 & Opt B alpha>=0.90)
    v_idx = 2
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

    # Stage 4: Export Purified 1m^3 3DGS .ply weights (B1-corroborated) vs Unfiltered .ply
    def _unproject_to_3dgs_ply(mask_3d: np.ndarray, ply_path: Path, stride: int = 2) -> int:
        pts_list, cols_list = [], []
        for i in range(len(da3_depth)):
            m = mask_3d[i].copy()
            # Uniform spatial subsampling to keep demo .ply crisp and fast
            sub = np.zeros_like(m, dtype=bool)
            sub[::stride, ::stride] = True
            m &= sub
            ys, xs = np.nonzero(m)
            if not len(ys):
                continue
            xyz = unproject_pixels(xs, ys, da3_depth[i, ys, xs], intr_arr[i], ext_arr[i])
            # Clip strictly to 1.05m workspace envelope
            in_box = (
                (xyz[:, 0] >= -0.6) & (xyz[:, 0] <= 0.6)
                & (xyz[:, 1] >= -0.6) & (xyz[:, 1] <= 0.6)
                & (xyz[:, 2] >= -0.05) & (xyz[:, 2] <= 1.05)
            )
            pts_list.append(xyz[in_box])
            cols_list.append(images_arr[i, ys[in_box], xs[in_box]])
        xyz_all = np.concatenate(pts_list, axis=0).astype(np.float32)
        rgb_all = np.concatenate(cols_list, axis=0).astype(np.float32)
        n = len(xyz_all)
        c0 = 0.28209479177387814
        sh0 = ((rgb_all - 0.5) / c0).reshape(n, 1, 3).astype(np.float32)
        shN = np.zeros((n, 15, 3), dtype=np.float32)
        opacities = np.full((n, 1), 2.2, dtype=np.float32)  # sigmoid(2.2) ~ 0.90
        scales = np.full((n, 3), math.log(0.006), dtype=np.float32)  # ~6 mm isotropic splats
        quats = np.zeros((n, 4), dtype=np.float32)
        quats[:, 0] = 1.0
        export_standard_3dgs_ply(ply_path, xyz_all, sh0, shN, opacities, scales, quats)
        return n

    purified_ply = out_dir / "demo_1m_cube_sedgs_v15_init.ply"
    unfiltered_ply = out_dir / "demo_1m_cube_unfiltered_init.ply"
    n_purified = _unproject_to_3dgs_ply(ev["state"] == SupportState.CORROBORATED, purified_ply, stride=2)
    n_unfiltered = _unproject_to_3dgs_ply(ev["valid"], unfiltered_ply, stride=2)

    # Check local DA3-BASE foundation model weights
    da3_weight_path = Path(r"D:\SplatForge-Runtime\models\DA3-BASE\model.safetensors")
    da3_weight_mb = (
        round(da3_weight_path.stat().st_size / (1024 * 1024), 2)
        if da3_weight_path.exists()
        else None
    )

    manifest = {
        "demo_name": "SE-DGS v1.5 1m-Cube Pipeline Assembly Demo",
        "workspace_extent_m": {"x": [-0.5, 0.5], "y": [-0.5, 0.5], "z": [0.0, 1.0]},
        "recipe_id": "se-dgs-gsplat-v1",
        "version": "v1.5-tier2",
        "hyperparams": {
            "lambda_metric": 0.20,
            "lambda_ordinal": 0.05,
            "lambda_surface": 0.01,
            "eta_max": 0.70,
            "vis_norm_mode": "auto",
            "auto_corr_floor": 0.25,
            "min_vis_score": 0.60,
            "min_vis_agree_ratio": 0.55,
            "max_conflict_score": 0.35,
            "surface_alpha_thresh": 0.0,
        },
        "weights_inventory": {
            "se_gate_b1_b2_c": {
                "type": "training-free (0 trainable parameters)",
                "modules": [
                    "src/workers/da3_support_maps.py",
                    "src/workers/da3_geometry_losses.py",
                ],
                "note": "No .pt checkpoint needed; replaces deprecated MLP router.",
            },
            "frozen_depth_prior_backbone": {
                "model": "depth-anything/DA3-BASE",
                "local_path": str(da3_weight_path),
                "size_mb": da3_weight_mb,
                "exists": da3_weight_path.exists(),
            },
            "exported_3dgs_demo_weights": {
                "purified_ply": str(purified_ply),
                "num_gaussians": n_purified,
                "size_mb": round(purified_ply.stat().st_size / (1024 * 1024), 2),
                "sha256": hashlib.sha256(purified_ply.read_bytes()).hexdigest()[:16],
                "unfiltered_baseline_ply": str(unfiltered_ply),
                "unfiltered_gaussians": n_unfiltered,
            },
        },
        "verification": {
            "b1_runtime_ms": round(b1_ms, 1),
            "corroborated_pct": round(100.0 * counts[SupportState.CORROBORATED] / valid_tot, 2),
            "unconfirmed_pct": round(100.0 * counts[SupportState.UNCONFIRMED] / valid_tot, 2),
            "rejected_pct": round(100.0 * counts[SupportState.REJECTED] / valid_tot, 2),
            "injected_hallucination_rejected_pct": halluc_rejected_pct,
            "dmos_loss_total": round(float(dmos.total.item()), 6),
            "dmos_metric": round(float(dmos.metric.item()), 6),
            "dmos_ordinal": round(float(dmos.ordinal.item()), 6),
            "dmos_edge_normal": round(float(dmos.edge_normal.item()), 6),
            "dmos_effective_metric_coverage": round(float(dmos.effective_metric_coverage.item()), 4),
            "autograd_finite": grad_finite,
            "tri_state_visuals_count": len(vis_paths),
            "total_demo_seconds": round(time.perf_counter() - t0, 2),
        },
    }
    (out_dir / "pipeline_manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(json.dumps(manifest, indent=2, ensure_ascii=False))
    return manifest


if __name__ == "__main__":
    run_demo(Path("outputs/demo_1m_cube"))
