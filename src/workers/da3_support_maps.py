"""Research prototype for classifying DA3 depth support using training views."""

from __future__ import annotations

import argparse
import math
from enum import IntEnum
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Literal

import numpy as np

from src.workers.da3_to_colmap_init import (
    _normalize_extrinsics,
    compute_depth_discontinuity_mask,
    sha256_file,
    unproject_pixels,
)


class SupportState(IntEnum):
    INVALID = 0
    UNCONFIRMED = 1
    CORROBORATED = 2
    REJECTED = 3


def build_support_maps(
    depth: np.ndarray,
    confidence: np.ndarray,
    extrinsics: np.ndarray,
    intrinsics: np.ndarray,
    *,
    sky_mask: np.ndarray | None = None,
    agree_log_tolerance: float = 0.03,
    occlusion_log_tolerance: float = 0.06,
    min_agreements: int = 2,
    relative_confidence_quantile: float = 0.75,
) -> dict[str, np.ndarray]:
    """Compute one vote per other training camera, without depth ground truth.

    A source point behind the observed surface is occluded. A point in front
    contradicts the neighboring camera's depth. Intermediate residuals, pixels
    near a sampled depth jump and missing observations yield unknown votes.
    One contradiction vetoes metric supervision. Unconfirmed points can receive
    relative supervision based on the midrank of their within-view confidence.
    """
    depth = np.asarray(depth, dtype=np.float64)
    confidence = np.asarray(confidence, dtype=np.float64)
    extrinsics = _normalize_extrinsics(extrinsics)
    intrinsics = np.asarray(intrinsics, dtype=np.float64)
    if depth.ndim != 3 or min(depth.shape) < 1 or confidence.shape != depth.shape:
        raise ValueError("Depth and confidence must share nonempty (views, height, width)")
    views, height, width = depth.shape
    if views - 1 > np.iinfo(np.uint16).max:
        raise ValueError("The vote count exceeds the supported number of views")
    if len(extrinsics) != views or intrinsics.shape != (views, 3, 3):
        raise ValueError("Intrinsics and extrinsics must contain one camera per depth view")
    focal_lengths = intrinsics[:, (0, 1), (0, 1)]
    if (
        not np.isfinite(extrinsics).all()
        or not np.isfinite(intrinsics).all()
        or not (focal_lengths > 0).all()
    ):
        raise ValueError("Cameras must be finite with positive focal lengths")
    if not 0 < agree_log_tolerance < occlusion_log_tolerance < np.inf:
        raise ValueError("Log-depth tolerances must be finite, positive and increasing")
    if min_agreements < 1 or not 0 <= relative_confidence_quantile <= 1:
        raise ValueError("Use at least one agreement and a confidence quantile between 0 and 1")

    valid = np.isfinite(depth) & (depth > 1e-6) & np.isfinite(confidence)
    if sky_mask is not None:
        sky_mask = np.asarray(sky_mask, dtype=bool)
        if sky_mask.shape != depth.shape:
            raise ValueError("Sky mask must match the depth shape")
        valid &= ~sky_mask
    observed = np.stack(
        [
            mask
            & ~compute_depth_discontinuity_mask(np.where(mask, values, 0.0), mask, edge_erode_px=1)
            for values, mask in zip(depth, valid, strict=True)
        ]
    )
    log_depth = np.log(np.where(valid, depth, 1.0))
    agreements = np.zeros(depth.shape, dtype=np.uint16)
    contradictions = np.zeros_like(agreements)
    occluded = np.zeros_like(agreements)
    confidence_rank = np.zeros(depth.shape, dtype=np.float32)

    for source in range(views):
        rows, columns = np.nonzero(valid[source])
        if not rows.size:
            continue
        source_confidence = confidence[source, rows, columns]
        ordered = np.sort(source_confidence)
        left = np.searchsorted(ordered, source_confidence, side="left")
        right = np.searchsorted(ordered, source_confidence, side="right")
        confidence_rank[source, rows, columns] = (left + right) / (2 * len(ordered))
        world = unproject_pixels(
            columns, rows, depth[source, rows, columns], intrinsics[source], extrinsics[source]
        )

        for neighbor in range(views):
            if source == neighbor:
                continue
            rotation = extrinsics[neighbor, :3, :3]
            translation = extrinsics[neighbor, :3, 3]
            camera = np.einsum("ij,kj->ik", world, rotation) + translation
            z = camera[:, 2]
            positive = np.isfinite(camera).all(axis=1) & (z > 1e-6)
            k = intrinsics[neighbor]
            denominator = np.where(positive, z, 1.0)
            u = camera[:, 0] / denominator * k[0, 0] + k[0, 2]
            v = camera[:, 1] / denominator * k[1, 1] + k[1, 2]
            inside = positive & (u >= -0.5) & (u < width - 0.5)
            inside &= (v >= -0.5) & (v < height - 0.5)
            points = np.flatnonzero(inside)
            # DA3 maps use integer pixel centers. Sample the closest center.
            sample_x = np.floor(u[points] + 0.5).astype(np.intp)
            sample_y = np.floor(v[points] + 0.5).astype(np.intp)
            sampled = observed[neighbor, sample_y, sample_x]
            points = points[sampled]
            observed_z = log_depth[neighbor, sample_y[sampled], sample_x[sampled]]
            residual = np.log(z[points]) - observed_z
            target = (source, rows[points], columns[points])
            agreements[target] += np.abs(residual) <= agree_log_tolerance
            contradictions[target] += residual < -occlusion_log_tolerance
            occluded[target] += residual > occlusion_log_tolerance

    state = np.full(depth.shape, SupportState.INVALID, dtype=np.uint8)
    state[valid] = SupportState.UNCONFIRMED
    state[agreements >= min_agreements] = SupportState.CORROBORATED
    state[contradictions > 0] = SupportState.REJECTED
    use_relative = (state == SupportState.UNCONFIRMED) & (
        confidence_rank >= relative_confidence_quantile
    )
    return {
        "state": state,
        "absolute_weight": (state == SupportState.CORROBORATED).astype(np.float32),
        "relative_weight": np.where(use_relative, confidence_rank, np.float32(0)),
        "confidence_rank": confidence_rank,
        "agreements": agreements,
        "contradictions": contradictions,
        "occluded": occluded,
        "unknown": (valid.astype(np.uint16) * (views - 1)) - agreements - contradictions - occluded,
        "valid": valid,
    }


