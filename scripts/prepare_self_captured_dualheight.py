"""Extract self-captured dual-height zip bundle, register with pycolmap, and build leakage-free splits."""

from __future__ import annotations

import argparse
import io
import json
import shutil
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import pycolmap


def extract_bundle(outer_zip: Path, out_root: Path) -> dict[str, list[str]]:
    out_root.mkdir(parents=True, exist_ok=True)
    all_images_dir = out_root / "all_images"
    all_images_dir.mkdir(exist_ok=True)

    splits: dict[str, list[str]] = {}
    with zipfile.ZipFile(outer_zip, "r") as ozf:
        for entry in sorted(ozf.namelist()):
            if not entry.endswith(".zip"):
                continue
            split_name = Path(entry).stem  # e.g. 00_holdout_7
            names: list[str] = []
            with zipfile.ZipFile(io.BytesIO(ozf.read(entry)), "r") as izf:
                for inner in sorted(izf.namelist()):
                    if inner.endswith("/") or not inner.lower().endswith((".png", ".jpg", ".jpeg")):
                        if inner.endswith(".csv"):
                            (out_root / f"{split_name}_frames.csv").write_bytes(izf.read(inner))
                        continue
                    fname = Path(inner).name
                    dst = all_images_dir / fname
                    if not dst.exists():
                        dst.write_bytes(izf.read(inner))
                    names.append(fname)
            splits[split_name] = names
            (out_root / f"{split_name}.txt").write_text("\n".join(names) + "\n", encoding="utf-8")

    # Verify zero overlap between holdout and every training split
    holdout = set(splits["00_holdout_7"])
    for k, v in splits.items():
        if k == "00_holdout_7":
            continue
        overlap = holdout.intersection(v)
        if overlap:
            raise ValueError(f"Split overlap between holdout and {k}: {sorted(overlap)}")
    return splits


def register_shared_colmap(all_images_dir: Path, out_sparse_dir: Path) -> pycolmap.Reconstruction:
    out_sparse_dir.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="colmap-selfcap-") as tmp:
        tmp_path = Path(tmp)
        db = tmp_path / "colmap.db"
        mapper_dir = tmp_path / "sparse"
        mapper_dir.mkdir()
        ext_opts = pycolmap.FeatureExtractionOptions()
        ext_opts.sift.max_num_features = 8192
        ext_opts.sift.peak_threshold = 0.004
        pycolmap.extract_features(
            db,
            all_images_dir,
            camera_mode=pycolmap.CameraMode.SINGLE,
            reader_options=pycolmap.ImageReaderOptions(camera_model="SIMPLE_RADIAL"),
            extraction_options=ext_opts,
            device=pycolmap.Device.cpu,
        )
        match_opts = pycolmap.FeatureMatchingOptions()
        match_opts.guided_matching = True
        pycolmap.match_exhaustive(db, matching_options=match_opts, device=pycolmap.Device.cpu)
        pipe_opts = pycolmap.IncrementalPipelineOptions()
        pipe_opts.mapper.abs_pose_min_num_inliers = 12
        pipe_opts.mapper.init_min_num_inliers = 50
        models = pycolmap.incremental_mapping(db, all_images_dir, mapper_dir, options=pipe_opts)
        if not models:
            raise RuntimeError("pycolmap failed to register any model on self-captured images")
        print("  COLMAP models found:", {k: (m.num_reg_images(), m.num_points3D()) for k, m in models.items()})
        largest = max(models.values(), key=lambda m: (m.num_reg_images(), m.num_points3D()))
        largest.write(out_sparse_dir)
        return largest


def export_clean_split_colmap(
    full_rec: pycolmap.Reconstruction,
    all_images_dir: Path,
    train_names: list[str],
    holdout_names: list[str],
    dst_dir: Path,
) -> dict:
    """Create a COLMAP scene dir where points3D are strictly filtered to train-only tracks."""
    reg_by_name = {img.name: img for img in full_rec.images.values() if img.has_pose}
    reg_train = [n for n in train_names if n in reg_by_name]
    reg_holdout = [n for n in holdout_names if n in reg_by_name]
    train_id_set = {reg_by_name[n].image_id for n in reg_train}

    # Keep only 3D points observed by >= 2 training images (zero holdout point leakage!).
    rec_copy = pycolmap.Reconstruction(full_rec)
    deleted_pts = 0
    for pid in list(rec_copy.points3D.keys()):
        pt = rec_copy.points3D[pid]
        train_obs = sum(1 for el in pt.track.elements if el.image_id in train_id_set)
        if train_obs < 2:
            rec_copy.delete_point3D(pid)
            deleted_pts += 1

    dst_dir.mkdir(parents=True, exist_ok=True)
    img_dst = dst_dir / "images"
    sparse_dst = dst_dir / "sparse" / "0"
    img_dst.mkdir(parents=True, exist_ok=True)
    sparse_dst.mkdir(parents=True, exist_ok=True)

    for n in reg_train + reg_holdout:
        shutil.copy2(all_images_dir / n, img_dst / n)
    rec_copy.write(sparse_dst)

    (dst_dir / "train_images.txt").write_text("\n".join(reg_train) + "\n", encoding="utf-8")
    (dst_dir / "holdout.txt").write_text("\n".join(reg_holdout) + "\n", encoding="utf-8")
    meta = {
        "train_requested": len(train_names),
        "train_registered": len(reg_train),
        "holdout_requested": len(holdout_names),
        "holdout_registered": len(reg_holdout),
        "train_only_points3d": rec_copy.num_points3D(),
        "filtered_out_points3d": deleted_pts,
        "unregistered_train": [n for n in train_names if n not in reg_by_name],
        "unregistered_holdout": [n for n in holdout_names if n not in reg_by_name],
    }
    (dst_dir / "split_manifest.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return meta


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zip", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    args = parser.parse_args()

    splits = extract_bundle(args.zip, args.out_dir)
    print("Extracted splits:", {k: len(v) for k, v in splits.items()})

    rec = register_shared_colmap(args.out_dir / "all_images", args.out_dir / "shared_sparse" / "0")
    print(
        f"Shared COLMAP registered {rec.num_reg_images()} images, {rec.num_points3D()} 3D points"
    )

    holdout = splits["00_holdout_7"]
    summary = {}
    for split_key, out_name in (
        ("01_low_only_28", "selfcap_low_only_28"),
        ("02_dual_height_28", "selfcap_dual_height_28"),
        ("03_dual_height_full_45", "selfcap_dual_height_45"),
    ):
        meta = export_clean_split_colmap(
            rec,
            args.out_dir / "all_images",
            splits[split_key],
            holdout,
            args.out_dir / out_name,
        )
        summary[out_name] = meta
        print(f"  [{out_name}] {meta}")

    (args.out_dir / "preparation_summary.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
