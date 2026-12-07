"""Research losses for fixed-pose Gaussian splatting with a frozen depth prior."""

from __future__ import annotations

import math
from typing import Literal, NamedTuple

import torch
from torch import Tensor
from torch.nn import functional as F

GeometryLossMode = Literal[
    "rgb-only",
    "uniform-absolute",
    "confidence-only-absolute",
    "corroborated-absolute",
    "relative-only",
    "mixed",
]

_WEIGHTED_ABSOLUTE = {"confidence-only-absolute", "corroborated-absolute", "mixed"}
_RELATIVE = {"relative-only", "mixed"}


class GeometryLosses(NamedTuple):
    total: Tensor
    absolute: Tensor
    relative: Tensor


class SEDGSGeometryLosses(NamedTuple):
    """Decomposed SE-DGS DMOS loss components."""

    total: Tensor
    metric: Tensor
    ordinal: Tensor
    edge_normal: Tensor
    effective_metric_coverage: Tensor


def _pixel_weights(weights: Tensor | None, valid: Tensor, dtype: torch.dtype) -> Tensor:
    if weights is None:
        return valid.to(dtype)
    if weights.shape != valid.shape:
        raise ValueError("Weight maps must match the depth shape [..., H, W]")
    weights = weights.detach().to(device=valid.device, dtype=dtype)
    valid = valid & torch.isfinite(weights) & (weights > 0)
    return torch.where(valid, weights, 0)


def _weighted_mean(weighted_sum: Tensor, weight_sum: Tensor) -> Tensor:
    return weighted_sum / torch.where(weight_sum > 0, weight_sum, 1)


def _relative_order_loss(
    rendered_log: Tensor,
    prior_log: Tensor,
    weights: Tensor,
    contrast_floor: float,
    margin_cap: float,
    strides: tuple[int, ...],
) -> Tensor:
    weighted_sum = weights.new_zeros(())
    weight_sum = weights.new_zeros(())
    # Count each horizontal and vertical pair once and normalize over all strides.
    for axis in (-2, -1):
        for stride in strides:
            count = weights.shape[axis] - stride
            if count <= 0:
                continue
            rendered_gap = rendered_log.narrow(axis, stride, count) - rendered_log.narrow(
                axis, 0, count
            )
            prior_gap = prior_log.narrow(axis, stride, count) - prior_log.narrow(axis, 0, count)
            contrast = prior_gap.abs()
            margin = contrast.clamp_max(margin_cap)
            endpoint_weights = torch.minimum(
                weights.narrow(axis, 0, count), weights.narrow(axis, stride, count)
            )
            pair_weights = endpoint_weights * (contrast > 0) * (contrast >= contrast_floor)
            loss = F.relu(margin - prior_gap.sign() * rendered_gap)
            weighted_sum = weighted_sum + (loss * pair_weights).sum()
            weight_sum = weight_sum + pair_weights.sum()
    return _weighted_mean(weighted_sum, weight_sum)


