"""Pure-PyTorch CUDA differentiable tile-based 3DGS (RGB+ED) rasterizer & SE-DGS trainer.

Provides real GPU-accelerated 3D Gaussian optimization and RGB+Expected-Depth rendering
when the compiled `gsplat` CUDA extension is unavailable (e.g. Windows RTX 4060 without NVCC),
using the exact same B1 SE-Gate, B2 Online Annealing, and C DMOS losses.
"""

from __future__ import annotations

import csv
import hashlib
import math
import time
from pathlib import Path
from typing import Any

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from src.workers.da3_geometry_losses import se_dgs_geometry_loss

_SH_C0 = 0.28209479177387814


def _quat_to_rotmat(quats: torch.Tensor) -> torch.Tensor:
    """Convert normalized/unnormalized (N, 4) wxyz quaternions to (N, 3, 3) matrices."""
    q = F.normalize(quats, dim=-1)
    w, x, y, z = q[:, 0], q[:, 1], q[:, 2], q[:, 3]
    r00 = 1.0 - 2.0 * (y * y + z * z)
    r01 = 2.0 * (x * y - z * w)
    r02 = 2.0 * (x * z + y * w)
    r10 = 2.0 * (x * y + z * w)
    r11 = 1.0 - 2.0 * (x * x + z * z)
    r12 = 2.0 * (y * z - x * w)
    r20 = 2.0 * (x * z - y * w)
    r21 = 2.0 * (y * z + x * w)
    r22 = 1.0 - 2.0 * (x * x + y * y)
    return torch.stack(
        [
            torch.stack([r00, r01, r02], dim=-1),
            torch.stack([r10, r11, r12], dim=-1),
            torch.stack([r20, r21, r22], dim=-1),
        ],
        dim=1,
    )


def ssim_map_torch(img1: torch.Tensor, img2: torch.Tensor, window_size: int = 11) -> torch.Tensor:
    """Compute differentiable mean SSIM between two (H, W, 3) images in [0, 1]."""
    x = img1.permute(2, 0, 1).unsqueeze(0)
    y = img2.permute(2, 0, 1).unsqueeze(0)
    c = x.shape[1]
    coords = torch.arange(window_size, dtype=x.dtype, device=x.device) - window_size // 2
    g = torch.exp(-(coords ** 2) / (2.0 * 1.5 ** 2))
    g = g / g.sum()
    win = (g[:, None] @ g[None, :]).expand(c, 1, window_size, window_size).contiguous()
    pad = window_size // 2
    mu1 = F.conv2d(x, win, padding=pad, groups=c)
    mu2 = F.conv2d(y, win, padding=pad, groups=c)
    mu1_sq, mu2_sq, mu12 = mu1 * mu1, mu2 * mu2, mu1 * mu2
    s1 = F.conv2d(x * x, win, padding=pad, groups=c) - mu1_sq
    s2 = F.conv2d(y * y, win, padding=pad, groups=c) - mu2_sq
    s12 = F.conv2d(x * y, win, padding=pad, groups=c) - mu12
    c1, c2 = 0.01 ** 2, 0.03 ** 2
    num = (2.0 * mu12 + c1) * (2.0 * s12 + c2)
    den = (mu1_sq + mu2_sq + c1) * (s1 + s2 + c2)
    return (num / den.clamp_min(1e-8)).mean()


