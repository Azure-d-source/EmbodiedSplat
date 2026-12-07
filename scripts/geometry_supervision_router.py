"""Train and evaluate a dual-head DA3 supervision router on cached synthetic scenes."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn.functional import binary_cross_entropy_with_logits

from scripts.da3_geometry_probe import load_scene, reference_depth
from src.workers.da3_support_maps import build_support_maps

METRIC_TOLERANCE = 0.03
ORDER_MARGIN = 0.02
FEATURES = ("confidence", "agreement", "contradiction", "occluded", "unknown", "depth_edge")


class SupervisionRouter(nn.Module):
    def __init__(self, anchored: bool = False) -> None:
        super().__init__()
        self.anchored = anchored
        self.encoder = nn.Sequential(nn.Linear(len(FEATURES), 24), nn.SiLU(), nn.Linear(24, 16))
        self.metric_head = nn.Linear(16, 1)
        self.order_head = nn.Sequential(nn.Linear(33, 16), nn.SiLU(), nn.Linear(16, 1))

    def metric(self, pixels: torch.Tensor) -> torch.Tensor:
        learned = self.metric_head(self.encoder(pixels)).squeeze(-1)
        if self.anchored:
            # Preserve the ordering across fixed evidence tiers for this eight-view pilot.
            tier = ((pixels[:, 1] - 2 * pixels[:, 2]) * 7).round()
            return tier + 0.49 * learned.tanh()
        return learned

    def order(self, left: torch.Tensor, right: torch.Tensor, gap: torch.Tensor) -> torch.Tensor:
        a, b = self.encoder(left), self.encoder(right)
        pair = torch.cat(((a + b) / 2, (a - b).abs(), gap[:, None]), dim=-1)
        return self.order_head(pair).squeeze(-1)


def scene_data(raw_dir: Path, scene_dir: Path, sample_limit: int) -> tuple:
    with np.load(raw_dir / "raw.npz") as raw:
        depth, confidence = raw["depth"], raw["conf"]
        extrinsics, intrinsics = raw["extrinsics"], raw["intrinsics"]
        sky = raw["sky"] if "sky" in raw else None
    frames, expected_poses, original_k = load_scene(scene_dir, len(depth))
    if not np.allclose(extrinsics, expected_poses[:, :3], atol=1e-5, rtol=1e-5):
        raise ValueError(f"Cached cameras differ from the prepared reference: {raw_dir}")
    cached_names = (raw_dir / "train-images.txt").read_text(encoding="utf-8").splitlines()
    if cached_names != [Path(frame["file_path"]).name for frame in frames]:
        raise ValueError(f"Cached frame order differs from the prepared reference: {raw_dir}")
    truth = reference_depth(scene_dir, frames, original_k, intrinsics, depth.shape[1:])
    votes = build_support_maps(depth, confidence, extrinsics, intrinsics, sky_mask=sky)
    valid = votes["valid"] & np.isfinite(truth) & (truth > 0)
    log_depth = np.log(np.where(votes["valid"], depth, 1.0))
    log_truth = np.log(np.where(valid, truth, 1.0))
    abs_error = np.abs(log_depth - log_truth)
    edge = np.zeros_like(log_depth)
    for axis in (1, 2):
        lower = [slice(None)] * 3
        upper = lower.copy()
        lower[axis], upper[axis] = slice(None, -1), slice(1, None)
        lo, hi = tuple(lower), tuple(upper)
        step = np.abs(log_depth[lo] - log_depth[hi])
        edge[lo] = np.maximum(edge[lo], step)
        edge[hi] = np.maximum(edge[hi], step)
    vote_features = [votes[key] / (len(depth) - 1) for key in (
        "agreements", "contradictions", "occluded", "unknown",
    )]
    features = np.stack((votes["confidence_rank"], *vote_features, np.minimum(edge, 1)), axis=-1)
    rng = np.random.default_rng(404)
    metric_ids = np.flatnonzero(valid)
    metric_ids = rng.choice(metric_ids, min(sample_limit, len(metric_ids)), replace=False)
    metric_x = features.reshape(-1, len(FEATURES))[metric_ids]
    error = abs_error.ravel()[metric_ids]
    pairs = []
    for stride in (8, 16):
        for axis in (1, 2):
            start = [slice(None)] * 3
            end = start.copy()
            start[axis], end[axis] = slice(None, -stride), slice(stride, None)
            a, b = tuple(start), tuple(end)
            candidate = log_depth[a] - log_depth[b]
            target = log_truth[a] - log_truth[b]
            eligible = valid[a] & valid[b] & (abs(candidate) >= ORDER_MARGIN)
            eligible &= abs(target) >= ORDER_MARGIN
            ids = np.flatnonzero(eligible)
            ids = rng.choice(ids, min(sample_limit // 4, len(ids)), replace=False)
            pairs.append((
                features[a].reshape(-1, len(FEATURES))[ids],
                features[b].reshape(-1, len(FEATURES))[ids],
                np.minimum(abs(candidate.ravel()[ids]), 1),
                (candidate.ravel()[ids] * target.ravel()[ids]) > 0,
                np.maximum(abs_error[a], abs_error[b]).ravel()[ids] > METRIC_TOLERANCE,
            ))
    order = tuple(
        torch.as_tensor(np.concatenate(xs), dtype=torch.float32) for xs in zip(*pairs, strict=True)
    )
    return torch.as_tensor(metric_x, dtype=torch.float32), error, order


def train_and_score(train: tuple, test: tuple, geometry: bool, anchored: bool, seed: int) -> tuple:
    torch.manual_seed(seed)
    model = SupervisionRouter(anchored=anchored)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.003)

    def mask(features: torch.Tensor) -> torch.Tensor:
        if geometry:
            return features
        out = features.clone()
        out[:, 1:5] = 0
        return out

    x, error, (a, b, gap, order_label, _) = train
    metric_label = torch.from_numpy((error <= METRIC_TOLERANCE).astype(np.float32))
    x, a, b = mask(x), mask(a), mask(b)
    for _ in range(300):
        i = torch.randint(len(x), (1024,))
        j = torch.randint(len(a), (1024,))
        loss = binary_cross_entropy_with_logits(model.metric(x[i]), metric_label[i])
        loss += binary_cross_entropy_with_logits(model.order(a[j], b[j], gap[j]), order_label[j])
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()

    x, _, (a, b, gap, _, _) = test
    model.eval()
    with torch.inference_mode():
        metric_scores = model.metric(mask(x)).numpy()
        order_scores = model.order(mask(a), mask(b), gap).numpy()
    return model, (metric_scores, order_scores)


def summarize(test: tuple, metric_scores: np.ndarray, order_scores: np.ndarray) -> dict:
    _, error, (_, _, _, label, metric_failed) = test
    hard_ids = np.flatnonzero(metric_failed.numpy())
    hard_rank = hard_ids[np.argsort(-order_scores[hard_ids], kind="stable")]
    result = {}
    for coverage in (0.5, 0.8):
        metric_ids = np.argsort(-metric_scores, kind="stable")[: int(len(error) * coverage)]
        order_ids = np.argsort(-order_scores, kind="stable")[: int(len(label) * coverage)]
        hard_order_ids = hard_rank[: int(len(hard_rank) * coverage)]
        result[str(coverage)] = {
            "metric_pass_rate": float((error[metric_ids] <= METRIC_TOLERANCE).mean()),
            "mean_abs_log_error": float(error[metric_ids].mean()),
            "order_accuracy": float(label[order_ids].mean()),
            "order_accuracy_in_pairs_with_metric_failure": (
                float(label[hard_order_ids].mean()) if len(hard_order_ids) else None
            ),
        }
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--prepared", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    torch.set_num_threads(2)
    scenes = ("sim_r7", "sim_corner")
    data = {name: scene_data(args.cache / name, args.prepared / name, 100_000) for name in scenes}
    args.output.mkdir(parents=True, exist_ok=True)
    results = {}
    for train, test in (scenes, scenes[::-1]):
        x, _, (_, _, gap, pair_label, metric_failed) = data[test]
        votes = ((x[:, 1] - 2 * x[:, 2]) * 7).round()
        entry = {
            "trained_on": train,
            "pairs_with_metric_failure": int(metric_failed.sum()),
            "order_accuracy_in_pairs_with_metric_failure": (
                float(pair_label[metric_failed.bool()].mean()) if metric_failed.any() else None
            ),
            "confidence_and_gap": summarize(data[test], x[:, 0].numpy(), gap.numpy()),
            "fixed_vote_and_gap": summarize(
                data[test], (votes + 0.49 * x[:, 0]).numpy(), gap.numpy(),
            ),
        }
        for name, geometry, anchored in (
            ("learned_without_votes", False, False),
            ("learned_full", True, False),
            ("learned_with_vote_anchor", True, True),
        ):
            model, scores = train_and_score(data[train], data[test], geometry, anchored, seed=42)
            entry[name] = summarize(data[test], *scores)
            if geometry:
                torch.save(
                    {
                        "features": FEATURES,
                        "anchored": anchored,
                        "view_count": 8,
                        "state_dict": model.state_dict(),
                    },
                    args.output / f"{name}_trained_on_{train}.pt",
                )
        results[test] = entry
    payload = json.dumps(results, indent=2)
    (args.output / "metrics.json").write_text(payload + "\n", encoding="utf-8")
    print(payload)


if __name__ == "__main__":
    main()