def da3_geometry_loss(
    rendered_depth: Tensor,
    prior_depth: Tensor | None = None,
    *,
    mode: GeometryLossMode,
    absolute_weights: Tensor | None = None,
    relative_weights: Tensor | None = None,
    absolute_strength: float = 1.0,
    relative_strength: float = 1.0,
    huber_delta: float = 0.10,
    contrast_floor: float = 0.02,
    margin_cap: float = 0.10,
    relative_strides: tuple[int, ...] = (1,),
) -> GeometryLosses:
    """Return the weighted total and unscaled, independently normalized geometry terms.

    Depths and weights have matching shape ``[..., H, W]``. Absolute supervision expects
    prior depth aligned to the renderer's camera depth units. The relative term operates
    on local log-depth ordering, which is invariant to a positive global depth scale.
    Unweighted modes use unit weights at all finite, positive depth pairs. The weighted
    absolute modes require the caller's chosen confidence or corroboration map. Supplying
    relative weights selects a subset or reweights pairs by their lower endpoint weight.
    Strides are positive pixel offsets on the renderer's depth grid.
    Depth priors and weight maps stay fixed during differentiation.
    """
    if rendered_depth.ndim < 2 or not rendered_depth.is_floating_point():
        raise ValueError("Rendered depth must be a floating point tensor of shape [..., H, W]")
    dtype = torch.float64 if rendered_depth.dtype == torch.float64 else torch.float32
    rendered_depth = rendered_depth.to(dtype)
    # An empty view has a zero-sized sum with a valid, entirely zero render gradient.
    zero = rendered_depth[..., :0].sum()
    if mode == "rgb-only":
        return GeometryLosses(total=zero, absolute=zero, relative=zero)

    use_absolute = mode == "uniform-absolute" or mode in _WEIGHTED_ABSOLUTE
    use_relative = mode in _RELATIVE
    if not (use_absolute or use_relative):
        raise ValueError(f"Unknown geometry loss mode: {mode!r}")
    if prior_depth is None or prior_depth.shape != rendered_depth.shape:
        raise ValueError("Prior depth must match the rendered depth shape [..., H, W]")
    if mode in _WEIGHTED_ABSOLUTE and absolute_weights is None:
        raise ValueError(f"Absolute weights are required for {mode!r}")
    for value in (absolute_strength, relative_strength, contrast_floor):
        if not math.isfinite(value) or value < 0:
            raise ValueError("Loss strengths and contrast_floor must be finite and nonnegative")
    for value in (huber_delta, margin_cap):
        if not math.isfinite(value) or value <= 0:
            raise ValueError("huber_delta and margin_cap must be finite and positive")
    if use_relative and (
        not relative_strides
        or any(type(stride) is not int or stride < 1 for stride in relative_strides)
        or len(set(relative_strides)) != len(relative_strides)
    ):
        raise ValueError("Relative strides must be distinct positive integers")

    prior_depth = prior_depth.detach().to(device=rendered_depth.device, dtype=dtype)
    valid = (
        torch.isfinite(rendered_depth)
        & (rendered_depth > 0)
        & torch.isfinite(prior_depth)
        & (prior_depth > 0)
    )
    minimum = torch.finfo(dtype).tiny
    rendered_log = torch.where(valid, rendered_depth, 1).clamp_min(minimum).log()
    prior_log = torch.where(valid, prior_depth, 1).clamp_min(minimum).log()

    absolute = zero
    if use_absolute:
        weights = _pixel_weights(
            None if mode == "uniform-absolute" else absolute_weights, valid, dtype
        )
        errors = F.huber_loss(rendered_log, prior_log, reduction="none", delta=huber_delta)
        absolute = _weighted_mean((errors * weights).sum(), weights.sum())

    relative = zero
    if use_relative:
        weights = _pixel_weights(relative_weights, valid, dtype)
        relative = zero + _relative_order_loss(
            rendered_log, prior_log, weights, contrast_floor, margin_cap, relative_strides
        )
    return GeometryLosses(
        total=absolute_strength * absolute + relative_strength * relative,
        absolute=absolute,
        relative=relative,
    )


def compute_online_coevolution_weights(
    static_absolute_weights: Tensor,
    rendered_depth: Tensor,
    prior_depth: Tensor,
    rendered_rgb: Tensor,
    target_rgb: Tensor,
    *,
    eta: float = 0.0,
    rgb_sigma: float = 0.05,
    depth_sigma: float = 0.08,
) -> Tensor:
    """Module B2: Render-Prior Co-Evolution Gate.

    During early optimization (eta == 0), returns static_absolute_weights unchanged so DA3
    corroborated anchors stabilize sparse geometry. During later optimization (eta > 0),
    smoothly suppresses static prior weight where multi-view RGB has already converged
    (low RGB L1 error) yet disagrees with the frozen DA3 depth (e.g. blurred prior edges).
    Always detached from the autograd graph.
    """
    weights = static_absolute_weights.detach()
    if eta <= 0.0:
        return weights
    if not 0.0 <= eta <= 1.0:
        raise ValueError("eta must lie in [0, 1]")
    if rgb_sigma <= 0.0 or depth_sigma <= 0.0:
        raise ValueError("rgb_sigma and depth_sigma must be positive")

    with torch.no_grad():
        rgb_err = (rendered_rgb.detach() - target_rgb.detach()).abs().mean(dim=-1)
        rgb_converged = torch.exp(-rgb_err / rgb_sigma)

        valid = (
            torch.isfinite(rendered_depth)
            & (rendered_depth > 1e-6)
            & torch.isfinite(prior_depth)
            & (prior_depth > 1e-6)
        )
        r_log = torch.where(valid, rendered_depth.detach(), 1.0).clamp_min(1e-6).log()
        p_log = torch.where(valid, prior_depth.detach(), 1.0).clamp_min(1e-6).log()
        depth_disagree = 1.0 - torch.exp(-(r_log - p_log).abs() / depth_sigma)

        suppression = (eta * rgb_converged * depth_disagree).clamp(0.0, 0.95)
        return weights * (1.0 - suppression)


