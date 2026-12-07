import hashlib
from pathlib import Path

import numpy as np
import pytest

from src.workers.da3_support_maps import (
    SupportState,
    build_support_maps,
    build_support_maps_from_npz,
)


def _camera_inputs(*depths: float) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    depth = np.broadcast_to(np.asarray(depths)[:, None, None], (len(depths), 7, 9)).copy()
    confidence = np.ones_like(depth)
    confidence[0, 3, 4] = 2.0
    extrinsics = np.broadcast_to(np.eye(4)[:3], (len(depths), 3, 4)).copy()
    extrinsics[:, 0, 3] = np.linspace(0, 0.2, len(depths))
    intrinsic = np.array([[10.0, 0.0, 4.0], [0.0, 10.0, 3.0], [0.0, 0.0, 1.0]])
    intrinsics = np.broadcast_to(intrinsic, (len(depths), 3, 3))
    return depth, confidence, extrinsics, intrinsics


def test_occlusion_counts_as_missing_evidence_and_preserves_corroboration() -> None:
    maps = build_support_maps(*_camera_inputs(2.0, 1.0, 2.0, 2.0))
    pixel = (0, 3, 4)
    assert maps["agreements"][pixel] == 2
    assert maps["occluded"][pixel] == 1
    assert maps["contradictions"][pixel] == 0
    assert maps["unknown"][pixel] == 0
    assert maps["state"][pixel] == SupportState.CORROBORATED
    assert maps["absolute_weight"][pixel] == 1
    assert maps["relative_weight"][pixel] == 0


def test_observable_contradiction_vetoes_other_agreements() -> None:
    maps = build_support_maps(*_camera_inputs(2.0, 3.0, 2.0, 2.0))
    pixel = (0, 3, 4)
    assert maps["agreements"][pixel] == 2
    assert maps["contradictions"][pixel] == 1
    assert maps["occluded"][pixel] == 0
    assert maps["state"][pixel] == SupportState.REJECTED
    assert maps["absolute_weight"][pixel] == 0
    assert maps["relative_weight"][pixel] == 0


def test_depth_jumps_leave_high_confidence_source_unconfirmed() -> None:
    depth, confidence, extrinsics, intrinsics = _camera_inputs(2.0, 3.0)
    depth[1, :, :5] = 1.0
    maps = build_support_maps(depth, confidence, extrinsics, intrinsics)
    center = (0, 3, 4)
    assert maps["state"][center] == SupportState.UNCONFIRMED
    assert maps["unknown"][center] == 1
    assert maps["relative_weight"][center] == maps["confidence_rank"][center] > 0.75
    assert maps["relative_weight"][0, 3, 3] == 0
    assert maps["unknown"][0, 3, -1] == 1  # Projects outside the second camera.


def test_npz_binds_order_and_rejects_overlap(tmp_path: Path) -> None:
    depth, confidence, extrinsics, intrinsics = _camera_inputs(2.0, 2.0)
    raw, support = tmp_path / "raw.npz", tmp_path / "support.npz"
    train, holdout = tmp_path / "train.txt", tmp_path / "holdout.txt"
    np.savez(
        raw,
        depth=depth,
        conf=confidence,
        extrinsics=extrinsics,
        intrinsics=intrinsics,
    )
    train.write_text("b.png\na.png\n", encoding="utf-8")
    holdout.write_text("a.png\n", encoding="utf-8")
    with pytest.raises(ValueError, match="overlap"):
        build_support_maps_from_npz(raw, support, train_images_list=train, holdout_list=holdout)
    holdout.write_text("c.png\n", encoding="utf-8")
    build_support_maps_from_npz(raw, support, train_images_list=train, holdout_list=holdout)
    with np.load(support, allow_pickle=False) as archive:
        assert archive["image_names"].tolist() == ["b.png", "a.png"]
        assert archive["raw_sha256"].item() == hashlib.sha256(raw.read_bytes()).hexdigest()
        assert archive["agreements"][0, 3, 4] == 1
