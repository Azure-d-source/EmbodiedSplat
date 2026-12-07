from __future__ import annotations

import pytest

torch = pytest.importorskip("torch")

from src.workers.da3_geometry_losses import da3_geometry_loss  # noqa: E402


def test_absolute_loss_normalizes_weights_and_keeps_prior_fixed() -> None:
    rendered = torch.tensor([[0.10, 0.30], [0.40, 9.0]]).exp().requires_grad_()
    prior = torch.tensor([[1.0, 1.0], [1.0, float("nan")]], requires_grad=True)
    weights = torch.tensor([[2.0, 0.0], [1.0, 500.0]], requires_grad=True)

    uniform = da3_geometry_loss(rendered, prior, mode="uniform-absolute")
    weighted = da3_geometry_loss(
        rendered, prior, mode="confidence-only-absolute", absolute_weights=weights
    )

    assert uniform.absolute.item() == pytest.approx((0.005 + 0.025 + 0.035) / 3)
    assert weighted.total.item() == pytest.approx((2 * 0.005 + 0.035) / 3)
    assert weighted.relative.item() == 0
    weighted.total.backward()
    assert prior.grad is None
    assert weights.grad is None
    assert rendered.grad.tolist()[0][1] == rendered.grad.tolist()[1][1] == 0


def test_relative_loss_respects_order_scale_contrast_and_endpoint_weights() -> None:
    rendered = torch.tensor([[0.0, -0.10, -0.10, 0.0]]).exp().requires_grad_()
    prior = torch.tensor([[0.0, 0.30, 0.31, 0.71]]).exp()
    weights = torch.tensor([[0.25, 1.0, 1.0, 1.0]])

    result = da3_geometry_loss(rendered, prior, mode="relative-only", relative_weights=weights)
    rescaled = da3_geometry_loss(
        2 * rendered, 10 * prior, mode="relative-only", relative_weights=weights
    )

    assert result.relative.item() == pytest.approx(0.25 * (0.1 + 0.1) / 1.25)
    assert result.relative.item() == pytest.approx(rescaled.relative.item())
    result.total.backward()
    assert rendered.grad[0, 0] > 0
    assert rendered.grad[0, 1] < 0


def test_relative_loss_uses_horizontal_and_vertical_pairs_without_wraparound() -> None:
    prior = torch.tensor([[0.0, 0.0], [0.2, 0.2]]).exp()
    rendered = torch.tensor([[0.0, 0.0], [-0.2, -0.2]]).exp()
    result = da3_geometry_loss(rendered, prior, mode="relative-only")
    assert result.relative.item() == pytest.approx(0.30)


def test_relative_strides_use_endpoint_weights_and_skip_out_of_bounds() -> None:
    prior = torch.tensor([[0.0, 0.0, 0.05]]).exp()
    rendered = torch.tensor([[0.0, 0.0, -0.05]]).exp().requires_grad_()
    weights = torch.tensor([[1.0, 0.0, 1.0]])
    local = da3_geometry_loss(rendered, prior, mode="relative-only", relative_weights=weights)
    multiscale = da3_geometry_loss(
        rendered, prior, mode="relative-only", relative_weights=weights, relative_strides=(1, 2, 4)
    )

    assert local.relative.item() == 0
    assert multiscale.relative.item() == pytest.approx(0.10)
    multiscale.total.backward()
    assert rendered.grad[0, 0] > 0
    assert rendered.grad[0, 1] == 0
    assert rendered.grad[0, 2] < 0


@pytest.mark.parametrize("shape", [(1, 1), (2, 3)])
def test_empty_supervision_returns_finite_zero_with_zero_gradient(shape: tuple[int, int]) -> None:
    rendered = torch.full(shape, float("inf"), requires_grad=True)
    prior = torch.full(shape, float("nan"))
    weights = torch.full(shape, float("inf"))

    result = da3_geometry_loss(
        rendered, prior, mode="mixed", absolute_weights=weights, relative_weights=weights
    )

    assert all(term.item() == 0 for term in result)
    result.total.backward()
    torch.testing.assert_close(rendered.grad, torch.zeros_like(rendered))


def test_mode_controls_and_default_rgb_only_behavior() -> None:
    rendered = torch.tensor([[2.0, 1.0]], requires_grad=True)
    prior = torch.tensor([[1.0, 2.0]])
    weights = torch.ones_like(prior)

    with pytest.raises(ValueError, match="Absolute weights are required"):
        da3_geometry_loss(rendered, prior, mode="corroborated-absolute")
    rgb = da3_geometry_loss(rendered, mode="rgb-only")
    mixed = da3_geometry_loss(
        rendered,
        prior,
        mode="mixed",
        absolute_weights=weights,
        absolute_strength=2,
        relative_strength=3,
    )
    separate_absolute = da3_geometry_loss(
        rendered, prior, mode="corroborated-absolute", absolute_weights=weights
    )
    separate_relative = da3_geometry_loss(rendered, prior, mode="relative-only")

    assert rgb.total.item() == 0
    assert mixed.absolute.item() == separate_absolute.absolute.item()
    assert mixed.relative.item() == separate_relative.relative.item()
    assert mixed.total.item() == pytest.approx(
        2 * separate_absolute.total.item() + 3 * separate_relative.total.item()
    )
