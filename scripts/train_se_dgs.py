"""SE-DGS (Signed-Evidence Dual-Granularity 3DGS) trainer and ablation runner built on gsplat.

Supports both prepared Nerfstudio/Round2 datasets (sim_r7, sim_corner, coffee_room, koivu, ...)
and COLMAP datasets (Cheese25). Designed for fair, reproducible 7-group ablations (G0..G5 + G5_grad)
on cloud Linux A100 / RTX 5090 GPUs while exporting standard .ply assets compatible with SOG / SuperSplat.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import struct
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from src.workers.da3_geometry_losses import da3_geometry_loss, se_dgs_geometry_loss
from src.workers.da3_support_maps import (
    SupportState,
    build_se_evidence_maps,
    build_support_maps,
    save_tri_state_visualization,
)

ABLATION_MODES = (
    "G0_rgb",
    "G1_uniform",
    "G2_conf",
    "G3_v1_signed",
    "G4_se_gate",
    "G5_se_dgs",
    "G5_grad",
)


@dataclass
class CameraFrame:
    name: str
    image_path: Path
    depth_path: Path | None
    w2c: np.ndarray  # (4, 4) float32 OpenCV world-to-camera
    K: np.ndarray  # (3, 3) float32 intrinsics at loaded image resolution
    width: int
    height: int
    rgb: np.ndarray  # (H, W, 3) float32 in [0, 1]
    gt_depth: np.ndarray | None  # (H, W) float32 meters or None


# ---------------------------------------------------------------------------
# Minimal PLY & COLMAP binary/text readers & standard 3DGS PLY writer
# ---------------------------------------------------------------------------

def _read_ply_xyz_rgb(ply_path: Path) -> tuple[np.ndarray, np.ndarray]:
    """Read xyz and optional rgb from ASCII or binary_little_endian PLY without extra deps."""
    raw = ply_path.read_bytes()
    header_end = raw.find(b"end_header\n")
    sep_len = len(b"end_header\n")
    if header_end < 0:
        header_end = raw.find(b"end_header\r\n")
        sep_len = len(b"end_header\r\n")
    if header_end < 0:
        raise ValueError(f"Invalid PLY header: {ply_path}")
    header_lines = raw[:header_end].decode("ascii", errors="ignore").splitlines()
    body = raw[header_end + sep_len :]

    fmt = "ascii"
    vertex_count = 0
    in_vertex = False
    props: list[tuple[str, str]] = []
    for line in header_lines:
        parts = line.strip().split()
        if not parts:
            continue
        if parts[0] == "format":
            fmt = parts[1]
        elif parts[0] == "element":
            in_vertex = parts[1] == "vertex"
            if in_vertex:
                vertex_count = int(parts[2])
        elif parts[0] == "property" and in_vertex and parts[1] != "list":
            props.append((parts[1], parts[2]))

    prop_names = [name for _, name in props]
    type_map = {
        "char": "i1", "int8": "i1",
        "uchar": "u1", "uint8": "u1",
        "short": "i2", "int16": "i2",
        "ushort": "u2", "uint16": "u2",
        "int": "i4", "int32": "i4",
        "uint": "u4", "uint32": "u4",
        "float": "f4", "float32": "f4",
        "double": "f8", "float64": "f8",
    }

    if fmt == "ascii":
        text_lines = body.decode("ascii", errors="ignore").splitlines()[:vertex_count]
        data = np.loadtxt(text_lines, dtype=np.float32)
        if data.ndim == 1:
            data = data[None, :]
        ix = [prop_names.index(k) for k in ("x", "y", "z")]
        xyz = data[:, ix].astype(np.float32)
        if all(k in prop_names for k in ("red", "green", "blue")):
            ic = [prop_names.index(k) for k in ("red", "green", "blue")]
            rgb = data[:, ic].astype(np.float32)
            if rgb.max() > 1.5:
                rgb /= 255.0
        else:
            rgb = np.full_like(xyz, 0.5)
        return xyz, np.clip(rgb, 0.0, 1.0)

    if fmt != "binary_little_endian":
        raise ValueError(f"Unsupported PLY format '{fmt}' in {ply_path}")
    dtype = np.dtype([(name, "<" + type_map[t]) for t, name in props])
    arr = np.frombuffer(body, dtype=dtype, count=vertex_count)
    xyz = np.stack([arr["x"], arr["y"], arr["z"]], axis=-1).astype(np.float32)
    if all(k in prop_names for k in ("red", "green", "blue")):
        rgb = np.stack([arr["red"], arr["green"], arr["blue"]], axis=-1).astype(np.float32)
        if rgb.max() > 1.5:
            rgb /= 255.0
    else:
        rgb = np.full_like(xyz, 0.5)
    return xyz, np.clip(rgb, 0.0, 1.0)


def _qvec2rotmat(qvec: np.ndarray) -> np.ndarray:
    w, x, y, z = qvec
    return np.array(
        [
            [1 - 2 * y * y - 2 * z * z, 2 * x * y - 2 * z * w, 2 * x * z + 2 * y * w],
            [2 * x * y + 2 * z * w, 1 - 2 * x * x - 2 * z * z, 2 * y * z - 2 * x * w],
            [2 * x * z - 2 * y * w, 2 * y * z + 2 * x * w, 1 - 2 * x * x - 2 * y * y],
        ],
        dtype=np.float64,
    )


def _read_colmap_cameras_bin(path: Path) -> dict[int, tuple[int, int, np.ndarray]]:
    model_num_params = {0: 3, 1: 4, 2: 4, 3: 5, 4: 8, 5: 8, 6: 12}
    cams: dict[int, tuple[int, int, np.ndarray]] = {}
    with path.open("rb") as f:
        num = struct.unpack("<Q", f.read(8))[0]
        for _ in range(num):
            cam_id, model_id, width, height = struct.unpack("<iiQQ", f.read(24))
            n_params = model_num_params.get(model_id, 4)
            params = struct.unpack(f"<{n_params}d", f.read(8 * n_params))
            if model_id in (0, 2, 3):  # SIMPLE_PINHOLE / SIMPLE_RADIAL / RADIAL
                fx = fy = params[0]
                cx, cy = params[1], params[2]
            else:  # PINHOLE / OPENCV / etc.
                fx, fy, cx, cy = params[0], params[1], params[2], params[3]
            K = np.array([[fx, 0.0, cx], [0.0, fy, cy], [0.0, 0.0, 1.0]], dtype=np.float32)
            cams[cam_id] = (int(width), int(height), K)
    return cams


def _read_colmap_images_bin(path: Path) -> dict[str, tuple[int, np.ndarray]]:
    imgs: dict[str, tuple[int, np.ndarray]] = {}
    with path.open("rb") as f:
        num = struct.unpack("<Q", f.read(8))[0]
        for _ in range(num):
            _img_id = struct.unpack("<i", f.read(4))[0]
            qvec = np.array(struct.unpack("<4d", f.read(32)), dtype=np.float64)
            tvec = np.array(struct.unpack("<3d", f.read(24)), dtype=np.float64)
            cam_id = struct.unpack("<i", f.read(4))[0]
            name_bytes = bytearray()
            while True:
                ch = f.read(1)
                if not ch or ch == b"\x00":
                    break
                name_bytes.extend(ch)
            name = name_bytes.decode("utf-8")
            num_pts2d = struct.unpack("<Q", f.read(8))[0]
            f.seek(num_pts2d * 24, 1)
            w2c = np.eye(4, dtype=np.float32)
            w2c[:3, :3] = _qvec2rotmat(qvec)
            w2c[:3, 3] = tvec
            imgs[name] = (cam_id, w2c)
    return imgs


def _read_colmap_points3d_bin(path: Path) -> tuple[np.ndarray, np.ndarray]:
    xyzs, rgbs = [], []
    with path.open("rb") as f:
        num = struct.unpack("<Q", f.read(8))[0]
        for _ in range(num):
            _pid = struct.unpack("<Q", f.read(8))[0]
            xyz = struct.unpack("<3d", f.read(24))
            rgb = struct.unpack("<3B", f.read(3))
            _err = struct.unpack("<d", f.read(8))[0]
            track_len = struct.unpack("<Q", f.read(8))[0]
            f.seek(track_len * 8, 1)
            xyzs.append(xyz)
            rgbs.append([c / 255.0 for c in rgb])
    return np.asarray(xyzs, dtype=np.float32), np.asarray(rgbs, dtype=np.float32)


def export_standard_3dgs_ply(
    out_path: Path,
    means: np.ndarray,
    sh0: np.ndarray,
    shN: np.ndarray,
    opacities: np.ndarray,
    scales: np.ndarray,
    quats: np.ndarray,
) -> None:
    """Export standard binary little-endian 3DGS PLY compatible with SuperSplat / SOG."""
    n = means.shape[0]
    f_dc = sh0.reshape(n, 3).astype(np.float32)
    f_rest = shN.transpose(0, 2, 1).reshape(n, -1).astype(np.float32) if shN.size else np.zeros((n, 0), np.float32)
    op = opacities.reshape(n, 1).astype(np.float32)
    sc = scales.reshape(n, 3).astype(np.float32)
    q = quats.reshape(n, 4).astype(np.float32)
    q = q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-8)
    normals = np.zeros((n, 3), dtype=np.float32)

    cols = [
        ("x", "float"), ("y", "float"), ("z", "float"),
        ("nx", "float"), ("ny", "float"), ("nz", "float"),
        ("f_dc_0", "float"), ("f_dc_1", "float"), ("f_dc_2", "float"),
    ]
    for i in range(f_rest.shape[1]):
        cols.append((f"f_rest_{i}", "float"))
    cols.append(("opacity", "float"))
    cols.extend([("scale_0", "float"), ("scale_1", "float"), ("scale_2", "float")])
    cols.extend([("rot_0", "float"), ("rot_1", "float"), ("rot_2", "float"), ("rot_3", "float")])

    header = [
        "ply",
        "format binary_little_endian 1.0",
        f"element vertex {n}",
        *[f"property {t} {name}" for name, t in cols],
        "end_header\n",
    ]
    packed = np.concatenate([means.astype(np.float32), normals, f_dc, f_rest, op, sc, q], axis=1)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("wb") as f:
        f.write("\n".join(header).encode("ascii"))
        f.write(np.ascontiguousarray(packed, dtype="<f4").tobytes())


# ---------------------------------------------------------------------------
# Dataset loader supporting both prepared Nerfstudio and COLMAP layouts
# ---------------------------------------------------------------------------

def _load_rgb_and_depth(
    img_path: Path, depth_path: Path | None, max_side: int | None
) -> tuple[np.ndarray, np.ndarray | None, float, float]:
    with Image.open(img_path) as im:
        im = im.convert("RGB")
        orig_w, orig_h = im.size
        if max_side and max(orig_w, orig_h) > max_side:
            scale = max_side / max(orig_w, orig_h)
            new_w, new_h = max(1, round(orig_w * scale)), max(1, round(orig_h * scale))
            im = im.resize((new_w, new_h), Image.Resampling.LANCZOS)
        else:
            new_w, new_h = orig_w, orig_h
        rgb = np.asarray(im, dtype=np.float32) / 255.0

    gt_depth: np.ndarray | None = None
    if depth_path is not None and depth_path.exists():
        with Image.open(depth_path) as dim:
            raw_d = np.asarray(dim)
        if raw_d.dtype == np.uint16:
            d = raw_d.astype(np.float32) / 1000.0
        else:
            d = raw_d.astype(np.float32)
        if d.shape != (new_h, new_w):
            d_img = Image.fromarray(d, mode="F").resize((new_w, new_h), Image.Resampling.NEAREST)
            d = np.asarray(d_img, dtype=np.float32)
        gt_depth = d
    return rgb, gt_depth, new_w / orig_w, new_h / orig_h


def load_dataset(
    scene_dir: Path,
    train_views: int | None,
    max_side: int | None = None,
    train_list_override: Path | None = None,
    holdout_list_override: Path | None = None,
) -> tuple[list[CameraFrame], list[CameraFrame], np.ndarray, np.ndarray]:
    """Load train frames, test frames, and initial seed point cloud (xyz, rgb)."""
    if (scene_dir / "transforms.json").exists() and (scene_dir / "dataset.json").exists():
        ds = json.loads((scene_dir / "dataset.json").read_text(encoding="utf-8"))
        tf = json.loads((scene_dir / "transforms.json").read_text(encoding="utf-8"))
        frames_by_name = {Path(f["file_path"]).name: f for f in tf["frames"]}

        if train_list_override is not None:
            train_names = [x.strip() for x in train_list_override.read_text(encoding="utf-8").splitlines() if x.strip()]
        else:
            train_cands = sorted(v["name"] for v in ds["views"] if v["split"] == "train")
            if train_views is not None and train_views < len(train_cands):
                indices = np.arange(train_views) * len(train_cands) // train_views
                train_names = [train_cands[i] for i in indices]
            else:
                train_names = train_cands

        if holdout_list_override is not None:
            test_names = [x.strip() for x in holdout_list_override.read_text(encoding="utf-8").splitlines() if x.strip()]
        elif (scene_dir / "holdout_same.txt").exists() and (scene_dir / "holdout_same.txt").stat().st_size > 0:
            test_names = [
                Path(x.strip()).name
                for x in (scene_dir / "holdout_same.txt").read_text(encoding="utf-8").splitlines()
                if x.strip()
            ]
        else:
            test_names = sorted(v["name"] for v in ds["views"] if v["split"] == "test")

        overlap = set(train_names).intersection(test_names)
        if overlap:
            raise ValueError(f"Train/test split leakage detected: {sorted(overlap)[:5]}")

        flip = np.diag([1.0, -1.0, -1.0, 1.0])

        def _build(names: list[str]) -> list[CameraFrame]:
            out = []
            for name in names:
                if name not in frames_by_name:
                    continue
                f = frames_by_name[name]
                img_p = scene_dir / f["file_path"]
                dep_p = (scene_dir / f["depth_file_path"]) if f.get("depth_file_path") else None
                rgb, gt_d, sx, sy = _load_rgb_and_depth(img_p, dep_p, max_side)
                c2w = np.asarray(f["transform_matrix"], dtype=np.float64)
                w2c = np.linalg.inv(c2w @ flip).astype(np.float32)
                K = np.array(
                    [
                        [f["fl_x"] * sx, 0.0, f["cx"] * sx],
                        [0.0, f["fl_y"] * sy, f["cy"] * sy],
                        [0.0, 0.0, 1.0],
                    ],
                    dtype=np.float32,
                )
                out.append(CameraFrame(name, img_p, dep_p, w2c, K, rgb.shape[1], rgb.shape[0], rgb, gt_d))
            return out

        ply_path = scene_dir / tf.get("ply_file_path", "sparse/0/points3D.ply")
        if not ply_path.exists():
            ply_path = scene_dir / "sparse" / "0" / "points3D.ply"
        xyz, rgb_pts = _read_ply_xyz_rgb(ply_path)
        return _build(train_names), _build(test_names), xyz, rgb_pts

    # COLMAP layout (e.g. Cheese25)
    colmap_root = scene_dir / "colmap_da3_init" if (scene_dir / "colmap_da3_init").exists() else scene_dir
    sparse_dir = colmap_root / "sparse" / "0"
    cams = _read_colmap_cameras_bin(sparse_dir / "cameras.bin")
    imgs = _read_colmap_images_bin(sparse_dir / "images.bin")
    xyz, rgb_pts = _read_colmap_points3d_bin(sparse_dir / "points3D.bin")

    train_file = train_list_override or (scene_dir / "train_images.txt")
    holdout_file = holdout_list_override or (scene_dir / "holdout.txt")
    train_names = [Path(x.strip()).name for x in train_file.read_text(encoding="utf-8").splitlines() if x.strip()]
    test_names = [Path(x.strip()).name for x in holdout_file.read_text(encoding="utf-8").splitlines() if x.strip()]
    if set(train_names).intersection(test_names):
        raise ValueError("COLMAP train/holdout split overlap detected")
    if train_views is not None and train_views < len(train_names):
        indices = np.arange(train_views) * len(train_names) // train_views
        train_names = [train_names[i] for i in indices]

    def _build_colmap(names: list[str]) -> list[CameraFrame]:
        out = []
        for name in names:
            cam_id, w2c = imgs[name]
            _, _, K_orig = cams[cam_id]
            img_p = colmap_root / "images" / name
            rgb, _, sx, sy = _load_rgb_and_depth(img_p, None, max_side)
            K = K_orig.copy()
            K[0, 0] *= sx
            K[0, 2] *= sx
            K[1, 1] *= sy
            K[1, 2] *= sy
            out.append(CameraFrame(name, img_p, None, w2c, K, rgb.shape[1], rgb.shape[0], rgb, None))
        return out

    return _build_colmap(train_names), _build_colmap(test_names), xyz, rgb_pts


# ---------------------------------------------------------------------------
# DA3 prior loading or on-the-fly inference (strictly training views only!)
# ---------------------------------------------------------------------------

def load_or_compute_da3_priors(
    train_frames: list[CameraFrame],
    da3_raw_path: Path | None,
    run_da3: bool,
    da3_model: str,
    save_raw_to: Path | None = None,
) -> dict[str, np.ndarray]:
    """Load cached DA3 raw.npz or run DA3-BASE strictly on training views."""
    if da3_raw_path is not None and da3_raw_path.exists():
        with np.load(da3_raw_path, allow_pickle=False) as data:
            raw = {k: data[k] for k in data.files}
        names_file = da3_raw_path.parent / "train-images.txt"
        if names_file.exists():
            cached_names = [Path(x.strip()).name for x in names_file.read_text(encoding="utf-8").splitlines() if x.strip()]
            expected = [f.name for f in train_frames]
            if cached_names != expected:
                # Reindex if expected is a strict subset of cached_names
                name_to_idx = {n: i for i, n in enumerate(cached_names)}
                if all(n in name_to_idx for n in expected):
                    sel = [name_to_idx[n] for n in expected]
                    for k in ("depth", "conf", "extrinsics", "intrinsics", "image", "sky", "sky_mask"):
                        if k in raw:
                            raw[k] = raw[k][sel]
                else:
                    raise ValueError(
                        f"DA3 cache train-images.txt mismatch: cached={cached_names[:4]} vs train={expected[:4]}"
                    )
        if len(raw["depth"]) != len(train_frames):
            raise ValueError(f"DA3 raw view count {len(raw['depth'])} != train views {len(train_frames)}")
        return raw

    if not run_da3:
        raise FileNotFoundError(
            "No --da3-raw archive found and --run-da3 was not set. Provide --da3-raw or enable --run-da3."
        )

    from depth_anything_3.api import DepthAnything3  # type: ignore

    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = DepthAnything3.from_pretrained(da3_model).to(device)
    ext = np.stack([f.w2c for f in train_frames], axis=0)
    intr = np.stack([f.K for f in train_frames], axis=0)
    pred = model.inference(
        [str(f.image_path) for f in train_frames],
        extrinsics=ext,
        intrinsics=intr,
        align_to_input_ext_scale=True,
        process_res=504,
        ref_view_strategy="first",
        export_dir=None,
    )
    raw = {
        "depth": np.asarray(pred.depth, dtype=np.float32),
        "conf": np.asarray(pred.conf, dtype=np.float32),
        "extrinsics": np.asarray(pred.extrinsics, dtype=np.float32),
        "intrinsics": np.asarray(pred.intrinsics, dtype=np.float32),
        "image": np.asarray(pred.processed_images, dtype=np.uint8),
    }
    if getattr(pred, "sky", None) is not None:
        raw["sky"] = np.asarray(pred.sky, dtype=bool)
    if save_raw_to is not None:
        save_raw_to.parent.mkdir(parents=True, exist_ok=True)
        np.savez_compressed(save_raw_to, **raw)
        (save_raw_to.parent / "train-images.txt").write_text(
            "\n".join(f.name for f in train_frames) + "\n", encoding="utf-8"
        )
    return raw


def _resize_map(arr: np.ndarray, h: int, w: int, is_mask: bool = False) -> np.ndarray:
    if arr.shape == (h, w):
        return arr
    t = torch.from_numpy(arr.astype(np.float32))[None, None]
    mode = "nearest" if is_mask else "bilinear"
    out = F.interpolate(t, size=(h, w), mode=mode, align_corners=False if mode == "bilinear" else None)
    res = out[0, 0].numpy()
    return res > 0.5 if is_mask else res


# ---------------------------------------------------------------------------
# Vectorized pure-PyTorch SSIM & Metrics
# ---------------------------------------------------------------------------

def _gaussian_window(window_size: int, sigma: float, channels: int, device: torch.device) -> torch.Tensor:
    coords = torch.arange(window_size, dtype=torch.float32, device=device) - window_size // 2
    g = torch.exp(-(coords ** 2) / (2 * sigma ** 2))
    g = g / g.sum()
    w2d = g[:, None] @ g[None, :]
    return w2d.expand(channels, 1, window_size, window_size).contiguous()


def ssim_map(img1: torch.Tensor, img2: torch.Tensor, window_size: int = 11) -> torch.Tensor:
    """Compute SSIM on [H, W, 3] tensors in [0, 1]."""
    x = img1.permute(2, 0, 1).unsqueeze(0)
    y = img2.permute(2, 0, 1).unsqueeze(0)
    c = x.shape[1]
    win = _gaussian_window(window_size, 1.5, c, x.device)
    pad = window_size // 2
    mu1 = F.conv2d(x, win, padding=pad, groups=c)
    mu2 = F.conv2d(y, win, padding=pad, groups=c)
    mu1_sq, mu2_sq, mu12 = mu1 * mu1, mu2 * mu2, mu1 * mu2
    s1 = F.conv2d(x * x, win, padding=pad, groups=c) - mu1_sq
    s2 = F.conv2d(y * y, win, padding=pad, groups=c) - mu2_sq
    s12 = F.conv2d(x * y, win, padding=pad, groups=c) - mu12
    c1, c2 = 0.01 ** 2, 0.03 ** 2
    num = (2 * mu12 + c1) * (2 * s12 + c2)
    den = (mu1_sq + mu2_sq + c1) * (s1 + s2 + c2)
    return (num / den.clamp_min(1e-8)).mean()


def compute_depth_metrics(pred_depth: np.ndarray, gt_depth: np.ndarray) -> dict[str, float]:
    valid = np.isfinite(gt_depth) & (gt_depth > 1e-3) & np.isfinite(pred_depth) & (pred_depth > 1e-3)
    if not valid.any():
        return {"valid_px": 0}
    p = pred_depth[valid]
    g = gt_depth[valid]
    abs_err = np.abs(p - g)
    log_err = np.abs(np.log(p) - np.log(g))

    # Boundary error: pixels adjacent to a >= 4% GT log-depth jump
    log_g = np.log(np.where(valid, gt_depth, 1.0))
    edge = np.zeros_like(valid)
    gx = np.abs(log_g[:, 1:] - log_g[:, :-1]) >= 0.04
    gy = np.abs(log_g[1:, :] - log_g[:-1, :]) >= 0.04
    edge[:, 1:] |= gx & valid[:, 1:] & valid[:, :-1]
    edge[:, :-1] |= gx & valid[:, 1:] & valid[:, :-1]
    edge[1:, :] |= gy & valid[1:, :] & valid[:-1, :]
    edge[:-1, :] |= gy & valid[1:, :] & valid[:-1, :]
    edge_mask = valid & edge
    edge_mae = float(np.abs(pred_depth[edge_mask] - gt_depth[edge_mask]).mean()) if edge_mask.any() else float("nan")

    return {
        "valid_px": int(valid.sum()),
        "depth_mae_m": float(abs_err.mean()),
        "depth_rmse_m": float(np.sqrt((abs_err ** 2).mean())),
        "depth_abs_rel": float((abs_err / g).mean()),
        "depth_log_mae": float(log_err.mean()),
        "depth_edge_mae_m": edge_mae,
    }


def _colorize_depth(d: np.ndarray, lo: float, hi: float) -> np.ndarray:
    valid = np.isfinite(d) & (d > 1e-4)
    n = np.clip((d - lo) / max(hi - lo, 1e-6), 0.0, 1.0)
    vis = np.zeros((*d.shape, 3), dtype=np.uint8)
    vis[..., 0] = (n * 255).astype(np.uint8)
    vis[..., 1] = ((1.0 - np.abs(n - 0.5) * 2.0) * 255).astype(np.uint8)
    vis[..., 2] = ((1.0 - n) * 255).astype(np.uint8)
    vis[~valid] = 0
    return vis


# ---------------------------------------------------------------------------
# Main SE-DGS gsplat training loop
# ---------------------------------------------------------------------------

def _init_gaussians(xyz: np.ndarray, rgb: np.ndarray, device: torch.device) -> tuple[dict[str, torch.nn.Parameter], float]:
    from scipy.spatial import cKDTree

    pts = torch.from_numpy(xyz.astype(np.float32))
    cols = torch.from_numpy(rgb.astype(np.float32)).clamp(0.0, 1.0)
    # Scene extent
    center = pts.mean(dim=0)
    scene_scale = float(torch.linalg.norm(pts - center, dim=1).quantile(0.9).item())
    scene_scale = max(scene_scale, 1.0)

    tree = cKDTree(xyz)
    dists, _ = tree.query(xyz, k=min(4, len(xyz)))
    avg_dist = np.clip(dists[:, 1:].mean(axis=1), 1e-4, scene_scale * 0.2)
    scales = torch.log(torch.from_numpy(avg_dist.astype(np.float32)))[:, None].repeat(1, 3)

    n = len(xyz)
    quats = torch.zeros((n, 4), dtype=torch.float32)
    quats[:, 0] = 1.0
    opacities = torch.logit(torch.full((n,), 0.1, dtype=torch.float32))

    c0 = 0.28209479177387814
    sh0 = ((cols - 0.5) / c0)[:, None, :]  # [N, 1, 3]
    shN = torch.zeros((n, 15, 3), dtype=torch.float32)  # degree 3

    params = {
        "means": torch.nn.Parameter(pts.to(device)),
        "scales": torch.nn.Parameter(scales.to(device)),
        "quats": torch.nn.Parameter(quats.to(device)),
        "opacities": torch.nn.Parameter(opacities.to(device)),
        "sh0": torch.nn.Parameter(sh0.to(device)),
        "shN": torch.nn.Parameter(shN.to(device)),
    }
    return params, scene_scale


def train_and_evaluate(args: argparse.Namespace) -> dict[str, Any]:
    from gsplat import DefaultStrategy, rasterization

    torch.manual_seed(args.seed)
    np.random.seed(args.seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    args.output_dir.mkdir(parents=True, exist_ok=True)

    train_frames, test_frames, init_xyz, init_rgb = load_dataset(
        args.scene_dir,
        train_views=args.train_views,
        max_side=args.max_side,
        train_list_override=args.train_list,
        holdout_list_override=args.holdout_list,
    )
    print(
        f"[SE-DGS] mode={args.mode} scene={args.scene_dir.name} "
        f"train={len(train_frames)} test={len(test_frames)} seed_pts={len(init_xyz)}"
    )

    # Prepare DA3 priors and evidence maps strictly on training views
    t_prep = time.perf_counter()
    priors_per_view: list[dict[str, torch.Tensor]] = []
    evidence_stats: dict[str, Any] = {}
    if args.mode != "G0_rgb":
        raw = load_or_compute_da3_priors(
            train_frames,
            da3_raw_path=args.da3_raw,
            run_da3=args.run_da3,
            da3_model=args.da3_model,
            save_raw_to=args.save_da3_raw,
        )
        sky = raw.get("sky", raw.get("sky_mask", None))
        if args.mode == "G3_v1_signed":
            ev = build_support_maps(
                raw["depth"], raw["conf"], raw["extrinsics"], raw["intrinsics"], sky_mask=sky
            )
            ev["ordinal_target_mask"] = ev["state"] == SupportState.UNCONFIRMED
            ev["non_rejected_mask"] = ev["valid"] & (ev["state"] != SupportState.REJECTED)
        else:
            vis_mode = "always" if args.vis_norm_corr else args.vis_norm_mode
            ev = build_se_evidence_maps(
                raw["depth"],
                raw["conf"],
                raw["extrinsics"],
                raw["intrinsics"],
                raw.get("image"),
                sky_mask=sky,
                photo_sigma=args.photo_sigma,
                min_parallax_deg=args.min_parallax_deg,
                max_good_deg=args.max_good_deg,
                min_agree_score=args.min_agree_score,
                max_conflict_score=args.max_conflict_score,
                vis_norm_mode=vis_mode,
                auto_corr_floor=args.auto_corr_floor,
                min_visible_score=args.min_vis_score,
                min_vis_agree_ratio=args.min_vis_agree_ratio,
            )

        counts = np.bincount(ev["state"].ravel(), minlength=len(SupportState))
        valid_tot = max(1, int(ev["valid"].sum()))
        evidence_stats = {
            "corroborated_pct": round(100.0 * counts[SupportState.CORROBORATED] / valid_tot, 2),
            "unconfirmed_pct": round(100.0 * counts[SupportState.UNCONFIRMED] / valid_tot, 2),
            "rejected_pct": round(100.0 * counts[SupportState.REJECTED] / valid_tot, 2),
            "vis_norm_triggered": bool(ev.get("vis_norm_triggered", [False])[0]),
            "prep_seconds": round(time.perf_counter() - t_prep, 3),
        }
        if args.mode in ("G4_se_gate", "G5_se_dgs") and "image" in raw:
            save_tri_state_visualization(
                args.output_dir / "se_gate_visuals",
                raw["image"],
                raw["depth"],
                ev["confidence_rank"],
                ev["state"],
                image_names=[f.name for f in train_frames],
                max_views=min(8, len(train_frames)),
            )

        for i, frame in enumerate(train_frames):
            h, w = frame.height, frame.width
            d_i = _resize_map(raw["depth"][i], h, w, is_mask=False)
            c_i = _resize_map(ev["confidence_rank"][i], h, w, is_mask=False)
            abs_i = _resize_map(ev["absolute_weight"][i], h, w, is_mask=False)
            nr_i = _resize_map(ev["non_rejected_mask"][i], h, w, is_mask=True)
            ot_i = _resize_map(ev["ordinal_target_mask"][i], h, w, is_mask=True)
            priors_per_view.append(
                {
                    "depth": torch.from_numpy(d_i).to(device),
                    "conf_rank": torch.from_numpy(c_i).to(device),
                    "abs_w": torch.from_numpy(abs_i).to(device),
                    "non_rej": torch.from_numpy(nr_i).to(device),
                    "ord_target": torch.from_numpy(ot_i).to(device),
                }
            )

    # Move training images and cameras to GPU
    train_tensors = [
        (
            torch.from_numpy(f.w2c).to(device)[None],
            torch.from_numpy(f.K).to(device)[None],
            torch.from_numpy(f.rgb).to(device),
            f.width,
            f.height,
            (float(f.K[0, 0]), float(f.K[1, 1]), float(f.K[0, 2]), float(f.K[1, 2])),
        )
        for f in train_frames
    ]

    params, scene_scale = _init_gaussians(init_xyz, init_rgb, device)
    optimizers = {
        "means": torch.optim.Adam([params["means"]], lr=1.6e-4 * scene_scale, eps=1e-15),
        "scales": torch.optim.Adam([params["scales"]], lr=5e-3, eps=1e-15),
        "quats": torch.optim.Adam([params["quats"]], lr=1e-3, eps=1e-15),
        "opacities": torch.optim.Adam([params["opacities"]], lr=5e-2, eps=1e-15),
        "sh0": torch.optim.Adam([params["sh0"]], lr=2.5e-3, eps=1e-15),
        "shN": torch.optim.Adam([params["shN"]], lr=2.5e-3 / 20.0, eps=1e-15),
    }
    lr_sched = torch.optim.lr_scheduler.ExponentialLR(
        optimizers["means"], gamma=(0.01) ** (1.0 / max(args.steps, 1))
    )

    strategy = DefaultStrategy(
        refine_start_iter=500,
        refine_stop_iter=int(args.steps * 0.65),
        refine_every=100,
        reset_every=3000,
        grow_grad2d=0.0002,
        prune_opa=0.005,
        verbose=False,
    )
    strategy_state = strategy.initialize_state(scene_scale=scene_scale)

    t_train = time.perf_counter()
    log_rows: list[dict[str, Any]] = []
    for step in range(1, args.steps + 1):
        view_idx = int(torch.randint(0, len(train_tensors), (1,)).item())
        w2c, K, gt_rgb, w, h, intr_tuple = train_tensors[view_idx]
        sh_degree = min(3, step // 1000)
        colors = torch.cat([params["sh0"], params["shN"]], dim=1)

        renders, alphas, info = rasterization(
            means=params["means"],
            quats=F.normalize(params["quats"], dim=-1),
            scales=torch.exp(params["scales"].clamp(-10.0, 4.0)),
            opacities=torch.sigmoid(params["opacities"]),
            colors=colors,
            viewmats=w2c,
            Ks=K,
            width=w,
            height=h,
            sh_degree=sh_degree,
            render_mode="RGB+ED",
            packed=False,
        )
        strategy.step_pre_backward(params=params, optimizers=optimizers, state=strategy_state, step=step, info=info)

        pred_rgb = renders[0, ..., :3].clamp(0.0, 1.0)
        pred_depth = renders[0, ..., 3]
        pred_alpha = alphas[0, ..., 0]

        l1 = F.l1_loss(pred_rgb, gt_rgb)
        loss_rgb = 0.8 * l1 + 0.2 * (1.0 - ssim_map(pred_rgb, gt_rgb))
        loss_geo = loss_rgb.new_zeros(())
        m_val, o_val, s_val, eta_val, cov_val = 0.0, 0.0, 0.0, 0.0, 0.0

        if args.mode != "G0_rgb" and step >= args.geo_start_step:
            p = priors_per_view[view_idx]
            if args.mode == "G1_uniform":
                g = da3_geometry_loss(
                    pred_depth, p["depth"], mode="uniform-absolute", absolute_strength=args.lambda_metric
                )
                loss_geo = g.total
                m_val, cov_val = float(g.absolute.item()), 1.0
            elif args.mode == "G2_conf":
                g = da3_geometry_loss(
                    pred_depth,
                    p["depth"],
                    mode="confidence-only-absolute",
                    absolute_weights=p["conf_rank"],
                    absolute_strength=args.lambda_metric,
                )
                loss_geo = g.total
                m_val, cov_val = float(g.absolute.item()), float(p["conf_rank"].mean().item())
            elif args.mode == "G3_v1_signed":
                g = da3_geometry_loss(
                    pred_depth,
                    p["depth"],
                    mode="corroborated-absolute",
                    absolute_weights=p["abs_w"],
                    absolute_strength=args.lambda_metric,
                )
                loss_geo = g.total
                m_val, cov_val = float(g.absolute.item()), float(p["abs_w"].mean().item())
            else:
                # Online B2 co-evolution annealing schedule
                frac = step / max(args.steps, 1)
                if frac <= 0.35:
                    eta_val = 0.0
                elif frac >= 0.70:
                    eta_val = args.eta_max
                else:
                    eta_val = args.eta_max * (frac - 0.35) / 0.35

                ord_w = 0.0 if args.mode == "G4_se_gate" else args.lambda_ordinal
                surf_w = 0.0 if args.mode == "G4_se_gate" else args.lambda_surface
                g = se_dgs_geometry_loss(
                    pred_depth,
                    p["depth"],
                    absolute_weights=p["abs_w"],
                    non_rejected_mask=p["non_rej"],
                    ordinal_target_mask=p["ord_target"],
                    confidence_rank=p["conf_rank"],
                    rendered_rgb=pred_rgb,
                    target_rgb=gt_rgb,
                    rendered_alpha=pred_alpha,
                    intrinsics=intr_tuple,
                    eta=eta_val,
                    metric_strength=args.lambda_metric,
                    ordinal_strength=ord_w,
                    surface_strength=surf_w,
                    surface_alpha_threshold=args.surface_alpha_thresh,
                    ordinal_strides=(4, 8, 16),
                    use_grad_instead_of_ranking=(args.mode == "G5_grad"),
                )
                loss_geo = g.total
                m_val = float(g.metric.item())
                o_val = float(g.ordinal.item())
                s_val = float(g.edge_normal.item())
                cov_val = float(g.effective_metric_coverage.item())

        total_loss = loss_rgb + loss_geo
        for opt in optimizers.values():
            opt.zero_grad(set_to_none=True)
        total_loss.backward()
        for opt in optimizers.values():
            opt.step()
        lr_sched.step()
        strategy.step_post_backward(params=params, optimizers=optimizers, state=strategy_state, step=step, info=info)

        if step == 1 or step % 100 == 0 or step == args.steps:
            log_rows.append(
                {
                    "step": step,
                    "elapsed_s": round(time.perf_counter() - t_train, 2),
                    "loss_total": round(float(total_loss.item()), 6),
                    "loss_rgb": round(float(loss_rgb.item()), 6),
                    "loss_geo": round(float(loss_geo.item()), 6),
                    "loss_metric": round(m_val, 6),
                    "loss_ordinal": round(o_val, 6),
                    "loss_surface": round(s_val, 6),
                    "eta": round(eta_val, 4),
                    "eff_metric_cov": round(cov_val, 4),
                    "num_gaussians": int(len(params["means"])),
                    "lr_means": float(optimizers["means"].param_groups[0]["lr"]),
                }
            )

        if step % 1000 == 0 or step == args.steps:
            print(
                f"  step {step:5d}/{args.steps} | rgb={loss_rgb.item():.4f} "
                f"| geo={loss_geo.item():.4f} (m={m_val:.4f}, o={o_val:.4f}, s={s_val:.4f}) "
                f"| eta={eta_val:.2f} | gs={len(params['means']):6d}",
                flush=True,
            )

    train_seconds = time.perf_counter() - t_train

    # Persist structured per-step training log CSV
    log_csv = args.output_dir / "train_log.csv"
    if log_rows:
        with log_csv.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(log_rows[0].keys()))
            writer.writeheader()
            writer.writerows(log_rows)

    # Export standard 3DGS PLY
    ply_out = args.output_dir / "model.ply"
    export_standard_3dgs_ply(
        ply_out,
        params["means"].detach().cpu().numpy(),
        params["sh0"].detach().cpu().numpy(),
        params["shN"].detach().cpu().numpy(),
        params["opacities"].detach().cpu().numpy(),
        params["scales"].detach().cpu().numpy(),
        params["quats"].detach().cpu().numpy(),
    )

    # Strictly held-out evaluation
    lpips_fn = None
    try:
        import lpips  # type: ignore
        lpips_fn = lpips.LPIPS(net="alex").to(device).eval()
    except Exception:
        pass

    eval_dir = args.output_dir / "eval_renders"
    eval_dir.mkdir(parents=True, exist_ok=True)
    per_view: list[dict[str, Any]] = []
    with torch.no_grad():
        colors = torch.cat([params["sh0"], params["shN"]], dim=1)
        for idx, frame in enumerate(test_frames):
            w2c = torch.from_numpy(frame.w2c).to(device)[None]
            K = torch.from_numpy(frame.K).to(device)[None]
            gt_rgb_t = torch.from_numpy(frame.rgb).to(device)
            renders, _, _ = rasterization(
                means=params["means"],
                quats=F.normalize(params["quats"], dim=-1),
                scales=torch.exp(params["scales"].clamp(-10.0, 4.0)),
                opacities=torch.sigmoid(params["opacities"]),
                colors=colors,
                viewmats=w2c,
                Ks=K,
                width=frame.width,
                height=frame.height,
                sh_degree=3,
                render_mode="RGB+ED",
                packed=False,
            )
            pred_rgb_t = renders[0, ..., :3].clamp(0.0, 1.0)
            pred_d = renders[0, ..., 3].cpu().numpy()
            mse = F.mse_loss(pred_rgb_t, gt_rgb_t).item()
            psnr = -10.0 * math.log10(max(mse, 1e-10))
            ssim_v = float(ssim_map(pred_rgb_t, gt_rgb_t).item())
            lpips_v = None
            if lpips_fn is not None:
                a = pred_rgb_t.permute(2, 0, 1).unsqueeze(0) * 2.0 - 1.0
                b = gt_rgb_t.permute(2, 0, 1).unsqueeze(0) * 2.0 - 1.0
                lpips_v = float(lpips_fn(a, b).item())

            entry: dict[str, Any] = {
                "name": frame.name,
                "psnr_db": round(psnr, 4),
                "ssim": round(ssim_v, 5),
                "lpips": round(lpips_v, 5) if lpips_v is not None else None,
            }
            if frame.gt_depth is not None:
                entry.update(compute_depth_metrics(pred_d, frame.gt_depth))
            per_view.append(entry)

            if idx < 6:
                stem = Path(frame.name).stem
                gt_u8 = (frame.rgb * 255).clip(0, 255).astype(np.uint8)
                pr_u8 = (pred_rgb_t.cpu().numpy() * 255).clip(0, 255).astype(np.uint8)
                Image.fromarray(pr_u8).save(eval_dir / f"pred_{stem}.png")
                if args.mode == "G0_rgb":
                    Image.fromarray(gt_u8).save(eval_dir / f"gt_{stem}.png")
                if frame.gt_depth is not None:
                    valid_g = np.isfinite(frame.gt_depth) & (frame.gt_depth > 1e-3)
                    lo, hi = np.percentile(frame.gt_depth[valid_g], [2, 98]) if valid_g.any() else (0.1, 5.0)
                    panel = np.concatenate(
                        [gt_u8, pr_u8, _colorize_depth(frame.gt_depth, lo, hi), _colorize_depth(pred_d, lo, hi)],
                        axis=1,
                    )
                else:
                    valid_p = np.isfinite(pred_d) & (pred_d > 1e-3)
                    lo, hi = np.percentile(pred_d[valid_p], [2, 98]) if valid_p.any() else (0.1, 5.0)
                    panel = np.concatenate([gt_u8, pr_u8, _colorize_depth(pred_d, lo, hi)], axis=1)
                Image.fromarray(panel).save(eval_dir / f"eval_{stem}.png")

    def _mean(key: str) -> float | None:
        vals = [v[key] for v in per_view if key in v and v[key] is not None and math.isfinite(v[key])]
        return round(float(np.mean(vals)), 5) if vals else None

    result = {
        "scene": args.scene_dir.name,
        "mode": args.mode,
        "seed": args.seed,
        "steps": args.steps,
        "train_views": len(train_frames),
        "test_views": len(test_frames),
        "train_names": [frame.name for frame in train_frames],
        "num_gaussians": int(len(params["means"])),
        "train_seconds": round(train_seconds, 2),
        "ply_bytes": ply_out.stat().st_size,
        "ply_sha256": hashlib.sha256(ply_out.read_bytes()).hexdigest(),
        "evidence_stats": evidence_stats,
        "config": {
            "max_side": args.max_side,
            "geo_start_step": args.geo_start_step,
            "lambda_metric": args.lambda_metric,
            "lambda_ordinal": args.lambda_ordinal,
            "lambda_surface": args.lambda_surface,
            "eta_max": args.eta_max,
            "photo_sigma": args.photo_sigma,
            "min_parallax_deg": args.min_parallax_deg,
            "max_good_deg": args.max_good_deg,
            "min_agree_score": args.min_agree_score,
            "max_conflict_score": args.max_conflict_score,
            "vis_norm_mode": "always" if args.vis_norm_corr else args.vis_norm_mode,
            "auto_corr_floor": args.auto_corr_floor,
            "min_vis_score": args.min_vis_score,
            "min_vis_agree_ratio": args.min_vis_agree_ratio,
            "surface_alpha_thresh": args.surface_alpha_thresh,
        },
        "mean": {
            "psnr_db": _mean("psnr_db"),
            "ssim": _mean("ssim"),
            "lpips": _mean("lpips"),
            "depth_mae_m": _mean("depth_mae_m"),
            "depth_rmse_m": _mean("depth_rmse_m"),
            "depth_abs_rel": _mean("depth_abs_rel"),
            "depth_log_mae": _mean("depth_log_mae"),
            "depth_edge_mae_m": _mean("depth_edge_mae_m"),
        },
        "per_view": per_view,
    }
    metrics_path = args.output_dir / "metrics.json"
    temporary_path = metrics_path.with_suffix(".json.tmp")
    temporary_path.write_text(json.dumps(result, indent=2), encoding="utf-8")
    temporary_path.replace(metrics_path)
    print(f"[DONE] {args.scene_dir.name} | {args.mode} | mean={result['mean']} | {train_seconds:.1f}s")
    return result


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--scene-dir", type=Path, required=True)
    p.add_argument("--output-dir", type=Path, required=True)
    p.add_argument("--mode", choices=ABLATION_MODES, required=True)
    p.add_argument("--da3-raw", type=Path, default=None)
    p.add_argument("--save-da3-raw", type=Path, default=None)
    p.add_argument("--run-da3", action="store_true")
    p.add_argument("--da3-model", type=str, default="depth-anything/DA3-BASE")
    p.add_argument("--train-views", type=int, default=None)
    p.add_argument("--max-side", type=int, default=None)
    p.add_argument("--train-list", type=Path, default=None)
    p.add_argument("--holdout-list", type=Path, default=None)
    p.add_argument("--steps", type=int, default=7000)
    p.add_argument("--geo-start-step", type=int, default=100)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--lambda-metric", type=float, default=0.20)
    p.add_argument("--lambda-ordinal", type=float, default=0.05)
    p.add_argument("--lambda-surface", type=float, default=0.01)
    p.add_argument("--eta-max", type=float, default=0.70)
    p.add_argument("--photo-sigma", type=float, default=0.10)
    p.add_argument("--min-parallax-deg", type=float, default=12.0)
    p.add_argument("--max-good-deg", type=float, default=75.0)
    p.add_argument("--min-agree-score", type=float, default=1.2)
    p.add_argument("--max-conflict-score", type=float, default=0.35)
    p.add_argument(
        "--vis-norm-mode",
        choices=("off", "auto", "always"),
        default="auto",
        help="Low-overlap visibility-normalized corroboration mode (auto activates if base corr < auto_corr_floor)",
    )
    p.add_argument("--auto-corr-floor", type=float, default=0.25)
    p.add_argument(
        "--vis-norm-corr",
        action="store_true",
        help="Legacy flag forcing vis_norm_mode='always'",
    )
    p.add_argument("--min-vis-score", type=float, default=0.6)
    p.add_argument("--min-vis-agree-ratio", type=float, default=0.55)
    p.add_argument(
        "--surface-alpha-thresh",
        type=float,
        default=0.0,
        help="Deprecated/falsified Opt B ablation flag (>0 harmed sim_corner by -1.08 dB); keep 0.0.",
    )
    return p


if __name__ == "__main__":
    train_and_evaluate(build_parser().parse_args())
