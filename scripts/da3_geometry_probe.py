"""Evaluate DA3 supervision candidates against known depth in prepared synthetic scenes."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from time import perf_counter

import cv2
import numpy as np

from src.workers.da3_support_maps import SupportState, build_support_maps
from src.workers.point_cloud import load_model, save_raw_prediction, sha256_file


def load_scene(root, view_count):
    dataset = json.loads((root / "dataset.json").read_text(encoding="utf-8"))
    if dataset.get("reference_depth") != "synthetic_ground_truth":
        raise ValueError(f"Expected a prepared synthetic depth dataset: {root}")
    transforms = json.loads((root / "transforms.json").read_text(encoding="utf-8"))
    frames_by_name = {Path(frame["file_path"]).name: frame for frame in transforms["frames"]}
    candidates = sorted(view["name"] for view in dataset["views"] if view["split"] == "train")
    if view_count < 3 or len(candidates) < view_count:
        raise ValueError("At least three and at most all training views are required")
    indices = np.arange(view_count) * len(candidates) // view_count
    frames = [frames_by_name[candidates[index]] for index in indices]
    flip_camera = np.diag([1, -1, -1, 1])
    world_to_camera = np.stack(
        [np.linalg.inv(np.array(frame["transform_matrix"]) @ flip_camera) for frame in frames]
    )
    intrinsics = np.array(
        [
            [[frame["fl_x"], 0, frame["cx"]], [0, frame["fl_y"], frame["cy"]], [0, 0, 1]]
            for frame in frames
        ]
    )
    return frames, world_to_camera.astype(np.float32), intrinsics.astype(np.float32)


def reference_depth(root, frames, input_intrinsics, output_intrinsics, shape):
    rows, columns = np.indices(shape, dtype=np.float32)
    pixels = np.stack((columns.ravel(), rows.ravel(), np.ones(rows.size, dtype=np.float32)))
    references = []
    for frame, original, processed in zip(frames, input_intrinsics, output_intrinsics, strict=True):
        source = cv2.imdecode(
            np.fromfile(root / frame["depth_file_path"], dtype=np.uint8), cv2.IMREAD_UNCHANGED
        )
        if source is None or source.dtype != np.uint16 or source.shape != (frame["h"], frame["w"]):
            raise ValueError(f"Expected uint16 millimetre depth: {frame['depth_file_path']}")
        reprojection = original @ np.linalg.solve(processed, pixels)
        map_x, map_y = (reprojection[:2] / reprojection[2]).reshape(2, *shape)
        aligned = cv2.remap(source, map_x, map_y, cv2.INTER_NEAREST, borderMode=cv2.BORDER_CONSTANT)
        references.append(aligned.astype(np.float32) / 1000)
    return np.stack(references)


def error_summary(error, mask):
    selected = error[mask]
    return {
        "pixels": int(selected.size),
        "median_abs_log_depth_error": float(np.median(selected)) if selected.size else None,
        "mean_abs_log_depth_error": float(selected.mean()) if selected.size else None,
    }


def select_top_per_view(available, selected_count, primary, tie_breaker):
    selected = np.zeros_like(available)
    for view, count in enumerate(selected_count):
        positions = np.flatnonzero(available[view])
        order = np.lexsort(
            (
                positions,
                -tie_breaker[view].ravel()[positions],
                -primary[view].ravel()[positions].astype(np.float64),
            )
        )
        selected[view].ravel()[positions[order[:count]]] = True
    return selected


def order_summary(predicted_log, reference_log, valid, mask, stride, context_logs, threshold=0.02):
    totals = {kind: np.zeros(5, dtype=np.int64) for kind in ("single_context", "confirmed_order")}
    directions = (
        (np.s_[:, :-stride, :], np.s_[:, stride:, :]),
        (np.s_[:, :, :-stride], np.s_[:, :, stride:]),
    )
    for axis, (earlier, later) in enumerate(directions, start=1):
        endpoints = mask[earlier] & mask[later] & valid[earlier] & valid[later]
        predicted = predicted_log[later] - predicted_log[earlier]
        reference = reference_log[later] - reference_log[earlier]
        proposed = endpoints & (np.abs(predicted) >= threshold)
        stable = proposed.copy()
        for context in context_logs:
            diff = context[later] - context[earlier]
            stable &= (np.abs(diff) >= threshold / 2) & (np.sign(diff) == np.sign(predicted))
        discernible = np.abs(reference) >= threshold
        correct = np.sign(predicted) == np.sign(reference)
        before, after = (
            (np.s_[:, :-1, :], np.s_[:, 1:, :])
            if axis == 1
            else (np.s_[:, :, :-1], np.s_[:, :, 1:])
        )
        strong = valid[before] & valid[after] & (np.abs(np.diff(reference_log, axis=axis)) >= 0.04)
        crossed = np.cumsum(
            np.pad(strong, ((0, 0), (1, 0), (0, 0)) if axis == 1 else ((0, 0), (0, 0), (1, 0))),
            axis=axis,
            dtype=np.int32,
        )
        edge_pairs = discernible & (crossed[later] > crossed[earlier])
        for kind, selected in (("single_context", proposed), ("confirmed_order", stable)):
            totals[kind] += (
                selected.sum(),
                (selected & discernible).sum(),
                (selected & discernible & correct).sum(),
                (selected & edge_pairs).sum(),
                (selected & edge_pairs & correct).sum(),
            )
    return {
        kind: {
            "proposed_pairs": int(n),
            "pairs": int(k),
            "correct": int(c),
            "accuracy": float(c / k) if k else None,
            "pairs_crossing_reference_edge": int(e),
            "correct_crossing_reference_edge": int(ec),
        }
        for kind, (n, k, c, e, ec) in totals.items()
        if kind == "single_context" or context_logs
    }


def infer(model, image_paths, extrinsics, intrinsics, resolution):
    return model.inference(
        [str(path) for path in image_paths],
        extrinsics=extrinsics,
        intrinsics=intrinsics,
        align_to_input_ext_scale=True,
        process_res=resolution,
        ref_view_strategy="first",
        export_dir=None,
    )


def infer_disjoint_contexts(model, image_paths, extrinsics, intrinsics, grid, resolution):
    # Each reference sees two disjoint triples with balanced absolute angular offsets.
    contexts = []
    for offsets in ((-2, 1, 3), (-3, -1, 2)):
        depths = []
        for source in range(len(image_paths)):
            indices = np.array(
                [source, *((source + delta) % len(image_paths) for delta in offsets)]
            )
            result = infer(
                model,
                [image_paths[i] for i in indices],
                extrinsics[indices],
                intrinsics[indices],
                resolution,
            )
            if not np.allclose(result.intrinsics[0], grid[source], rtol=1e-5, atol=1e-5):
                raise ValueError("Disjoint contexts returned different reference pixel grids")
            depth = result.depth[0]
            valid = np.isfinite(depth) & (depth > 0)
            if result.sky is not None:
                valid &= ~result.sky[0]
            depths.append(np.log(np.where(valid, depth, np.nan)))
        contexts.append(np.stack(depths))
    return contexts


def probe_scene(model, root, output_dir, view_count, resolution, use_disjoint_contexts):
    frames, world_to_camera, intrinsics = load_scene(root, view_count)
    image_paths = [root / frame["file_path"] for frame in frames]
    started = perf_counter()
    prediction = infer(model, image_paths, world_to_camera, intrinsics, resolution)
    if not np.allclose(prediction.extrinsics, world_to_camera[:, :3], rtol=1e-5, atol=1e-5):
        raise ValueError("DA3 prediction does not use the supplied metric camera frame")
    output_dir.mkdir(parents=True, exist_ok=True)
    raw = save_raw_prediction(prediction, output_dir / "raw.npz", view_count)
    (output_dir / "train-images.txt").write_text(
        "\n".join(path.name for path in image_paths) + "\n", encoding="utf-8"
    )
    support = build_support_maps(
        prediction.depth,
        prediction.conf,
        prediction.extrinsics,
        prediction.intrinsics,
        sky_mask=getattr(prediction, "sky", None),
    )
    contexts = []
    if use_disjoint_contexts:
        contexts = infer_disjoint_contexts(
            model,
            image_paths,
            world_to_camera,
            intrinsics,
            prediction.intrinsics,
            resolution,
        )
    reference = reference_depth(
        root, frames, intrinsics, prediction.intrinsics, prediction.depth.shape[1:]
    )
    available = support["valid"] & np.isfinite(reference) & (reference > 0)
    predicted_log = np.log(np.where(available, prediction.depth, 1.0))
    reference_log = np.log(np.where(available, reference, 1.0))
    error = np.abs(predicted_log - reference_log)
    anchors = available & (support["state"] == SupportState.CORROBORATED)
    anchor_count = anchors.sum(axis=(1, 2))
    confidence = support["confidence_rank"]
    confidence_only = select_top_per_view(available, anchor_count, confidence, confidence)
    agreement_only = select_top_per_view(available, anchor_count, support["agreements"], confidence)
    high_confidence = available & (confidence >= 0.75)
    routes = {
        "corroborated": anchors,
        "unconfirmed_high_confidence": available & (support["relative_weight"] > 0),
        "occluded_unconfirmed_high_confidence": (
            (support["relative_weight"] > 0) & (support["occluded"] > 0) & available
        ),
        "contradicted_high_confidence": (
            high_confidence & (support["state"] == SupportState.REJECTED)
        ),
        "all_high_confidence": high_confidence,
        "unconfirmed_all_confidences": available & (support["state"] == SupportState.UNCONFIRMED),
    }
    return {
        "scene": root.name,
        "raw": raw,
        "elapsed_seconds": round(perf_counter() - started, 3),
        "views": [
            {
                "name": path.name,
                "rgb_sha256": sha256_file(path),
                "reference_sha256": sha256_file(root / frame["depth_file_path"]),
            }
            for path, frame in zip(image_paths, frames, strict=True)
        ],
        "absolute_error": {
            "all": error_summary(error, available),
            "signed_support": error_summary(error, anchors),
            "matched_confidence": error_summary(error, confidence_only),
            "matched_agreements_only": error_summary(error, agreement_only),
            "by_view": [
                {
                    "name": path.name,
                    "signed_support": error_summary(error[i], anchors[i]),
                    "matched_confidence": error_summary(error[i], confidence_only[i]),
                    "matched_agreements_only": error_summary(error[i], agreement_only[i]),
                }
                for i, path in enumerate(image_paths)
            ],
        },
        "local_order": {
            name: {
                "eligible_endpoints": int(mask.sum()),
                "strides": {
                    str(stride): order_summary(
                        predicted_log,
                        reference_log,
                        available,
                        mask,
                        stride,
                        contexts,
                    )
                    for stride in (1, 4, 8, 16)
                },
            }
            for name, mask in routes.items()
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("datasets", type=Path, nargs="+")
    parser.add_argument("--model-dir", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--views", type=int, default=8)
    parser.add_argument("--resolution", type=int, default=504)
    parser.add_argument("--device", default="cuda")
    parser.add_argument("--disjoint-contexts", action="store_true")
    args = parser.parse_args()
    if len({dataset.name for dataset in args.datasets}) != len(args.datasets):
        parser.error("Scene directory names must be unique")
    if args.disjoint_contexts and args.views != 8:
        parser.error("Disjoint contexts use exactly eight uniformly selected training views")
    args.output_dir.mkdir(parents=True)
    model = load_model(args.model_dir, args.device)
    results = {
        "model": "DA3-BASE",
        "checkpoint_sha256": sha256_file(args.model_dir / "model.safetensors"),
        "device": args.device,
        "resolution": args.resolution,
        "training_views_per_scene": args.views,
        "camera_mode": "synthetic known poses, aligned to input pose scale",
        "reference_use": "diagnostic only after DA3 inference and support-map construction",
        "disjoint_neighbor_offsets": [[-2, 1, 3], [-3, -1, 2]] if args.disjoint_contexts else None,
        "local_order_evaluation": {
            "min_abs_log_depth_difference": 0.02,
            "min_abs_log_depth_jump_for_edge": 0.04,
            "context_min_abs_log_depth_difference": 0.01,
        },
        "scenes": [
            probe_scene(
                model,
                root,
                args.output_dir / root.name,
                args.views,
                args.resolution,
                args.disjoint_contexts,
            )
            for root in args.datasets
        ],
    }
    (args.output_dir / "summary.json").write_text(
        json.dumps(results, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
