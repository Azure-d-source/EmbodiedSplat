"""Unit tests for SE-DGS modules: B1 (SE-Gate), B2 (Online Gate), and C (DMOS Loss)."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

torch = pytest.importorskip("torch")

from src.workers.da3_geometry_losses import (  # noqa: E402
    compute_online_coevolution_weights,
    se_dgs_geometry_loss,
)
from src.workers.da3_support_maps import (  # noqa: E402
    SupportState,
    build_se_evidence_maps,
    save_tri_state_visualization,
)


def _synthetic_rig(
    depths: tuple[float, ...],
    offsets_x: tuple[float, ...],
    colors: tuple[tuple[float, float, float], ...],
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    n = len(depths)
    depth = np.broadcast_to(np.asarray(depths)[:, None, None], (n, 9, 11)).copy()
    conf = np.ones_like(depth)
    extrinsics = np.broadcast_to(np.eye(4)[:3], (n, 3, 4)).copy()
    extrinsics[:, 0, 3] = np.asarray(offsets_x, dtype=np.float64)
    intrinsic = np.array([[10.0, 0.0, 5.0], [0.0, 10.0, 4.0], [0.0, 0.0, 1.0]])
    intrinsics = np.broadcast_to(intrinsic, (n, 3, 3)).copy()
    images = np.zeros((n, 9, 11, 3), dtype=np.float32)
    for i, c in enumerate(colors):
        images[i] = np.asarray(c, dtype=np.float32)
    return depth, conf, extrinsics, intrinsics, images


def test_b1_photometric_rejects_false_geometric_coincidence() -> None:
    # 3 cameras at wide parallax viewing depth 2.0, but view 0 has a completely different color
    # (simulating an occluding wall seen through by DA3).
    same_color = _synthetic_rig(
        depths=(2.0, 2.0, 2.0),
        offsets_x=(0.0, 0.8, -0.8),
        colors=((0.5, 0.5, 0.5), (0.5, 0.5, 0.5), (0.5, 0.5, 0.5)),
    )
    wall_mismatch = _synthetic_rig(
        depths=(2.0, 2.0, 2.0),
        offsets_x=(0.0, 0.8, -0.8),
        colors=((0.95, 0.05, 0.05), (0.05, 0.05, 0.95), (0.05, 0.05, 0.95)),
    )
    good = build_se_evidence_maps(*same_color)
    bad = build_se_evidence_maps(*wall_mismatch)
    center = (0, 4, 5)
    assert good["state"][center] == SupportState.CORROBORATED
    assert good["absolute_weight"][center] > 0.5
    assert bad["agree_score"][center] < good["agree_score"][center] * 0.05
    assert bad["state"][center] == SupportState.UNCONFIRMED
    assert bad["absolute_weight"][center] == 0.0


def test_b1_parallax_gate_suppresses_stationary_duplicate_frames() -> None:
    # 4 views almost stationary (tiny baseline -> tiny ray angle < 1 deg) should NOT corroborate.
    stationary = _synthetic_rig(
        depths=(2.0, 2.0, 2.0, 2.0),
        offsets_x=(0.0, 0.005, 0.010, 0.015),
        colors=((0.4, 0.4, 0.4),) * 4,
    )
    maps = build_se_evidence_maps(*stationary, min_parallax_deg=12.0, min_agree_score=1.0)
    center = (0, 4, 5)
    assert maps["agree_score"][center] < 0.2
    assert maps["state"][center] == SupportState.UNCONFIRMED


def test_b1_visualization_exports_png(tmp_path: Path) -> None:
    rig = _synthetic_rig(
        depths=(2.0, 2.0, 2.0),
        offsets_x=(0.0, 0.8, -0.8),
        colors=((0.5, 0.6, 0.7),) * 3,
    )
    maps = build_se_evidence_maps(*rig)
    paths = save_tri_state_visualization(
        tmp_path, rig[4], rig[0], maps["confidence_rank"], maps["state"], max_views=2
    )
    assert len(paths) == 2
    assert all(p.exists() and p.stat().st_size > 100 for p in paths)


def test_b2_online_gate_suppresses_converged_disagreeing_pixels_and_detaches() -> None:
    static_w = torch.ones((4, 4))
    prior_d = torch.full((4, 4), 2.0)
    rendered_d = torch.full((4, 4), 2.0, requires_grad=True)
    # Top-left disagrees strongly in depth while RGB is perfectly converged
    rendered_d_mod = rendered_d.clone()
    rendered_d_mod[0, 0] = 3.0
    target_rgb = torch.full((4, 4, 3), 0.5)
    rendered_rgb = target_rgb.clone().requires_grad_()

    w_early = compute_online_coevolution_weights(
        static_w, rendered_d_mod, prior_d, rendered_rgb, target_rgb, eta=0.0
    )
    w_late = compute_online_coevolution_weights(
        static_w, rendered_d_mod, prior_d, rendered_rgb, target_rgb, eta=0.8
    )
    assert not w_late.requires_grad
    torch.testing.assert_close(w_early, static_w)
    # Disagreeing converged pixel should be strongly attenuated; agreeing pixels untouched
    assert w_late[0, 0].item() < 0.3
    assert w_late[3, 3].item() == pytest.approx(1.0, abs=1e-5)


def test_dmos_loss_routes_ordinal_blocks_rejected_and_flows_gradients() -> None:
    h, w = 12, 12
    rendered_d = torch.linspace(1.0, 2.0, h * w).reshape(h, w).requires_grad_()
    prior_d = torch.linspace(2.0, 1.0, h * w).reshape(h, w)  # reversed ordering
    abs_w = torch.zeros((h, w))
    abs_w[:4, :] = 1.0
    non_rej = torch.ones((h, w), dtype=torch.bool)
    non_rej[10:, :] = False  # bottom 2 rows rejected
    ord_target = torch.zeros((h, w), dtype=torch.bool)
    ord_target[4:10, :] = True
    rgb = torch.full((h, w, 3), 0.5)

    res = se_dgs_geometry_loss(
        rendered_d,
        prior_d,
        absolute_weights=abs_w,
        non_rejected_mask=non_rej,
        ordinal_target_mask=ord_target,
        rendered_rgb=rgb,
        target_rgb=rgb,
        intrinsics=(50.0, 50.0, 6.0, 6.0),
        eta=0.5,
        metric_strength=0.2,
        ordinal_strength=0.1,
        surface_strength=0.05,
        ordinal_strides=(2, 4),
    )
    assert res.total.item() > 0
    assert res.metric.item() > 0
    assert res.ordinal.item() > 0
    assert torch.isfinite(res.edge_normal)
    res.total.backward()
    assert rendered_d.grad is not None
    assert torch.isfinite(rendered_d.grad).all()

    # Also verify G5-grad mode runs cleanly
    rendered_d2 = rendered_d.detach().clone().requires_grad_()
    res_grad = se_dgs_geometry_loss(
        rendered_d2,
        prior_d,
        absolute_weights=abs_w,
        non_rejected_mask=non_rej,
        ordinal_target_mask=ord_target,
        use_grad_instead_of_ranking=True,
        ordinal_strides=(2, 4),
    )
    assert res_grad.ordinal.item() > 0
    res_grad.total.backward()
    assert torch.isfinite(rendered_d2.grad).all()


def test_tier2_opt_a_vis_normalized_corroboration_rescues_low_overlap_and_keeps_veto() -> None:
    # Two-view pair with good parallax: max possible agree_score is ~1.0 (< 1.2 default),
    # so default B1 leaves it UNCONFIRMED while Opt A rescues it via visibility ratio.
    two_view = _synthetic_rig(
        depths=(2.0, 2.0),
        offsets_x=(0.0, 0.8),
        colors=((0.5, 0.5, 0.5), (0.5, 0.5, 0.5)),
    )
    center = (0, 4, 5)
    orig = build_se_evidence_maps(*two_view, use_vis_normalized_corroboration=False)
    opt_a = build_se_evidence_maps(*two_view, use_vis_normalized_corroboration=True)
    assert orig["state"][center] == SupportState.UNCONFIRMED
    assert opt_a["state"][center] == SupportState.CORROBORATED
    assert opt_a["visible_score"][center] >= 0.6
    assert 0.3 < opt_a["absolute_weight"][center] < 0.7

    # Conflict veto MUST remain strictly enforced even when Opt A is enabled.
    conflict_rig = _synthetic_rig(
        depths=(2.0, 1.0, 2.0),
        offsets_x=(0.0, 0.3, -0.3),
        colors=((0.5, 0.5, 0.5),) * 3,
    )
    # View 1 depth=1.0 projects in front of view 0's surface=2.0 (at u=2.0 inside width=11) -> REJECTED.
    opt_a_conflict = build_se_evidence_maps(*conflict_rig, use_vis_normalized_corroboration=True)
    assert opt_a_conflict["state"][(1, 4, 5)] == SupportState.REJECTED
    assert opt_a_conflict["absolute_weight"][(1, 4, 5)] == 0.0


def test_tier2_opt_b_alpha_mask_suppresses_low_opacity_surface_loss() -> None:
    h, w = 10, 10
    # Create a bumpy depth field with non-zero normal smoothness loss
    yy, xx = torch.meshgrid(torch.arange(h), torch.arange(w), indexing="ij")
    bumpy = (2.0 + 0.02 * ((xx + yy) % 2).float()).requires_grad_()
    prior = torch.full((h, w), 2.0)
    abs_w = torch.zeros((h, w))
    non_rej = torch.ones((h, w), dtype=torch.bool)
    ord_target = torch.zeros((h, w), dtype=torch.bool)
    rgb = torch.full((h, w, 3), 0.5)
    low_alpha = torch.full((h, w), 0.3)

    unmasked = se_dgs_geometry_loss(
        bumpy,
        prior,
        absolute_weights=abs_w,
        non_rejected_mask=non_rej,
        ordinal_target_mask=ord_target,
        target_rgb=rgb,
        rendered_alpha=low_alpha,
        intrinsics=(50.0, 50.0, 5.0, 5.0),
        metric_strength=0.0,
        ordinal_strength=0.0,
        surface_strength=0.01,
        surface_alpha_threshold=0.0,
    )
    masked = se_dgs_geometry_loss(
        bumpy,
        prior,
        absolute_weights=abs_w,
        non_rejected_mask=non_rej,
        ordinal_target_mask=ord_target,
        target_rgb=rgb,
        rendered_alpha=low_alpha,
        intrinsics=(50.0, 50.0, 5.0, 5.0),
        metric_strength=0.0,
        ordinal_strength=0.0,
        surface_strength=0.01,
        surface_alpha_threshold=0.90,
    )
    assert unmasked.edge_normal.item() > 0.0
    assert masked.edge_normal.item() == 0.0


def test_v15_auto_vis_norm_activates_only_on_sparse_corroboration() -> None:
    # 2-view sparse overlap -> base_corr_ratio == 0.0 < 0.25 -> auto triggers Opt A rescue
    sparse_rig = _synthetic_rig(
        depths=(2.0, 2.0),
        offsets_x=(0.0, 0.8),
        colors=((0.5, 0.5, 0.5), (0.5, 0.5, 0.5)),
    )
    auto_sparse = build_se_evidence_maps(*sparse_rig, vis_norm_mode="auto", auto_corr_floor=0.25)
    assert bool(auto_sparse["vis_norm_triggered"][0]) is True
    assert auto_sparse["state"][(0, 4, 5)] == SupportState.CORROBORATED

    # 3-view rich overlap -> base_corr_ratio > 0.25 -> auto stays off and preserves strict B1
    dense_rig = _synthetic_rig(
        depths=(2.0, 2.0, 2.0),
        offsets_x=(0.0, 0.8, -0.8),
        colors=((0.5, 0.5, 0.5),) * 3,
    )
    auto_dense = build_se_evidence_maps(*dense_rig, vis_norm_mode="auto", auto_corr_floor=0.25)
    assert bool(auto_dense["vis_norm_triggered"][0]) is False
    assert auto_dense["state"][(0, 4, 5)] == SupportState.CORROBORATED


def test_torch_ews_rasterizer_gradients() -> None:
    from src.workers.se_dgs_torch_engine import rasterize_gaussians_rgb_ed

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    means = torch.tensor([[0.0, 0.0, 2.0], [0.2, -0.1, 2.4]], device=device, requires_grad=True)
    quats = torch.tensor([[1.0, 0.0, 0.0, 0.0]] * 2, device=device, requires_grad=True)
    scales = torch.full((2, 3), -2.5, device=device, requires_grad=True)
    opas = torch.zeros((2,), device=device, requires_grad=True)
    sh0 = torch.full((2, 1, 3), 0.5, device=device, requires_grad=True)
    w2c = torch.eye(4, device=device)
    K = torch.tensor([[64.0, 0.0, 32.0], [0.0, 64.0, 32.0], [0.0, 0.0, 1.0]], device=device)

    rgb, depth, alpha = rasterize_gaussians_rgb_ed(
        means, quats, scales, opas, sh0, w2c, K, 64, 64, max_per_tile=16
    )
    assert rgb.shape == (64, 64, 3)
    assert depth.shape == (64, 64)
    assert alpha.shape == (64, 64)
    (rgb.mean() + depth.mean()).backward()
    assert means.grad is not None and torch.isfinite(means.grad).all()
    assert sh0.grad is not None and torch.isfinite(sh0.grad).all()


def test_real_specimen_resolver_uses_real_assets_only() -> None:
    from src.engines.adapters.specimen_synth import VALID_PRESETS, resolve_specimen_assets

    seen_glbs: set[bytes] = set()
    for preset in sorted(VALID_PRESETS):
        item = resolve_specimen_assets(preset)
        glb = item["glb_bytes"]
        sog = item["sog_bytes"]
        assert isinstance(glb, bytes) and glb[:4] == b"glTF" and len(glb) > 100_000
        assert isinstance(sog, bytes) and len(sog) > 10_000
        assert int(item["point_count"]) >= 14_000  # type: ignore[arg-type]
        seen_glbs.add(glb[:64] + len(glb).to_bytes(8, "little"))
    assert len(seen_glbs) == 5


def test_se_dgs_artifact_collector_includes_se_gate_panels(tmp_path: Path) -> None:
    from src.engines.adapters.se_dgs import _collect_se_dgs_artifacts

    (tmp_path / "scene.sog").write_bytes(b"sog-data")
    (tmp_path / "scene.glb").write_bytes(b"glTF-data")
    se_dir = tmp_path / "se_gate"
    se_dir.mkdir()
    (se_dir / "se_gate_view_000.png").write_bytes(b"png-bytes")

    arts = _collect_se_dgs_artifacts(tmp_path)
    by_name = {a.filename: a for a in arts}
    assert "scene.sog" in by_name
    assert "scene.glb" in by_name
    assert "se_gate_view_000.png" in by_name
    assert by_name["se_gate_view_000.png"].kind == "se_gate_panel"
    assert by_name["se_gate_view_000.png"].media_type == "image/png"