def rasterize_gaussians_rgb_ed(
    means: torch.Tensor,
    quats: torch.Tensor,
    scales: torch.Tensor,
    opacities: torch.Tensor,
    sh0: torch.Tensor,
    w2c: torch.Tensor,
    K: torch.Tensor,
    width: int,
    height: int,
    *,
    tile_size: int = 16,
    max_per_tile: int = 192,
    max_radius: float = 24.0,
    tile_chunk: int = 16,
    sh_degree: int = 0,
    shN: torch.Tensor | None = None,
) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
    """Differentiable tile-culled EWA 3D Gaussian Splatting returning RGB, Depth, Alpha."""
    device = means.device
    R = w2c[:3, :3]
    t = w2c[:3, 3]
    p_cam = means @ R.T + t[None, :]
    z = p_cam[:, 2]

    fx, fy = K[0, 0], K[1, 1]
    cx, cy = K[0, 2], K[1, 2]
    z_safe = z.clamp_min(1e-4)
    u = fx * (p_cam[:, 0] / z_safe) + cx
    v = fy * (p_cam[:, 1] / z_safe) + cy

    in_front = (z > 0.05) & (u > -max_radius) & (u < width + max_radius) & (v > -max_radius) & (v < height + max_radius)
    idx_vis = torch.nonzero(in_front, as_tuple=False).squeeze(-1)
    if idx_vis.numel() == 0:
        empty_rgb = torch.zeros((height, width, 3), dtype=means.dtype, device=device)
        empty_d = torch.zeros((height, width), dtype=means.dtype, device=device)
        empty_a = torch.zeros((height, width), dtype=means.dtype, device=device)
        return empty_rgb, empty_d, empty_a

    # Sort front-to-back by camera depth
    z_vis = z[idx_vis]
    order = torch.argsort(z_vis, descending=False)
    idx_sorted = idx_vis[order]

    p_cam_s = p_cam[idx_sorted]
    z_s = p_cam_s[:, 2]
    u_s = u[idx_sorted]
    v_s = v[idx_sorted]

    # 3D covariance -> 2D EWA projected covariance
    rot = _quat_to_rotmat(quats[idx_sorted])
    sc = torch.exp(scales[idx_sorted].clamp(-10.0, 0.0))
    M = rot * sc.unsqueeze(1)
    cov3d = M @ M.transpose(1, 2)
    cov_cam = R[None] @ cov3d @ R.T[None]

    inv_z = 1.0 / z_s
    inv_z2 = inv_z * inv_z
    j00 = fx * inv_z
    j02 = -fx * p_cam_s[:, 0] * inv_z2
    j11 = fy * inv_z
    j12 = -fy * p_cam_s[:, 1] * inv_z2

    c00, c01, c02 = cov_cam[:, 0, 0], cov_cam[:, 0, 1], cov_cam[:, 0, 2]
    c11, c12, c22 = cov_cam[:, 1, 1], cov_cam[:, 1, 2], cov_cam[:, 2, 2]

    cov2d_xx = j00 * j00 * c00 + 2.0 * j00 * j02 * c02 + j02 * j02 * c22 + 0.3
    cov2d_xy = j00 * j11 * c01 + j00 * j12 * c02 + j02 * j11 * c12 + j02 * j12 * c22
    cov2d_yy = j11 * j11 * c11 + 2.0 * j11 * j12 * c12 + j12 * j12 * c22 + 0.3

    det = (cov2d_xx * cov2d_yy - cov2d_xy * cov2d_xy).clamp_min(1e-6)
    inv_xx = cov2d_yy / det
    inv_xy = -cov2d_xy / det
    inv_yy = cov2d_xx / det

    mid = 0.5 * (cov2d_xx + cov2d_yy)
    disc = torch.sqrt((0.5 * (cov2d_xx - cov2d_yy)) ** 2 + cov2d_xy ** 2 + 1e-6)
    max_eig = mid + disc
    radius = (3.0 * torch.sqrt(max_eig.clamp_min(0.25))).clamp(1.5, max_radius)

    opac_s = torch.sigmoid(opacities[idx_sorted])
    rgb_s = (sh0[idx_sorted, 0, :] * _SH_C0 + 0.5).clamp(0.0, 1.0)

    # Tile grid bounds
    nt_x = math.ceil(width / tile_size)
    nt_y = math.ceil(height / tile_size)
    tx0 = torch.floor((u_s - radius) / tile_size).long().clamp(0, nt_x - 1)
    tx1 = torch.floor((u_s + radius) / tile_size).long().clamp(0, nt_x - 1)
    ty0 = torch.floor((v_s - radius) / tile_size).long().clamp(0, nt_y - 1)
    ty1 = torch.floor((v_s + radius) / tile_size).long().clamp(0, nt_y - 1)

    m_vis = idx_sorted.numel()
    priority_rank = torch.arange(m_vis, 0, -1, dtype=torch.float32, device=device)

    pad_w = nt_x * tile_size
    pad_h = nt_y * tile_size
    out_rgb = torch.zeros((nt_y * nt_x, tile_size * tile_size, 3), dtype=means.dtype, device=device)
    out_depth = torch.zeros((nt_y * nt_x, tile_size * tile_size), dtype=means.dtype, device=device)
    out_alpha = torch.zeros((nt_y * nt_x, tile_size * tile_size), dtype=means.dtype, device=device)

    ty_grid = torch.arange(nt_y, device=device).repeat_interleave(nt_x)
    tx_grid = torch.arange(nt_x, device=device).repeat(nt_y)

    # Local pixel offset template within a tile (16x16)
    ly = torch.arange(tile_size, dtype=means.dtype, device=device)
    lx = torch.arange(tile_size, dtype=means.dtype, device=device)
    py_local, px_local = torch.meshgrid(ly, lx, indexing="ij")
    px_local = px_local.reshape(-1)  # (P,)
    py_local = py_local.reshape(-1)

    total_tiles = nt_y * nt_x
    for t_start in range(0, total_tiles, tile_chunk):
        t_end = min(total_tiles, t_start + tile_chunk)
        cur_t = t_end - t_start
        cx_t = tx_grid[t_start:t_end, None]
        cy_t = ty_grid[t_start:t_end, None]

        hit = (cx_t >= tx0[None, :]) & (cx_t <= tx1[None, :]) & (cy_t >= ty0[None, :]) & (cy_t <= ty1[None, :])
        k_use = min(max_per_tile, m_vis)
        scores = hit.float() * priority_rank[None, :]
        top_scores, top_idx = torch.topk(scores, k=k_use, dim=1)
        valid_tk = top_scores > 0.0  # (cur_t, k_use)

        # Global pixel coordinates for each tile in chunk: (cur_t, P)
        pix_x = (tx_grid[t_start:t_end, None].to(means.dtype) * tile_size + 0.5) + px_local[None, :]
        pix_y = (ty_grid[t_start:t_end, None].to(means.dtype) * tile_size + 0.5) + py_local[None, :]

        dx = pix_x[:, None, :] - u_s[top_idx][:, :, None]  # (cur_t, k_use, P)
        dy = pix_y[:, None, :] - v_s[top_idx][:, :, None]

        axx = inv_xx[top_idx][:, :, None]
        axy = inv_xy[top_idx][:, :, None]
        ayy = inv_yy[top_idx][:, :, None]
        mahal = axx * dx * dx + 2.0 * axy * dx * dy + ayy * dy * dy

        alpha = torch.exp(-0.5 * mahal.clamp(0.0, 50.0)) * opac_s[top_idx][:, :, None]
        alpha = torch.where(valid_tk[:, :, None], alpha, torch.zeros_like(alpha)).clamp(0.0, 0.99)

        one_minus = 1.0 - alpha
        trans = torch.cumprod(
            torch.cat([torch.ones((cur_t, 1, alpha.shape[2]), dtype=alpha.dtype, device=device), one_minus[:, :-1, :]], dim=1),
            dim=1,
        )
        w = alpha * trans  # (cur_t, k_use, P)

        w_sum = w.sum(dim=1)  # (cur_t, P)
        chunk_rgb = (w.unsqueeze(-1) * rgb_s[top_idx].unsqueeze(2)).sum(dim=1)  # (cur_t, P, 3)
        chunk_d = (w * z_s[top_idx].unsqueeze(2)).sum(dim=1) / w_sum.clamp_min(1e-4)
        chunk_d = torch.where(w_sum > 1e-4, chunk_d, torch.zeros_like(chunk_d))

        out_rgb[t_start:t_end] = chunk_rgb
        out_depth[t_start:t_end] = chunk_d
        out_alpha[t_start:t_end] = w_sum

    rgb_img = out_rgb.view(nt_y, nt_x, tile_size, tile_size, 3).permute(0, 2, 1, 3, 4).reshape(pad_h, pad_w, 3)[:height, :width]
    depth_img = out_depth.view(nt_y, nt_x, tile_size, tile_size).permute(0, 2, 1, 3).reshape(pad_h, pad_w)[:height, :width]
    alpha_img = out_alpha.view(nt_y, nt_x, tile_size, tile_size).permute(0, 2, 1, 3).reshape(pad_h, pad_w)[:height, :width]
    return rgb_img, depth_img, alpha_img


