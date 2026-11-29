"""Unit tests for DA3 geometry purification and COLMAP points3D.bin injection."""

from __future__ import annotations

import shutil
import tempfile
import unittest
from pathlib import Path

import numpy as np

from src.workers.da3_to_colmap_init import (
    ColmapCamera,
    ColmapImage,
    ColmapPoint3D,
    apply_sim3,
    compute_depth_discontinuity_mask,
    inject_da3_into_registration,
    purify_da3_raw,
    purify_rgbd_frames_to_points,
    ransac_umeyama_sim3,
    read_cameras_bin,
    read_images_bin,
    read_points3d_bin,
    write_points3d_bin,
)


class Da3ToColmapInitTests(unittest.TestCase):
    def test_colmap_binary_roundtrip_on_dl3dv_registration(self) -> None:
        sparse_dir = Path("data/visual-quality/dl3dv-ssim-ab-6000/registration/sparse/0")
        if not (sparse_dir / "points3D.bin").is_file():
            self.skipTest("DL3DV registration asset not present locally")

        cameras = read_cameras_bin(sparse_dir / "cameras.bin")
        images = read_images_bin(sparse_dir / "images.bin")
        points = read_points3d_bin(sparse_dir / "points3D.bin")

        self.assertEqual(len(cameras), 1)
        self.assertEqual(len(images), 32)
        self.assertEqual(len(points), 4567)

        with tempfile.TemporaryDirectory() as tmp:
            out_bin = Path(tmp) / "points3D.bin"
            extra_xyz = np.array([[1.0, 2.0, 3.0], [-0.5, 0.25, 1.5]], dtype=np.float64)
            extra_rgb = np.array([[10, 20, 30], [200, 210, 220]], dtype=np.uint8)
            total = write_points3d_bin(out_bin, points, extra_xyz, extra_rgb)
            self.assertEqual(total, 4569)

            reloaded = read_points3d_bin(out_bin)
            self.assertEqual(len(reloaded), 4569)
            sample_pid = next(iter(points))
            np.testing.assert_allclose(reloaded[sample_pid].xyz, points[sample_pid].xyz)
            np.testing.assert_array_equal(reloaded[sample_pid].rgb, points[sample_pid].rgb)
            max_orig = max(points.keys())
            np.testing.assert_allclose(reloaded[max_orig + 1].xyz, extra_xyz[0])
            np.testing.assert_array_equal(reloaded[max_orig + 2].rgb, extra_rgb[1])

    def test_depth_discontinuity_erosion_masks_step_edge(self) -> None:
        depth = np.full((32, 32), 2.0, dtype=np.float64)
        depth[:, 16:] = 5.0  # Sharp step boundary between x=15 and x=16
        valid = np.ones_like(depth, dtype=bool)
        masked = compute_depth_discontinuity_mask(depth, valid, edge_grad_thresh=0.04, edge_erode_px=1)
        # Edge columns 15, 16 and 1-px dilated neighbors 14, 17 must be masked; interior stays clean.
        self.assertTrue(masked[:, 14:18].all())
        self.assertFalse(masked[:, :13].any())
        self.assertFalse(masked[:, 19:].any())

    def test_multiview_purification_rejects_floater_and_keeps_plane(self) -> None:
        v_count, h, w = 4, 48, 64
        fx = fy = 60.0
        cx, cy = 32.0, 24.0
        intrinsic = np.array([[fx, 0.0, cx], [0.0, fy, cy], [0.0, 0.0, 1.0]], dtype=np.float64)
        intrinsics = np.broadcast_to(intrinsic, (v_count, 3, 3)).copy()

        # Four cameras translating along X observing a fronto-parallel plane at Z = 3.0.
        extrinsics = np.zeros((v_count, 4, 4), dtype=np.float64)
        depths = np.full((v_count, h, w), 3.0, dtype=np.float64)
        confs = np.full((v_count, h, w), 2.0, dtype=np.float64)
        images = np.full((v_count, h, w, 3), 180, dtype=np.uint8)

        for i, x_shift in enumerate((-0.3, -0.1, 0.1, 0.3)):
            extrinsics[i] = np.eye(4, dtype=np.float64)
            extrinsics[i, 0, 3] = -x_shift

        # Inject a spurious flying pixel spike in view 0 only (inconsistent with views 1,2,3).
        depths[0, 24, 32] = 0.8
        confs[0, 24, 32] = 10.0

        with tempfile.TemporaryDirectory() as tmp:
            raw_path = Path(tmp) / "raw.npz"
            np.savez(raw_path, image=images, depth=depths, conf=confs, extrinsics=extrinsics, intrinsics=intrinsics)
            xyz, _, stats = purify_da3_raw(
                raw_path,
                mode="edge-preserving",
                target_points=800,
                edge_erode_px=2,
                conf_quantile=0.2,
                min_consistent_views=2,
                voxel_fraction=0.01,
            )
            self.assertGreater(len(xyz), 100)
            self.assertLessEqual(len(xyz), 800)
            # All kept points must lie on the true Z=3.0 plane, not the Z=0.8 floater.
            self.assertTrue(np.allclose(xyz[:, 2], 3.0, atol=1e-4))
            self.assertEqual(stats["mode"], "edge-preserving")

    def test_ransac_umeyama_sim3_recovers_transform_with_outliers(self) -> None:
        rng = np.random.default_rng(7)
        src = rng.uniform(-2.0, 2.0, size=(200, 3))
        true_s = 1.75
        angle = 0.4
        true_r = np.array([
            [np.cos(angle), -np.sin(angle), 0.0],
            [np.sin(angle), np.cos(angle), 0.0],
            [0.0, 0.0, 1.0],
        ])
        true_t = np.array([0.8, -1.2, 2.5])
        dst = apply_sim3(src, true_s, true_r, true_t)
        # Corrupt 20% of pairs as outliers.
        dst[:40] += rng.uniform(-10.0, 10.0, size=(40, 3))

        est_s, est_r, est_t, inliers = ransac_umeyama_sim3(src, dst, inlier_thresh=1e-3, seed=42)
        self.assertAlmostEqual(est_s, true_s, places=5)
        np.testing.assert_allclose(est_r, true_r, atol=1e-5)
        np.testing.assert_allclose(est_t, true_t, atol=1e-5)
        self.assertEqual(int(inliers[40:].sum()), 160)

    def test_rgbd_purification_removes_flying_pixels_and_subsamples(self) -> None:
        v_count, h, w = 2, 40, 40
        fx = fy = 50.0
        intrinsic = np.array([[fx, 0.0, 20.0], [0.0, fy, 20.0], [0.0, 0.0, 1.0]], dtype=np.float64)
        intrinsics = np.broadcast_to(intrinsic, (v_count, 3, 3)).copy()
        extrinsics = np.broadcast_to(np.eye(4, dtype=np.float64), (v_count, 4, 4)).copy()
        depths = np.full((v_count, h, w), 1.0, dtype=np.float64)
        depths[:, :, 20:] = 3.0  # Sharp step boundary at column 20
        images = np.full((v_count, h, w, 3), 120, dtype=np.uint8)

        xyz, rgb, stats = purify_rgbd_frames_to_points(
            depths, images, extrinsics, intrinsics, target_points=400, edge_erode_px=1
        )
        self.assertGreater(len(xyz), 50)
        self.assertLessEqual(len(xyz), 400)
        self.assertEqual(len(xyz), len(rgb))
        self.assertLess(stats["after_edge_erosion"], stats["base_valid_pixels"])

    def test_holdout_leakage_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            reg = root / "reg"
            (reg / "images").mkdir(parents=True)
            (reg / "sparse" / "0").mkdir(parents=True)
            with self.assertRaises(ValueError):
                inject_da3_into_registration(
                    reg,
                    root / "raw.npz",
                    ["00001.png", "00002.png"],
                    root / "out_reg",
                    holdout_names=["00001.png"],
                )


if __name__ == "__main__":
    unittest.main()