def build_se_evidence_maps(
    depth: np.ndarray,
    confidence: np.ndarray,
    extrinsics: np.ndarray,
    intrinsics: np.ndarray,
    images: np.ndarray | None = None,
    *,
    sky_mask: np.ndarray | None = None,
    agree_log_tolerance: float = 0.03,
    occlusion_log_tolerance: float = 0.06,
    photo_sigma: float = 0.10,
    min_parallax_deg: float = 12.0,
    max_good_deg: float = 75.0,
    min_agree_score: float = 1.2,
    max_conflict_score: float = 0.35,
    weight_scale: float = 1.5,
    use_parallax: bool = True,
    use_photo: bool = True,
    use_vis_normalized_corroboration: bool = False,
    vis_norm_mode: Literal["off", "auto", "always"] = "off",
    auto_corr_floor: float = 0.25,
    min_visible_score: float = 0.6,
    min_vis_agree_ratio: float = 0.55,
) -> dict[str, np.ndarray]:
    """Build training-free SE-Gate (B1) parallax-photometric signed evidence maps.

    Upgrades uniform multi-view voting with:
    1. Saturated parallax band-pass gate: suppresses near-collinear (< min_parallax_deg)
       correlated frame redundancy while gently downweighting extreme grazing (> max_good_deg)
       reprojections without penalizing clean stereo angles.
    2. Reprojection photometric consistency exp(-||I_s - I_v||_1 / photo_sigma): rejects
       accidental geometric coincidences (e.g. seeing through an occluding wall onto a
       different-colored surface behind it).
    3. Tri-state routing:
       - CORROBORATED: continuous metric weight 1 - exp(-agree_score / weight_scale)
       - UNCONFIRMED (occluded / under-observed, no conflict): routed to multi-stride ordinal
       - REJECTED (free-space contradiction): masked from both metric and ordinal supervision.
    """
    depth = np.asarray(depth, dtype=np.float64)
    confidence = np.asarray(confidence, dtype=np.float64)
    extrinsics = _normalize_extrinsics(extrinsics)
    intrinsics = np.asarray(intrinsics, dtype=np.float64)
    if depth.ndim != 3 or min(depth.shape) < 1 or confidence.shape != depth.shape:
        raise ValueError("Depth and confidence must share nonempty (views, height, width)")
    views, height, width = depth.shape
    if len(extrinsics) != views or intrinsics.shape != (views, 3, 3):
        raise ValueError("Intrinsics and extrinsics must contain one camera per depth view")
    focal_lengths = intrinsics[:, (0, 1), (0, 1)]
    if (
        not np.isfinite(extrinsics).all()
        or not np.isfinite(intrinsics).all()
        or not (focal_lengths > 0).all()
    ):
        raise ValueError("Cameras must be finite with positive focal lengths")
    if not 0 < agree_log_tolerance < occlusion_log_tolerance < np.inf:
        raise ValueError("Log-depth tolerances must be finite, positive and increasing")
    if photo_sigma <= 0 or weight_scale <= 0 or min_agree_score <= 0 or max_conflict_score <= 0:
        raise ValueError("photo_sigma, weight_scale, min_agree_score, max_conflict_score must be positive")
    if min_visible_score <= 0 or not 0 < min_vis_agree_ratio <= 1.0:
        raise ValueError("min_visible_score must be positive and min_vis_agree_ratio in (0, 1]")
    if vis_norm_mode not in ("off", "auto", "always"):
        raise ValueError("vis_norm_mode must be 'off', 'auto', or 'always'")
    if not 0.0 < auto_corr_floor <= 1.0:
        raise ValueError("auto_corr_floor must lie in (0, 1]")
    effective_vis_mode = "always" if (use_vis_normalized_corroboration and vis_norm_mode == "off") else vis_norm_mode
    if not 0 < min_parallax_deg < max_good_deg < 180.0:
        raise ValueError("Parallax bounds must satisfy 0 < min_parallax_deg < max_good_deg < 180")

    img: np.ndarray | None = None
    if images is not None and use_photo:
        img = np.asarray(images, dtype=np.float64)
        if img.ndim != 4 or img.shape[:3] != depth.shape or img.shape[3] < 3:
            raise ValueError("images must have shape (views, height, width, >=3)")
        img = img[..., :3]
        if img.max() > 1.5:
            img = img / 255.0

    valid = np.isfinite(depth) & (depth > 1e-6) & np.isfinite(confidence)
    if sky_mask is not None:
        sky_mask = np.asarray(sky_mask, dtype=bool)
        if sky_mask.shape != depth.shape:
            raise ValueError("Sky mask must match the depth shape")
        valid &= ~sky_mask

    observed = np.stack(
        [
            mask
            & ~compute_depth_discontinuity_mask(np.where(mask, values, 0.0), mask, edge_erode_px=1)
            for values, mask in zip(depth, valid, strict=True)
        ]
    )
    log_depth = np.log(np.where(valid, depth, 1.0))
    cam_centers = np.einsum(
        "vij,vj->vi", np.transpose(extrinsics[:, :3, :3], (0, 2, 1)), -extrinsics[:, :3, 3]
    )

    agree_score = np.zeros(depth.shape, dtype=np.float64)
    conflict_score = np.zeros(depth.shape, dtype=np.float64)
    occluded_score = np.zeros(depth.shape, dtype=np.float64)
    visible_score = np.zeros(depth.shape, dtype=np.float64)
    agreements = np.zeros(depth.shape, dtype=np.uint16)
    contradictions = np.zeros(depth.shape, dtype=np.uint16)
    occluded = np.zeros(depth.shape, dtype=np.uint16)
    confidence_rank = np.zeros(depth.shape, dtype=np.float32)

    min_rad = math.radians(min_parallax_deg)
    max_rad = math.radians(max_good_deg)

    for source in range(views):
        rows, columns = np.nonzero(valid[source])
        if not rows.size:
            continue
        source_confidence = confidence[source, rows, columns]
        ordered = np.sort(source_confidence)
        left = np.searchsorted(ordered, source_confidence, side="left")
        right = np.searchsorted(ordered, source_confidence, side="right")
        confidence_rank[source, rows, columns] = (left + right) / (2 * len(ordered))

        world = unproject_pixels(
            columns, rows, depth[source, rows, columns], intrinsics[source], extrinsics[source]
        )
        src_rays = world - cam_centers[source][None, :]
        src_dir = src_rays / np.maximum(np.linalg.norm(src_rays, axis=1, keepdims=True), 1e-9)
        src_rgb = img[source, rows, columns] if img is not None else None

        for neighbor in range(views):
            if source == neighbor:
                continue
            rotation = extrinsics[neighbor, :3, :3]
            translation = extrinsics[neighbor, :3, 3]
            camera = np.einsum("ij,kj->ik", world, rotation) + translation
            z = camera[:, 2]
            positive = np.isfinite(camera).all(axis=1) & (z > 1e-6)
            k = intrinsics[neighbor]
            denominator = np.where(positive, z, 1.0)
            u = camera[:, 0] / denominator * k[0, 0] + k[0, 2]
            v = camera[:, 1] / denominator * k[1, 1] + k[1, 2]
            inside = positive & (u >= -0.5) & (u < width - 0.5) & (v >= -0.5) & (v < height - 0.5)
            points = np.flatnonzero(inside)
            if not points.size:
                continue
            sample_x = np.floor(u[points] + 0.5).astype(np.intp)
            sample_y = np.floor(v[points] + 0.5).astype(np.intp)
            sampled = observed[neighbor, sample_y, sample_x]
            points = points[sampled]
            if not points.size:
                continue
            sx, sy = sample_x[sampled], sample_y[sampled]

            observed_z = log_depth[neighbor, sy, sx]
            residual = np.log(z[points]) - observed_z

            if use_parallax:
                nbr_rays = world[points] - cam_centers[neighbor][None, :]
                nbr_dir = nbr_rays / np.maximum(
                    np.linalg.norm(nbr_rays, axis=1, keepdims=True), 1e-9
                )
                cos_theta = np.clip(np.sum(src_dir[points] * nbr_dir, axis=1), -1.0, 1.0)
                theta = np.arccos(cos_theta)
                w_rise = np.clip(theta / min_rad, 0.0, 1.0)
                w_fall = np.where(
                    theta <= max_rad,
                    1.0,
                    np.clip((math.pi - theta) / (math.pi - max_rad), 0.0, 1.0),
                )
                w_par = w_rise * w_fall
            else:
                w_par = np.ones(len(points), dtype=np.float64)

            if src_rgb is not None and img is not None:
                rgb_l1 = np.mean(np.abs(src_rgb[points] - img[neighbor, sy, sx]), axis=1)
                w_photo = np.exp(-rgb_l1 / photo_sigma)
            else:
                w_photo = np.ones(len(points), dtype=np.float64)

            is_agree = np.abs(residual) <= agree_log_tolerance
            is_conflict = residual < -occlusion_log_tolerance
            is_occ = residual > occlusion_log_tolerance

            target = (source, rows[points], columns[points])
            agreements[target] += is_agree
            contradictions[target] += is_conflict
            occluded[target] += is_occ
            agree_score[target] += np.where(is_agree, w_par * w_photo, 0.0)
            conflict_score[target] += np.where(is_conflict, w_par, 0.0)
            occluded_score[target] += np.where(is_occ, w_par, 0.0)
            visible_score[target] += np.where(~is_occ, w_par, 0.0)

    state = np.full(depth.shape, SupportState.INVALID, dtype=np.uint8)
    state[valid] = SupportState.UNCONFIRMED
    corroborated = agree_score >= min_agree_score
    base_corr_mask = valid & corroborated & (conflict_score < max_conflict_score)
    base_corr_ratio = float(base_corr_mask.sum()) / float(max(int(valid.sum()), 1))
    vis_norm_triggered = (
        effective_vis_mode == "always"
        or (effective_vis_mode == "auto" and base_corr_ratio < auto_corr_floor)
    )
    if vis_norm_triggered:
        vis_ratio = agree_score / (visible_score + 1e-6)
        corroborated = corroborated | (
            (visible_score >= min_visible_score) & (vis_ratio >= min_vis_agree_ratio)
        )
    state[valid & corroborated & (conflict_score < max_conflict_score)] = (
        SupportState.CORROBORATED
    )
    state[valid & (conflict_score >= max_conflict_score)] = SupportState.REJECTED

    absolute_weight = np.where(
        state == SupportState.CORROBORATED,
        1.0 - np.exp(-agree_score / weight_scale),
        0.0,
    ).astype(np.float32)
    ordinal_target_mask = valid & (state == SupportState.UNCONFIRMED)
    non_rejected_mask = valid & (state != SupportState.REJECTED)
    signed_score = (agree_score - 2.5 * conflict_score).astype(np.float32)

    return {
        "state": state,
        "absolute_weight": absolute_weight,
        "relative_weight": np.where(ordinal_target_mask, confidence_rank, np.float32(0.0)),
        "ordinal_target_mask": ordinal_target_mask,
        "non_rejected_mask": non_rejected_mask,
        "agree_score": agree_score.astype(np.float32),
        "conflict_score": conflict_score.astype(np.float32),
        "occluded_score": occluded_score.astype(np.float32),
        "visible_score": visible_score.astype(np.float32),
        "vis_norm_triggered": np.asarray([vis_norm_triggered], dtype=bool),
        "signed_score": signed_score,
        "confidence_rank": confidence_rank,
        "agreements": agreements,
        "contradictions": contradictions,
        "occluded": occluded,
        "unknown": (valid.astype(np.uint16) * max(views - 1, 0))
        - agreements
        - contradictions
        - occluded,
        "valid": valid,
    }