def _pairwise_routed_order_or_grad_loss(
    rendered_log: Tensor,
    prior_log: Tensor,
    valid: Tensor,
    non_rejected_mask: Tensor,
    ordinal_target_mask: Tensor,
    confidence_rank: Tensor | None,
    *,
    contrast_floor: float,
    margin_cap: float,
    strides: tuple[int, ...],
    use_grad_instead_of_ranking: bool = False,
) -> Tensor:
    """Pairwise-weighted multi-stride ordinal hinge (or relative gradient) loss.

    A pair (p, q) is active iff:
      - both endpoints are finite/valid and NOT rejected (free-space conflict),
      - at least one endpoint lies in ordinal_target_mask (e.g. UNCONFIRMED/occluded),
      - |prior_log(q) - prior_log(p)| >= contrast_floor.
    """
    dtype = rendered_log.dtype
    weighted_sum = rendered_log.new_zeros(())
    weight_sum = rendered_log.new_zeros(())
    non_rej = valid & non_rejected_mask.detach().to(device=valid.device, dtype=torch.bool)
    target = valid & ordinal_target_mask.detach().to(device=valid.device, dtype=torch.bool)
    if confidence_rank is not None:
        conf = confidence_rank.detach().to(device=valid.device, dtype=dtype).clamp(0.1, 1.0)
    else:
        conf = torch.ones_like(rendered_log)

    for axis in (-2, -1):
        for stride in strides:
            count = rendered_log.shape[axis] - stride
            if count <= 0:
                continue
            r0 = rendered_log.narrow(axis, 0, count)
            r1 = rendered_log.narrow(axis, stride, count)
            p0 = prior_log.narrow(axis, 0, count)
            p1 = prior_log.narrow(axis, stride, count)
            nr0 = non_rej.narrow(axis, 0, count)
            nr1 = non_rej.narrow(axis, stride, count)
            t0 = target.narrow(axis, 0, count)
            t1 = target.narrow(axis, stride, count)
            c0 = conf.narrow(axis, 0, count)
            c1 = conf.narrow(axis, stride, count)

            rendered_gap = r1 - r0
            prior_gap = p1 - p0
            contrast = prior_gap.abs()
            eligible = nr0 & nr1 & (t0 | t1) & (contrast >= contrast_floor)
            pair_w = (
                eligible.to(dtype)
                * torch.sqrt(c0 * c1)
                * (contrast / max(margin_cap, 1e-6)).clamp(0.25, 1.0)
            )
            if use_grad_instead_of_ranking:
                pair_loss = F.huber_loss(
                    rendered_gap, prior_gap, reduction="none", delta=margin_cap
                )
            else:
                margin = contrast.clamp_max(margin_cap)
                pair_loss = F.relu(margin - prior_gap.sign() * rendered_gap)

            weighted_sum = weighted_sum + (pair_loss * pair_w).sum()
            weight_sum = weight_sum + pair_w.sum()

    return _weighted_mean(weighted_sum, weight_sum)


def depth_to_surface_normals(
    depth: Tensor,
    fx: float,
    fy: float,
    cx: float,
    cy: float,
) -> Tensor:
    """Compute differentiable camera-space unit normals [H-1, W-1, 3] from rendered depth [H, W]."""
    h, w = depth.shape[-2], depth.shape[-1]
    device, dtype = depth.device, depth.dtype
    yy, xx = torch.meshgrid(
        torch.arange(h, device=device, dtype=dtype),
        torch.arange(w, device=device, dtype=dtype),
        indexing="ij",
    )
    x = (xx - cx) / max(fx, 1e-6) * depth
    y = (yy - cy) / max(fy, 1e-6) * depth
    pts = torch.stack((x, y, depth), dim=-1)  # [..., H, W, 3]
    dx = pts[..., :-1, 1:, :] - pts[..., :-1, :-1, :]
    dy = pts[..., 1:, :-1, :] - pts[..., :-1, :-1, :]
    normals = torch.cross(dy, dx, dim=-1)
    norm = torch.linalg.norm(normals, dim=-1, keepdim=True).clamp_min(1e-6)
    return normals / norm