def train_se_dgs_torch_cuda(
    *,
    train_frames: list[Any],
    eval_frames: list[Any],
    init_xyz: np.ndarray,
    init_rgb: np.ndarray,
    prior_depths: np.ndarray,
    abs_weights: np.ndarray,
    non_rejected: np.ndarray,
    unconfirmed: np.ndarray,
    output_dir: Path,
    steps: int = 400,
    seed: int = 42,
    lambda_metric: float = 0.20,
    lambda_ordinal: float = 0.05,
    lambda_surface: float = 0.01,
    eta_max: float = 0.70,
    ordinal_strides: tuple[int, ...] = (4, 8, 16),
    max_gaussians: int = 6000,
    progress_cb: Any = None,
) -> dict[str, Any]:
    """Run real PyTorch CUDA SE-DGS optimization, evaluate holdout/val views, and export PLY."""
    from scipy.spatial import cKDTree

    from scripts.train_se_dgs import (
        _colorize_depth,
        compute_depth_metrics,
        export_standard_3dgs_ply,
    )

    torch.manual_seed(seed)
    np.random.seed(seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    # Cap Gaussian count for smooth interactive execution on 8GB RTX 4060
    xyz = np.asarray(init_xyz, dtype=np.float32)
    rgb = np.asarray(init_rgb, dtype=np.float32)
    if len(xyz) > max_gaussians:
        rng = np.random.default_rng(seed)
        sel = rng.choice(len(xyz), size=max_gaussians, replace=False)
        xyz, rgb = xyz[sel], rgb[sel]

    pts = torch.from_numpy(xyz)
    cols = torch.from_numpy(rgb).clamp(0.0, 1.0)
    center = pts.mean(dim=0)
    scene_scale = max(float(torch.linalg.norm(pts - center, dim=1).quantile(0.9).item()), 1.0)

    tree = cKDTree(xyz)
    dists, _ = tree.query(xyz, k=min(4, len(xyz)))
    avg_dist = np.clip(dists[:, 1:].mean(axis=1) * 0.65, 1e-4, scene_scale * 0.025)
    scales = torch.log(torch.from_numpy(avg_dist.astype(np.float32)))[:, None].repeat(1, 3)

    n = len(xyz)
    quats = torch.zeros((n, 4), dtype=torch.float32)
    quats[:, 0] = 1.0
    opacities = torch.logit(torch.full((n,), 0.65, dtype=torch.float32))
    sh0 = ((cols - 0.5) / _SH_C0)[:, None, :]

    params = {
        "means": torch.nn.Parameter(pts.to(device)),
        "scales": torch.nn.Parameter(scales.to(device)),
        "quats": torch.nn.Parameter(quats.to(device)),
        "opacities": torch.nn.Parameter(opacities.to(device)),
        "sh0": torch.nn.Parameter(sh0.to(device)),
    }

    optimizer = torch.optim.Adam(
        [
            {"params": [params["means"]], "lr": 3.5e-4 * scene_scale},
            {"params": [params["scales"]], "lr": 1.2e-2},
            {"params": [params["quats"]], "lr": 3.0e-3},
            {"params": [params["opacities"]], "lr": 6.0e-2},
            {"params": [params["sh0"]], "lr": 1.5e-2},
        ]
    )

    train_gpu = [
        {
            "rgb": torch.from_numpy(f.rgb).to(device),
            "w2c": torch.from_numpy(f.w2c).to(device),
            "K": torch.from_numpy(f.K).to(device),
            "prior_d": torch.from_numpy(prior_depths[i]).to(device),
            "abs_w": torch.from_numpy(abs_weights[i]).to(device),
            "non_rej": torch.from_numpy(non_rejected[i]).to(device),
            "unconf": torch.from_numpy(unconfirmed[i]).to(device),
            "width": f.width,
            "height": f.height,
        }
        for i, f in enumerate(train_frames)
    ]

    output_dir.mkdir(parents=True, exist_ok=True)
    log_rows: list[dict[str, Any]] = []
    t0 = time.perf_counter()
    geo_start = min(20, max(1, steps // 10))
    ramp_start = int(steps * 0.35)
    ramp_end = max(ramp_start + 1, int(steps * 0.70))

    for step in range(1, steps + 1):
        vi = int(torch.randint(0, len(train_gpu), (1,)).item())
        item = train_gpu[vi]
        optimizer.zero_grad(set_to_none=True)

        pred_rgb, pred_depth, pred_alpha = rasterize_gaussians_rgb_ed(
            params["means"],
            params["quats"],
            params["scales"],
            params["opacities"],
            params["sh0"],
            item["w2c"],
            item["K"],
            item["width"],
            item["height"],
        )
        gt_rgb = item["rgb"]
        l1 = F.l1_loss(pred_rgb, gt_rgb)
        ssim_loss = 1.0 - ssim_map_torch(pred_rgb, gt_rgb)
        loss_rgb = 0.8 * l1 + 0.2 * ssim_loss

        if step <= ramp_start:
            eta_t = 0.0
        elif step >= ramp_end:
            eta_t = eta_max
        else:
            eta_t = eta_max * ((step - ramp_start) / float(ramp_end - ramp_start))

        loss_geo = torch.tensor(0.0, device=device)
        geo_dict = {"loss_metric": 0.0, "loss_ordinal": 0.0, "loss_surface": 0.0, "eff_metric_cov": 0.0}
        if step >= geo_start:
            valid_geo = pred_alpha.detach() > 0.05
            k_mat = item["K"]
            intr_tuple = (
                float(k_mat[0, 0].item()),
                float(k_mat[1, 1].item()),
                float(k_mat[0, 2].item()),
                float(k_mat[1, 2].item()),
            )
            geo_res = se_dgs_geometry_loss(
                rendered_depth=pred_depth,
                prior_depth=item["prior_d"],
                absolute_weights=item["abs_w"],
                non_rejected_mask=item["non_rej"] & valid_geo,
                ordinal_target_mask=item["unconf"] & valid_geo,
                rendered_rgb=pred_rgb,
                target_rgb=gt_rgb,
                rendered_alpha=pred_alpha,
                intrinsics=intr_tuple,
                eta=eta_t,
                metric_strength=lambda_metric,
                ordinal_strength=lambda_ordinal,
                surface_strength=lambda_surface,
                ordinal_strides=ordinal_strides,
            )
            loss_geo = geo_res.total
            geo_dict = {
                "loss_metric": float(geo_res.metric.item()),
                "loss_ordinal": float(geo_res.ordinal.item()),
                "loss_surface": float(geo_res.edge_normal.item()),
                "eff_metric_cov": float(geo_res.effective_metric_coverage.item()),
            }

        total_loss = loss_rgb + loss_geo
        total_loss.backward()
        optimizer.step()

        if step == 1 or step % max(20, steps // 10) == 0 or step == steps:
            log_rows.append(
                {
                    "step": step,
                    "loss_rgb": round(float(loss_rgb.item()), 5),
                    "loss_metric": round(float(geo_dict.get("loss_metric", 0.0)), 5),
                    "loss_ordinal": round(float(geo_dict.get("loss_ordinal", 0.0)), 5),
                    "loss_surface": round(float(geo_dict.get("loss_surface", 0.0)), 5),
                    "eta_t": round(float(eta_t), 3),
                    "eff_metric_cov": round(float(geo_dict.get("eff_metric_cov", 0.0)), 4),
                    "num_gaussians": int(len(params["means"])),
                }
            )
            if progress_cb is not None:
                pct = 40 + int(50 * (step / steps))
                progress_cb(min(90, pct), f"se_dgs:step_{step}/{steps}")

    train_seconds = time.perf_counter() - t0
    if log_rows:
        with (output_dir / "train_log.csv").open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(log_rows[0].keys()))
            writer.writeheader()
            writer.writerows(log_rows)

    ply_out = output_dir / "scene.ply"
    shN_zero = np.zeros((len(params["means"]), 0, 3), dtype=np.float32)
    export_standard_3dgs_ply(
        ply_out,
        params["means"].detach().cpu().numpy(),
        params["sh0"].detach().cpu().numpy(),
        shN_zero,
        params["opacities"].detach().cpu().numpy(),
        params["scales"].detach().cpu().numpy(),
        params["quats"].detach().cpu().numpy(),
    )

    eval_target = eval_frames if eval_frames else train_frames
    eval_dir = output_dir / "eval_renders"
    eval_dir.mkdir(parents=True, exist_ok=True)
    per_view: list[dict[str, Any]] = []
    with torch.no_grad():
        for idx, frame in enumerate(eval_target):
            pred_rgb_t, pred_d_t, _ = rasterize_gaussians_rgb_ed(
                params["means"],
                params["quats"],
                params["scales"],
                params["opacities"],
                params["sh0"],
                torch.from_numpy(frame.w2c).to(device),
                torch.from_numpy(frame.K).to(device),
                frame.width,
                frame.height,
            )
            gt_rgb_t = torch.from_numpy(frame.rgb).to(device)
            mse = F.mse_loss(pred_rgb_t, gt_rgb_t).item()
            psnr = -10.0 * math.log10(max(mse, 1e-10))
            ssim_v = float(ssim_map_torch(pred_rgb_t, gt_rgb_t).item())
            entry: dict[str, Any] = {
                "name": frame.name,
                "psnr_db": round(psnr, 4),
                "ssim": round(ssim_v, 5),
            }
            if frame.gt_depth is not None:
                entry.update(compute_depth_metrics(pred_d_t.cpu().numpy(), frame.gt_depth))
            per_view.append(entry)
            if idx < 4:
                stem = Path(frame.name).stem
                gt_u8 = (frame.rgb * 255).clip(0, 255).astype(np.uint8)
                pr_u8 = (pred_rgb_t.cpu().numpy() * 255).clip(0, 255).astype(np.uint8)
                pred_d_np = pred_d_t.cpu().numpy()
                lo, hi = (
                    np.percentile(pred_d_np[pred_d_np > 1e-3], [2, 98])
                    if (pred_d_np > 1e-3).any()
                    else (0.1, 5.0)
                )
                panel = np.concatenate([gt_u8, pr_u8, _colorize_depth(pred_d_np, lo, hi)], axis=1)
                Image.fromarray(panel).save(eval_dir / f"eval_{stem}.png")

    def _mean(key: str) -> float | None:
        vals = [v[key] for v in per_view if key in v and v[key] is not None and math.isfinite(v[key])]
        return round(float(np.mean(vals)), 5) if vals else None

    mean_metrics = {
        "psnr_db": _mean("psnr_db"),
        "ssim": _mean("ssim"),
        "depth_mae_m": _mean("depth_mae_m"),
        "depth_edge_mae_m": _mean("depth_edge_mae_m"),
    }
    return {
        "backend": f"pytorch_{device.type}_ews_tile_rgb_ed",
        "device": torch.cuda.get_device_name(0) if device.type == "cuda" else "cpu",
        "steps": steps,
        "train_views": len(train_frames),
        "eval_views": len(eval_target),
        "num_gaussians": int(len(params["means"])),
        "train_seconds": round(train_seconds, 2),
        "ply_path": ply_out,
        "ply_bytes": ply_out.stat().st_size,
        "ply_sha256": hashlib.sha256(ply_out.read_bytes()).hexdigest(),
        "mean": mean_metrics,
        "per_view": per_view,
    }