def save_tri_state_visualization(
    output_dir: Path,
    images: np.ndarray,
    depth: np.ndarray,
    confidence_rank: np.ndarray,
    state: np.ndarray,
    image_names: list[str] | None = None,
    max_views: int = 8,
) -> list[Path]:
    """Export side-by-side PNG panels: RGB | Depth | Native Conf | SE-Gate Tri-State Map."""
    from PIL import Image

    output_dir.mkdir(parents=True, exist_ok=True)
    img_arr = np.asarray(images, dtype=np.float32)
    if img_arr.max() <= 1.5:
        img_arr = np.clip(img_arr * 255.0, 0.0, 255.0)
    img_u8 = img_arr[..., :3].astype(np.uint8)

    saved: list[Path] = []
    count = min(len(depth), max_views)
    for idx in range(count):
        rgb = img_u8[idx]
        d = depth[idx]
        valid = np.isfinite(d) & (d > 1e-6)
        if valid.any():
            lo, hi = np.percentile(d[valid], [2, 98])
            norm_d = np.clip((d - lo) / max(hi - lo, 1e-6), 0.0, 1.0)
        else:
            norm_d = np.zeros_like(d)
        # Turbo-like simple RGB ramp for depth (blue near -> yellow/red far)
        d_vis = np.zeros((*d.shape, 3), dtype=np.uint8)
        d_vis[..., 0] = np.clip(norm_d * 255.0, 0, 255).astype(np.uint8)
        d_vis[..., 1] = np.clip((1.0 - np.abs(norm_d - 0.5) * 2.0) * 255.0, 0, 255).astype(np.uint8)
        d_vis[..., 2] = np.clip((1.0 - norm_d) * 255.0, 0, 255).astype(np.uint8)
        d_vis[~valid] = 0

        conf_u8 = np.clip(confidence_rank[idx] * 255.0, 0.0, 255.0).astype(np.uint8)
        conf_vis = np.stack([conf_u8, conf_u8, conf_u8], axis=-1)

        # Tri-state overlay: Green=Corroborated, Amber=Unconfirmed(Ordinal), Red=Rejected(Masked)
        tri = np.zeros((*d.shape, 3), dtype=np.uint8)
        st = state[idx]
        tri[st == SupportState.CORROBORATED] = (46, 204, 113)
        tri[st == SupportState.UNCONFIRMED] = (241, 196, 15)
        tri[st == SupportState.REJECTED] = (231, 76, 60)
        tri_blend = (0.45 * rgb.astype(np.float32) + 0.55 * tri.astype(np.float32)).astype(np.uint8)

        panel = np.concatenate([rgb, d_vis, conf_vis, tri_blend], axis=1)
        stem = Path(image_names[idx]).stem if image_names and idx < len(image_names) else f"view_{idx:03d}"
        out_path = output_dir / f"se_gate_{stem}.png"
        Image.fromarray(panel).save(out_path)
        saved.append(out_path)
    return saved