def edge_aware_depth_normal_loss(
    rendered_depth: Tensor,
    target_rgb: Tensor,
    *,
    fx: float,
    fy: float,
    cx: float,
    cy: float,
    valid: Tensor,
    rendered_normals: Tensor | None = None,
    rendered_alpha: Tensor | None = None,
    alpha_threshold: float = 0.0,
    edge_sigma: float = 0.08,
    depth_jump_threshold: float = 0.05,
) -> Tensor:
    """Edge-aware surface normal consistency loss (DMOS surface term).

    If rendered_normals [H, W, 3] is provided, aligns depth-derived normals against
    rendered Gaussian normals on non-edge continuous surfaces. Otherwise enforces
    edge-masked local normal smoothness on depth-derived normals to eliminate surface
    staircasing and bumpy floaters without blurring object boundaries.
    """
    h, w = rendered_depth.shape[-2], rendered_depth.shape[-1]
    if h < 3 or w < 3:
        return rendered_depth[..., :0].sum()

    dtype = rendered_depth.dtype
    rgb = target_rgb.detach().to(device=rendered_depth.device, dtype=dtype)
    if rendered_alpha is not None and alpha_threshold > 0.0:
        alpha_mask = rendered_alpha.detach().to(device=valid.device) >= alpha_threshold
        valid = valid & alpha_mask
    n_depth = depth_to_surface_normals(
        rendered_depth.clamp_min(1e-6), fx, fy, cx, cy
    )  # [H-1, W-1, 3]

    v_quad = valid[..., :-1, :-1] & valid[..., :-1, 1:] & valid[..., 1:, :-1]
    log_d = torch.where(valid, rendered_depth.detach(), 1.0).clamp_min(1e-6).log()
    d_jump = torch.maximum(
        (log_d[..., :-1, 1:] - log_d[..., :-1, :-1]).abs(),
        (log_d[..., 1:, :-1] - log_d[..., :-1, :-1]).abs(),
    )
    no_jump = d_jump < depth_jump_threshold

    rgb_grad = (
        (rgb[..., :-1, 1:, :] - rgb[..., :-1, :-1, :]).abs().mean(dim=-1)
        + (rgb[..., 1:, :-1, :] - rgb[..., :-1, :-1, :]).abs().mean(dim=-1)
    ) * 0.5
    edge_w = torch.exp(-rgb_grad / max(edge_sigma, 1e-6))

    if rendered_normals is not None:
        rn = rendered_normals[..., :-1, :-1, :].to(dtype)
        rn = rn / torch.linalg.norm(rn, dim=-1, keepdim=True).clamp_min(1e-6)
        w_map = (v_quad & no_jump).to(dtype) * edge_w
        cos_sim = (n_depth * rn).sum(dim=-1).clamp(-1.0, 1.0)
        return _weighted_mean(((1.0 - cos_sim) * w_map).sum(), w_map.sum())

    # Self-consistency: smooth surface normals on continuous non-edge patches
    nx_valid = v_quad[..., :, :-1] & v_quad[..., :, 1:] & no_jump[..., :, :-1] & no_jump[..., :, 1:]
    ny_valid = v_quad[..., :-1, :] & v_quad[..., 1:, :] & no_jump[..., :-1, :] & no_jump[..., 1:, :]
    wx = nx_valid.to(dtype) * torch.minimum(edge_w[..., :, :-1], edge_w[..., :, 1:])
    wy = ny_valid.to(dtype) * torch.minimum(edge_w[..., :-1, :], edge_w[..., 1:, :])

    loss_x = 1.0 - (n_depth[..., :, :-1, :] * n_depth[..., :, 1:, :]).sum(dim=-1).clamp(-1.0, 1.0)
    loss_y = 1.0 - (n_depth[..., :-1, :, :] * n_depth[..., 1:, :, :]).sum(dim=-1).clamp(-1.0, 1.0)
    return _weighted_mean((loss_x * wx).sum() + (loss_y * wy).sum(), wx.sum() + wy.sum())


