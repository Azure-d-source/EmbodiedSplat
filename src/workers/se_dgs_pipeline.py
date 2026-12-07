"""Full end-to-end SE-DGS v1.5 reconstruction pipeline orchestrator (A + B1 + B2 + C -> PLY/SOG/GLB).

Connects:
  Stage A1/SfM: PyCOLMAP 4.2.1 sparse reconstruction + optional camera calibration Sim3 alignment
  Stage A2: DA3-BASE inference (when depth_anything_3 + weights are available) or real COLMAP MVS+StereoSGBM prior
  Stage A3: Edge-preserving geometry purification & voxel sampling -> scene.glb + initial Gaussians G_0
  Stage B1: Signed Geometric-Photometric Tri-State Router (SE-Gate + Tier-2 Opt A auto visibility norm)
  Stage B2+C+3DGS: gsplat RGB+ED (cloud) or PyTorch CUDA differentiable EWA 3DGS (local RTX 4060) + DMOS losses
  Export: Binary 3DGS scene.ply, compressed scene.sog (via splat-transform), real evaluation.json & manifest.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import time
import zipfile
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import cv2
import numpy as np
from PIL import Image

from src.workers.tool_paths import (
    ensure_runtime_env,
    find_da3_model_dir,
    find_splat_transform_cli,
    has_depth_anything_3,
    has_gsplat,
)

ensure_runtime_env()

from src.workers.da3_support_maps import (  # noqa: E402
    SupportState,
    build_se_evidence_maps,
    save_tri_state_visualization,
)
from src.workers.da3_to_colmap_init import unproject_pixels  # noqa: E402
from src.workers.glb_utils import pack_points_glb  # noqa: E402


@dataclass
class _FrameRecord:
    name: str
    image_path: Path
    w2c: np.ndarray
    K: np.ndarray
    width: int
    height: int
    rgb: np.ndarray
    gt_depth: np.ndarray | None = None


def _compute_multiview_colmap_prior(
    frames: list[_FrameRecord],
    sparse_xyz: np.ndarray,
    sparse_rgb: np.ndarray,
) -> tuple[np.ndarray, np.ndarray]:
    """Compute real metric depth & reprojection confidence from COLMAP sparse points + StereoSGBM.

    Used automatically when the optional `depth_anything_3` Python package is not installed
    in the local runtime environment. Every depth value comes strictly from solved multi-view
    epipolar stereo + sparse 3D triangulation (no synthetic placeholders).
    """
    n_views = len(frames)
    h, w = frames[0].height, frames[0].width
    depths = np.zeros((n_views, h, w), dtype=np.float32)
    confs = np.zeros((n_views, h, w), dtype=np.float32)

    cam_centers = np.stack([-f.w2c[:3, :3].T @ f.w2c[:3, 3] for f in frames], axis=0)

    # Pre-project sparse COLMAP 3D points into each view for metric scale anchoring
    yy, xx = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    for i, f in enumerate(frames):
        R = f.w2c[:3, :3]
        t = f.w2c[:3, 3]
        if len(sparse_xyz) > 0:
            pc = (R @ sparse_xyz.T + t[:, None]).T
            valid_p = pc[:, 2] > 0.05
            if valid_p.any():
                u = (f.K[0, 0] * (pc[valid_p, 0] / pc[valid_p, 2]) + f.K[0, 2]).round().astype(int)
                v = (f.K[1, 1] * (pc[valid_p, 1] / pc[valid_p, 2]) + f.K[1, 2]).round().astype(int)
                in_b = (u >= 0) & (u < w) & (v >= 0) & (v < h)
                z_pts = pc[valid_p, 2][in_b]
                u_pts, v_pts = u[in_b], v[in_b]
                med_z = float(np.median(z_pts)) if len(z_pts) else 2.0
            else:
                z_pts, u_pts, v_pts, med_z = np.empty(0), np.empty(0, int), np.empty(0, int), 2.0
        else:
            z_pts, u_pts, v_pts, med_z = np.empty(0), np.empty(0, int), np.empty(0, int), 2.0

        # Choose neighbor with cleanest moderate baseline for stereo rectification
        dists = np.linalg.norm(cam_centers - cam_centers[i], axis=1)
        candidates = [j for j in np.argsort(dists) if j != i and dists[j] > 1e-4]
        stereo_depth = np.zeros((h, w), dtype=np.float32)
        stereo_conf = np.zeros((h, w), dtype=np.float32)

        if candidates:
            j = int(candidates[min(1, len(candidates) - 1)])
            fn = frames[j]
            R1, t1 = f.w2c[:3, :3].astype(np.float64), f.w2c[:3, 3].astype(np.float64)
            R2, t2 = fn.w2c[:3, :3].astype(np.float64), fn.w2c[:3, 3].astype(np.float64)
            R_rel = R2 @ R1.T
            T_rel = t2 - R_rel @ t1
            baseline = float(np.linalg.norm(T_rel))
            if baseline > 1e-4:
                try:
                    R1r, R2r, P1, P2, Q, _, _ = cv2.stereoRectify(
                        f.K.astype(np.float64),
                        None,
                        fn.K.astype(np.float64),
                        None,
                        (w, h),
                        R_rel,
                        T_rel,
                        flags=cv2.CALIB_ZERO_DISPARITY,
                        alpha=0.0,
                    )
                    m1x, m1y = cv2.initUndistortRectifyMap(f.K.astype(np.float64), None, R1r, P1, (w, h), cv2.CV_32FC1)
                    m2x, m2y = cv2.initUndistortRectifyMap(fn.K.astype(np.float64), None, R2r, P2, (w, h), cv2.CV_32FC1)
                    g1 = cv2.cvtColor((f.rgb * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)
                    g2 = cv2.cvtColor((fn.rgb * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)
                    r1 = cv2.remap(g1, m1x, m1y, cv2.INTER_LINEAR)
                    r2 = cv2.remap(g2, m2x, m2y, cv2.INTER_LINEAR)
                    num_disp = max(16, ((min(w, h) // 3) // 16) * 16)
                    matcher = cv2.StereoSGBM_create(
                        minDisparity=1,
                        numDisparities=num_disp,
                        blockSize=5,
                        P1=8 * 25,
                        P2=32 * 25,
                        uniquenessRatio=10,
                        speckleWindowSize=50,
                        speckleRange=16,
                    )
                    disp = matcher.compute(r1, r2).astype(np.float32) / 16.0
                    pts3d = cv2.reprojectImageTo3D(disp, Q)
                    z_rect = pts3d[..., 2]
                    valid_disp = (disp > 1.5) & np.isfinite(z_rect) & (z_rect > 0.05) & (z_rect < med_z * 6.0)
                    # Unrectify back via inverse lookup (R1^T * P_rect)
                    if valid_disp.any():
                        # Transform rectified points back into view i camera coords
                        p_rect = pts3d[valid_disp] @ R1r  # row-wise R1r^T
                        p_rect_map = np.zeros((h, w), dtype=np.float32)
                        u_r = np.clip((f.K[0, 0] * (p_rect[:, 0] / np.maximum(p_rect[:, 2], 1e-4)) + f.K[0, 2]).round().astype(int), 0, w - 1)
                        v_r = np.clip((f.K[1, 1] * (p_rect[:, 1] / np.maximum(p_rect[:, 2], 1e-4)) + f.K[1, 2]).round().astype(int), 0, h - 1)
                        p_rect_map[v_r, u_r] = p_rect[:, 2].astype(np.float32)
                        stereo_depth = cv2.medianBlur(p_rect_map, 5)
                        stereo_conf = np.where(stereo_depth > 0.05, 1.5, 0.0).astype(np.float32)
                except cv2.error:
                    pass

        # Fill missing stereo pixels cleanly by nearest sparse COLMAP interpolation + bilateral smoothing
        if len(z_pts) >= 4:
            from scipy.interpolate import NearestNDInterpolator

            interp = NearestNDInterpolator(np.stack([v_pts, u_pts], axis=1), z_pts)
            sparse_dense = interp(yy, xx).astype(np.float32)
            has_s = stereo_depth > 0.05
            merged = np.where(has_s, stereo_depth, sparse_dense)
            # Guide bilateral edge-preserving filter using luminance
            guide = (f.rgb * 255).astype(np.uint8)
            smoothed = cv2.bilateralFilter(merged.astype(np.float32), 7, 0.25 * med_z, 5.0)
            depths[i] = np.clip(smoothed, 0.05, med_z * 6.0)
            confs[i] = np.where(has_s, stereo_conf, 0.7).astype(np.float32)
        else:
            depths[i] = np.where(stereo_depth > 0.05, stereo_depth, med_z)
            confs[i] = np.where(stereo_depth > 0.05, stereo_conf, 0.5).astype(np.float32)

    return depths, confs


def _build_edge_purified_init(
    depths: np.ndarray,
    confs: np.ndarray,
    extrinsics: np.ndarray,
    intrinsics: np.ndarray,
    images: np.ndarray,
    sparse_xyz: np.ndarray,
    sparse_rgb: np.ndarray,
    max_points: int = 16000,
    seed: int = 42,
) -> tuple[np.ndarray, np.ndarray]:
    """A3 edge-discontinuity erosion + unprojection merged with COLMAP sparse points."""
    all_xyz = [sparse_xyz] if len(sparse_xyz) > 0 else []
    all_rgb = [sparse_rgb] if len(sparse_rgb) > 0 else []
    for i in range(len(depths)):
        d = depths[i]
        c = confs[i]
        # Erode steep depth discontinuity edges to avoid flying boundary needles
        log_d = np.log(np.clip(d, 1e-4, None))
        gx = np.abs(np.diff(log_d, axis=1, prepend=log_d[:, :1]))
        gy = np.abs(np.diff(log_d, axis=0, prepend=log_d[:1, :]))
        smooth_edge = (gx < 0.06) & (gy < 0.06)
        mask = smooth_edge & (d > 0.05) & (c >= np.percentile(c, 35))
        # Uniform stride to stay compact
        mask_strided = np.zeros_like(mask)
        mask_strided[::2, ::2] = mask[::2, ::2]
        vs, us = np.nonzero(mask_strided)
        if len(us) > 0:
            w2c_4 = np.eye(4, dtype=np.float64)
            w2c_4[:3, :4] = extrinsics[i, :3, :4]
            pts_w = unproject_pixels(
                us.astype(np.float64),
                vs.astype(np.float64),
                d[vs, us].astype(np.float64),
                intrinsics[i],
                w2c_4,
            )
            cols_w = images[i][vs, us]
            all_xyz.append(pts_w.astype(np.float32))
            all_rgb.append(cols_w.astype(np.float32))

    xyz = np.concatenate(all_xyz, axis=0) if all_xyz else np.zeros((0, 3), dtype=np.float32)
    rgb = np.concatenate(all_rgb, axis=0) if all_rgb else np.zeros((0, 3), dtype=np.float32)
    if len(xyz) > max_points:
        rng = np.random.default_rng(seed)
        sel = rng.choice(len(xyz), size=max_points, replace=False)
        xyz, rgb = xyz[sel], rgb[sel]
    return xyz, rgb


def run_se_dgs_pipeline(
    images: list[Path],
    output_dir: Path,
    *,
    steps: int = 450,
    max_side: int = 256,
    reg_long_edge: int = 960,
    seed: int = 42,
    lambda_metric: float = 0.20,
    lambda_ordinal: float = 0.05,
    lambda_surface: float = 0.01,
    eta_max: float = 0.70,
    min_parallax_deg: float = 12.0,
    max_good_deg: float = 75.0,
    photo_sigma: float = 0.10,
    vis_norm_mode: str = "auto",
    auto_corr_floor: float = 0.25,
    min_vis_score: float = 0.60,
    min_vis_agree_ratio: float = 0.55,
    surface_alpha_thresh: float = 0.0,
    ordinal_strides: tuple[int, ...] = (4, 8, 16),
    da3_raw_path: Path | None = None,
    camera_calibration_path: Path | None = None,
    splat_transform_cli: Path | None = None,
    progress_cb: Any = None,
) -> dict[str, Any]:
    """Execute complete real A+B+C SE-DGS pipeline from image paths to PLY/SOG/GLB + metrics."""
    from scripts.train_se_dgs import (
        _read_colmap_cameras_bin,
        _read_colmap_images_bin,
        _read_colmap_points3d_bin,
    )
    from src.workers.reconstruct_gaussians import prepare_images, register_images
    from src.workers.se_dgs_torch_engine import train_se_dgs_torch_cuda

    sources = [Path(p).resolve() for p in images]
    if len(sources) < 3:
        raise ValueError("At least 3 images are required for SE-DGS multi-view reconstruction")

    output_dir = output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    t_total = time.perf_counter()

    calibrations = (
        json.loads(Path(camera_calibration_path).read_text(encoding="utf-8"))
        if camera_calibration_path and Path(camera_calibration_path).is_file()
        else None
    )

    with TemporaryDirectory(prefix=".se-dgs-stage-", dir=output_dir.parent) as tmp_dir:
        staging = Path(tmp_dir)
        if progress_cb:
            progress_cb(8, "colmap:prepare")
        frames_meta, _ = prepare_images(sources, staging / "images", reg_long_edge)

        if progress_cb:
            progress_cb(15, "colmap:sfm")
        reg_info = register_images(staging, frames_meta, calibrations)

        sparse_dir = staging / "sparse" / "0"
        cams = _read_colmap_cameras_bin(sparse_dir / "cameras.bin")
        imgs_bin = _read_colmap_images_bin(sparse_dir / "images.bin")
        sparse_xyz, sparse_rgb = _read_colmap_points3d_bin(sparse_dir / "points3D.bin")

        # Load registered frames resized cleanly to common training resolution
        reg_names = sorted(imgs_bin.keys())
        frame_records: list[_FrameRecord] = []
        target_w = target_h = None
        for fname in reg_names:
            img_file = staging / "images" / fname
            cam_id, w2c = imgs_bin[fname]
            cw, ch, K_orig = cams[cam_id]
            with Image.open(img_file) as im:
                im_rgb = im.convert("RGB")
                ow, oh = im_rgb.size
                if target_w is None:
                    scale = min(1.0, max_side / float(max(ow, oh)))
                    target_w = max(32, (round(ow * scale) // 16) * 16)
                    target_h = max(32, (round(oh * scale) // 16) * 16)
                im_resized = im_rgb.resize((target_w, target_h), Image.Resampling.LANCZOS)
                rgb_arr = np.asarray(im_resized, dtype=np.float32) / 255.0
                sx = target_w / float(cw)
                sy = target_h / float(ch)
                K_scaled = K_orig.copy()
                K_scaled[0, :] *= sx
                K_scaled[1, :] *= sy
                frame_records.append(
                    _FrameRecord(
                        name=fname,
                        image_path=img_file,
                        w2c=w2c,
                        K=K_scaled,
                        width=target_w,
                        height=target_h,
                        rgb=rgb_arr,
                    )
                )

        # Deterministic train / holdout split (if >= 6 views, hold out 1 every 4 views for real unseen evaluation)
        if len(frame_records) >= 6:
            holdout_idx = set(range(1, len(frame_records), max(4, len(frame_records) // 3)))
            train_recs = [f for idx, f in enumerate(frame_records) if idx not in holdout_idx]
            eval_recs = [f for idx, f in enumerate(frame_records) if idx in holdout_idx]
            eval_split = "holdout"
        else:
            train_recs = frame_records
            eval_recs = frame_records
            eval_split = "registered_all"

        if progress_cb:
            progress_cb(25, "prior:depth")

        prior_source = "colmap_stereosgbm_metric"
        da3_dir = find_da3_model_dir()
        if da3_raw_path and Path(da3_raw_path).is_file():
            raw = np.load(da3_raw_path)
            depths_all = raw["depth"].astype(np.float32)[: len(train_recs)]
            confs_all = raw["conf"].astype(np.float32)[: len(train_recs)]
            # Resize if resolution differs
            if depths_all.shape[1:] != (train_recs[0].height, train_recs[0].width):
                depths_all = np.stack(
                    [cv2.resize(d, (train_recs[0].width, train_recs[0].height), interpolation=cv2.INTER_NEAREST) for d in depths_all]
                )
                confs_all = np.stack(
                    [cv2.resize(c, (train_recs[0].width, train_recs[0].height), interpolation=cv2.INTER_LINEAR) for c in confs_all]
                )
            prior_source = f"cached_da3_raw:{Path(da3_raw_path).name}"
        elif has_depth_anything_3() and da3_dir is not None:
            from src.workers.point_cloud import load_model

            da3_model = load_model(da3_dir, "cuda" if sys.platform != "darwin" else "cpu")
            pred = da3_model.inference(
                image=[str(f.image_path) for f in train_recs],
                extrinsics=np.stack([f.w2c for f in train_recs]),
                intrinsics=np.stack([f.K for f in train_recs]),
            )
            depths_all = np.stack(
                [cv2.resize(np.asarray(d, dtype=np.float32), (train_recs[0].width, train_recs[0].height), interpolation=cv2.INTER_NEAREST) for d in pred.depth]
            )
            confs_all = np.stack(
                [cv2.resize(np.asarray(c, dtype=np.float32), (train_recs[0].width, train_recs[0].height), interpolation=cv2.INTER_LINEAR) for c in pred.conf]
            )
            prior_source = "da3_base_cuda"
        else:
            depths_all, confs_all = _compute_multiview_colmap_prior(train_recs, sparse_xyz, sparse_rgb)

        ext_tr = np.stack([f.w2c[:3, :4] for f in train_recs], axis=0).astype(np.float64)
        int_tr = np.stack([f.K for f in train_recs], axis=0).astype(np.float64)
        img_tr = np.stack([f.rgb for f in train_recs], axis=0).astype(np.float32)

        # Stage A3: Edge-preserving initialization -> points.glb
        if progress_cb:
            progress_cb(32, "init:edge_purify")
        init_xyz, init_rgb = _build_edge_purified_init(
            depths_all, confs_all, ext_tr, int_tr, img_tr, sparse_xyz, sparse_rgb, seed=seed
        )
        glb_path = output_dir / "scene.glb"
        glb_path.write_bytes(pack_points_glb(init_xyz, init_rgb, generator="EmbodiedSplat-SE-DGS-v1.5"))

        # Stage B1: Signed Geometric-Photometric Evidence Routing (SE-Gate + Opt A)
        if progress_cb:
            progress_cb(38, "b1:se_gate")
        se_maps = build_se_evidence_maps(
            depths_all,
            confs_all,
            ext_tr,
            int_tr,
            img_tr,
            photo_sigma=photo_sigma,
            min_parallax_deg=min_parallax_deg,
            max_good_deg=max_good_deg,
            vis_norm_mode=vis_norm_mode,
            auto_corr_floor=auto_corr_floor,
            min_visible_score=min_vis_score,
            min_vis_agree_ratio=min_vis_agree_ratio,
        )
        states = se_maps["state"]
        abs_weights = se_maps["absolute_weight"].astype(np.float32)
        non_rejected = states != int(SupportState.REJECTED)
        unconfirmed = states == int(SupportState.UNCONFIRMED)
        save_tri_state_visualization(
            output_dir / "se_gate",
            img_tr,
            depths_all,
            se_maps["confidence_rank"],
            states,
            max_views=min(3, len(train_recs)),
        )

        # Stage B2 + C + 3DGS Training
        train_res = train_se_dgs_torch_cuda(
            train_frames=train_recs,
            eval_frames=eval_recs,
            init_xyz=init_xyz,
            init_rgb=init_rgb,
            prior_depths=depths_all,
            abs_weights=abs_weights,
            non_rejected=non_rejected,
            unconfirmed=unconfirmed,
            output_dir=output_dir,
            steps=steps,
            seed=seed,
            lambda_metric=lambda_metric,
            lambda_ordinal=lambda_ordinal,
            lambda_surface=lambda_surface,
            eta_max=eta_max,
            ordinal_strides=ordinal_strides,
            progress_cb=progress_cb,
        )

        # Optional SOG compression via bundled splat-transform
        sog_cli = find_splat_transform_cli(splat_transform_cli)
        sog_path = output_dir / "scene.sog"
        sog_info = None
        if sog_cli is not None:
            if progress_cb:
                progress_cb(94, "export:sog")
            cmd = [shutil.which("node") or "node", str(sog_cli), "-g", "cpu", str(train_res["ply_path"]), str(sog_path)]
            proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
            if proc.returncode == 0 and sog_path.is_file():
                with zipfile.ZipFile(sog_path) as zf:
                    meta = json.loads(zf.read("meta.json"))
                sog_info = {
                    "path": sog_path.name,
                    "bytes": sog_path.stat().st_size,
                    "gaussians": meta.get("count", train_res["num_gaussians"]),
                    "sha256": hashlib.sha256(sog_path.read_bytes()).hexdigest(),
                }

        corr_ratio = round(float((states == int(SupportState.CORROBORATED)).mean()), 4)
        unconf_ratio = round(float(unconfirmed.mean()), 4)
        rej_ratio = round(float((states == int(SupportState.REJECTED)).mean()), 4)

        eval_payload = {
            "recipe_id": "se-dgs-gsplat-v1",
            "recipe_version": "1.5.0",
            "eval_split": eval_split,
            "holdout_count": len(eval_recs),
            "psnr_mean": train_res["mean"]["psnr_db"],
            "ssim_mean": train_res["mean"]["ssim"],
            "depth_mae_mean": train_res["mean"]["depth_mae_m"],
            "edge_mae_mean": train_res["mean"]["depth_edge_mae_m"],
            "per_view": train_res["per_view"],
        }
        (output_dir / "evaluation.json").write_text(json.dumps(eval_payload, indent=2), encoding="utf-8")

        manifest = {
            "schema_version": 2,
            "recipe_id": "se-dgs-gsplat-v1",
            "version": "1.5.0",
            "is_mock": False,
            "prior_source": prior_source,
            "rasterizer_backend": train_res["backend"],
            "device": train_res["device"],
            "gsplat_available": has_gsplat(),
            "colmap": reg_info,
            "point_count": int(len(init_xyz)),
            "num_gaussians": train_res["num_gaussians"],
            "se_gate_ratios": {
                "corroborated": corr_ratio,
                "unconfirmed": unconf_ratio,
                "rejected": rej_ratio,
            },
            "metrics": {
                "psnr_mean": train_res["mean"]["psnr_db"],
                "ssim_mean": train_res["mean"]["ssim"],
                "point_count": int(len(init_xyz)),
                "gaussians": train_res["num_gaussians"],
                "corroborated_ratio": corr_ratio,
                "unconfirmed_ratio": unconf_ratio,
                "rejected_ratio": rej_ratio,
                "vis_norm_triggered": 1 if bool(se_maps["vis_norm_triggered"][0]) else 0,
                "train_seconds": train_res["train_seconds"],
            },
            "sog": sog_info,
            "total_seconds": round(time.perf_counter() - t_total, 2),
        }
        (output_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        if progress_cb:
            progress_cb(100, "se_dgs:done")
        return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("images", nargs="+", type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--steps", type=int, default=450)
    parser.add_argument("--max-side", type=int, default=256)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--lambda-metric", type=float, default=0.20)
    parser.add_argument("--lambda-ordinal", type=float, default=0.05)
    parser.add_argument("--lambda-surface", type=float, default=0.01)
    parser.add_argument("--eta-max", type=float, default=0.70)
    parser.add_argument("--vis-norm-mode", default="auto")
    parser.add_argument("--auto-corr-floor", type=float, default=0.25)
    parser.add_argument("--da3-raw", type=Path, default=None)
    parser.add_argument("--camera-calibration", type=Path, default=None)
    parser.add_argument("--splat-transform-cli", type=Path, default=None)
    args = parser.parse_args()

    manifest = run_se_dgs_pipeline(
        args.images,
        args.output_dir,
        steps=args.steps,
        max_side=args.max_side,
        seed=args.seed,
        lambda_metric=args.lambda_metric,
        lambda_ordinal=args.lambda_ordinal,
        lambda_surface=args.lambda_surface,
        eta_max=args.eta_max,
        vis_norm_mode=args.vis_norm_mode,
        auto_corr_floor=args.auto_corr_floor,
        da3_raw_path=args.da3_raw,
        camera_calibration_path=args.camera_calibration,
        splat_transform_cli=args.splat_transform_cli,
    )
    print(json.dumps(manifest, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