def _image_names(path: Path) -> list[str]:
    names = [line.strip() for line in path.read_text(encoding="utf-8-sig").splitlines()]
    names = [name for name in names if name]
    if not names or len(set(names)) != len(names):
        raise ValueError(f"Expected nonempty, unique image names in {path}")
    return names


def build_support_maps_from_npz(
    input_path: Path,
    output_path: Path,
    *,
    train_images_list: Path,
    holdout_list: Path | None = None,
    agree_log_tolerance: float = 0.03,
    occlusion_log_tolerance: float = 0.06,
    min_agreements: int = 2,
    relative_confidence_quantile: float = 0.75,
) -> dict[str, np.ndarray]:
    """Build and save maps in the order used to produce a training-only DA3 archive."""
    train_names = _image_names(train_images_list)
    if holdout_list is not None and set(train_names).intersection(_image_names(holdout_list)):
        raise ValueError("Training manifest and holdout manifest overlap")
    if output_path.resolve() in {
        path.resolve() for path in (input_path, train_images_list, holdout_list) if path is not None
    }:
        raise ValueError("Output must use a different path from the input files")
    raw_sha256 = sha256_file(input_path)
    with np.load(input_path, allow_pickle=False) as data:
        depth = data["depth"]
        if not depth.ndim or len(train_names) != depth.shape[0]:
            raise ValueError("Ordered training manifest length differs from DA3 depth view count")
        maps = build_support_maps(
            depth,
            data["conf"],
            data["extrinsics"],
            data["intrinsics"],
            sky_mask=data["sky_mask"] if "sky_mask" in data else None,
            agree_log_tolerance=agree_log_tolerance,
            occlusion_log_tolerance=occlusion_log_tolerance,
            min_agreements=min_agreements,
            relative_confidence_quantile=relative_confidence_quantile,
        )
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=output_path.parent, suffix=".npz", delete=False) as staging:
        staging_path = Path(staging.name)
        try:
            np.savez_compressed(
                staging,
                **maps,
                image_names=np.asarray(train_names),
                raw_sha256=raw_sha256,
                agree_log_tolerance=agree_log_tolerance,
                occlusion_log_tolerance=occlusion_log_tolerance,
                min_agreements=min_agreements,
                relative_confidence_quantile=relative_confidence_quantile,
            )
            staging.close()
            staging_path.replace(output_path)
        finally:
            staging.close()
            staging_path.unlink(missing_ok=True)
    return maps


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw-npz", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument(
        "--train-images-list",
        required=True,
        type=Path,
        help="Ordered training image names used to produce the DA3 archive",
    )
    parser.add_argument("--holdout-list", type=Path, help="Optional split overlap check")
    parser.add_argument("--agree-log-tolerance", type=float, default=0.03)
    parser.add_argument("--occlusion-log-tolerance", type=float, default=0.06)
    parser.add_argument("--min-agreements", type=int, default=2)
    parser.add_argument("--relative-confidence-quantile", type=float, default=0.75)
    args = parser.parse_args()
    maps = build_support_maps_from_npz(
        args.raw_npz,
        args.output,
        train_images_list=args.train_images_list,
        holdout_list=args.holdout_list,
        agree_log_tolerance=args.agree_log_tolerance,
        occlusion_log_tolerance=args.occlusion_log_tolerance,
        min_agreements=args.min_agreements,
        relative_confidence_quantile=args.relative_confidence_quantile,
    )
    counts = np.bincount(maps["state"].ravel(), minlength=len(SupportState))
    print(" ".join(f"{state.name.lower()}={counts[state]}" for state in SupportState))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