def se_dgs_geometry_loss(
    rendered_depth: Tensor,
    prior_depth: Tensor,
    *,
    absolute_weights: Tensor,
    non_rejected_mask: Tensor,
    ordinal_target_mask: Tensor,
    confidence_rank: Tensor | None = None,
    rendered_rgb: Tensor | None = None,
    target_rgb: Tensor | None = None,
    rendered_normals: Tensor | None = None,
    rendered_alpha: Tensor | None = None,
    intrinsics: tuple[float, float, float, float] | None = None,
    eta: float = 0.0,
    metric_strength: float = 0.2,
    ordinal_strength: float = 0.05,
    surface_strength: float = 0.01,
    # Opt B alpha masking (>0, e.g. 0.90) was falsified on T4 (-1.08 dB hazy veil on sim_corner);
    # keep 0.0 default and retain param only for reproducibility.
    surface_alpha_threshold: float = 0.0,
    huber_delta: float = 0.10,
    contrast_floor: float = 0.02,
    margin_cap: float = 0.10,
    ordinal_strides: tuple[int, ...] = (4, 8, 16),
    use_grad_instead_of_ranking: bool = False,
) -> SEDGSGeometryLosses:
    """Full SE-DGS DMOS Loss combining B2 online gating + Metric + Ordinal + Edge-Normal."""
    if rendered_depth.ndim != 2 or not rendered_depth.is_floating_point():
        raise ValueError("rendered_depth must be a 2D floating point tensor [H, W]")
    dtype = torch.float64 if rendered_depth.dtype == torch.float64 else torch.float32
    rendered_depth = rendered_depth.to(dtype)
    prior_depth = prior_depth.detach().to(device=rendered_depth.device, dtype=dtype)
    zero = rendered_depth[:0, :0].sum()

    valid = (
        torch.isfinite(rendered_depth)
        & (rendered_depth > 1e-6)
        & torch.isfinite(prior_depth)
        & (prior_depth > 1e-6)
    )
    rendered_log = torch.where(valid, rendered_depth, 1.0).clamp_min(1e-6).log()
    prior_log = torch.where(valid, prior_depth, 1.0).clamp_min(1e-6).log()

    w_abs = _pixel_weights(absolute_weights, valid, dtype)
    if eta > 0.0 and rendered_rgb is not None and target_rgb is not None:
        w_abs = compute_online_coevolution_weights(
            w_abs, rendered_depth, prior_depth, rendered_rgb, target_rgb, eta=eta
        )

    metric = zero
    if metric_strength > 0.0:
        err = F.huber_loss(rendered_log, prior_log, reduction="none", delta=huber_delta)
        metric = _weighted_mean((err * w_abs).sum(), w_abs.sum())

    ordinal = zero
    if ordinal_strength > 0.0:
        ordinal = _pairwise_routed_order_or_grad_loss(
            rendered_log,
            prior_log,
            valid,
            non_rejected_mask,
            ordinal_target_mask,
            confidence_rank,
            contrast_floor=contrast_floor,
            margin_cap=margin_cap,
            strides=ordinal_strides,
            use_grad_instead_of_ranking=use_grad_instead_of_ranking,
        )

    edge_normal = zero
    if surface_strength > 0.0 and target_rgb is not None and intrinsics is not None:
        fx, fy, cx, cy = intrinsics
        edge_normal = edge_aware_depth_normal_loss(
            rendered_depth,
            target_rgb,
            fx=fx,
            fy=fy,
            cx=cx,
            cy=cy,
            valid=valid,
            rendered_normals=rendered_normals,
            rendered_alpha=rendered_alpha,
            alpha_threshold=surface_alpha_threshold,
        )

    total = metric_strength * metric + ordinal_strength * ordinal + surface_strength * edge_normal
    eff_cov = w_abs.sum() / valid.to(dtype).sum().clamp_min(1.0)
    return SEDGSGeometryLosses(
        total=total,
        metric=metric,
        ordinal=ordinal,
        edge_normal=edge_normal,
        effective_metric_coverage=eff_cov.detach(),
    )
