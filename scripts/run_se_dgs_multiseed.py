"""Run or inspect one fixed SE-DGS multi-seed campaign using the existing trainer."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import platform
import statistics
import subprocess
import sys
from importlib.metadata import version
from io import StringIO
from pathlib import Path

CONFIG = Path("docs/experiments/se_dgs_multiseed.json")
METRICS = {
    "psnr_db": "PSNR (dB) ↑",
    "ssim": "SSIM ↑",
    "lpips": "LPIPS ↓",
    "depth_mae_m": "Depth MAE (m) ↓",
    "depth_rmse_m": "Depth RMSE (m) ↓",
    "depth_abs_rel": "AbsRel ↓",
    "depth_log_mae": "Log MAE ↓",
    "depth_edge_mae_m": "Edge MAE (m) ↓",
}
BEGIN = "<!-- BEGIN SE-DGS MULTISEED RESULTS -->"
END = "<!-- END SE-DGS MULTISEED RESULTS -->"
TRAINING_CODE = (
    "scripts/train_se_dgs.py",
    "src/workers/da3_geometry_losses.py",
    "src/workers/da3_support_maps.py",
)


def sha256(path: Path) -> bytes:
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").digest()


def load_config(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def read_runs(config: dict, root: Path) -> list[dict]:
    manifest_path = root / "campaign_manifest.json"
    manifest = load_config(manifest_path) if manifest_path.exists() else None
    if manifest is not None and manifest["config"] != config:
        raise ValueError(f"Campaign configuration differs from {manifest_path}")

    runs = []
    for scene, inputs in config["scenes"].items():
        for seed in config["seeds"]:
            for mode in config["modes"]:
                path = root / scene / f"seed_{seed}" / mode / "metrics.json"
                metrics = {}
                if path.exists():
                    if manifest is None:
                        raise ValueError(f"Missing campaign provenance for {path}")
                    metrics = load_config(path)
                    expected = {
                        "scene": scene,
                        "mode": mode,
                        "seed": seed,
                        "steps": config["steps"],
                        "train_views": len(inputs["train_names"]),
                        "test_views": len(inputs["holdout_names"]),
                        "train_names": inputs["train_names"],
                        "config": config["train_args"],
                    }
                    if any(metrics.get(key) != value for key, value in expected.items()):
                        raise ValueError(f"Training configuration differs for {path}")
                    if [view["name"] for view in metrics["per_view"]] != inputs["holdout_names"]:
                        raise ValueError(f"Holdout view order differs for {path}")
                    for name in METRICS:
                        value = metrics["mean"][name]
                        if value is None and name == "lpips":
                            continue
                        if not isinstance(value, (int, float)) or not math.isfinite(value):
                            raise ValueError(f"Invalid {name} in {path}")
                runs.append(
                    {
                        "scene": scene,
                        "seed": seed,
                        "mode": mode,
                        "status": "completed" if metrics else "pending",
                        **{name: metrics.get("mean", {}).get(name) for name in METRICS},
                        "num_gaussians": metrics.get("num_gaussians"),
                        "train_seconds": metrics.get("train_seconds"),
                        "source": path.relative_to(root).as_posix(),
                    }
                )
    return runs


def check_inputs(config: dict, data_root: Path, cache_root: Path) -> None:
    from scripts.train_se_dgs import load_dataset

    for scene, inputs in config["scenes"].items():
        scene_dir, cache_dir = data_root / scene, cache_root / scene
        train_names, holdout_names = inputs["train_names"], inputs["holdout_names"]
        train, holdout, _, _ = load_dataset(scene_dir, train_views=len(train_names))
        if [frame.name for frame in train] != train_names:
            raise ValueError(f"Training split differs for {scene}")
        if [frame.name for frame in holdout] != holdout_names:
            raise ValueError(f"Holdout split differs for {scene}")
        cache_names_path = cache_dir / "train-images.txt"
        cache_names = [
            Path(name.strip()).name
            for name in cache_names_path.read_text(encoding="utf-8").splitlines()
            if name.strip()
        ]
        if cache_names != train_names:
            raise ValueError(f"DA3 cache view order differs for {scene}")

        transforms_path = scene_dir / "transforms.json"
        ply_path = scene_dir / load_config(transforms_path).get(
            "ply_file_path", "sparse/0/points3D.ply"
        )
        scene_files = {
            transforms_path, ply_path, scene_dir / "dataset.json", scene_dir / "holdout_same.txt"
        }
        for frame in train + holdout:
            scene_files.add(frame.image_path)
            if frame.depth_path is not None:
                scene_files.add(frame.depth_path)
        files = {
            **{f"scene/{path.relative_to(scene_dir).as_posix()}": path for path in scene_files},
            "prior/train-images.txt": cache_names_path,
            "prior/raw.npz": cache_dir / "raw.npz",
        }
        digest = hashlib.sha256()
        for key, path in sorted(files.items()):
            digest.update(key.encode() + b"\0" + sha256(path))
        if digest.hexdigest() != inputs["input_sha256"]:
            raise ValueError(f"Input content differs from campaign configuration for {scene}")
        print(f"[INPUTS OK] {scene}: {len(train)} train / {len(holdout)} holdout", flush=True)


def ensure_manifest(config: dict, root: Path) -> None:
    import torch
    from gsplat import DefaultStrategy, rasterization

    if not torch.cuda.is_available() or not callable(rasterization) or not callable(DefaultStrategy):
        raise RuntimeError("The campaign needs CUDA and the gsplat training backend.")
    manifest = {
        "config": config,
        "source_sha256": {name: sha256(Path(name)).hex() for name in TRAINING_CODE},
        "runtime": {
            "python": platform.python_version(),
            "torch_cuda": torch.version.cuda,
            "gpu": torch.cuda.get_device_name(),
            "packages": {
                name: version(name)
                for name in ("torch", "torchvision", "gsplat", "lpips", "numpy", "scipy", "Pillow")
            },
        },
    }
    path = root / "campaign_manifest.json"
    if path.exists():
        if load_config(path) != manifest:
            raise ValueError(f"Training code or CUDA environment differs from {path}")
    else:
        root.mkdir(parents=True, exist_ok=True)
        write_text(path, json.dumps(manifest, indent=2) + "\n")


def training_command(config: dict, args: argparse.Namespace, run: dict) -> list[str]:
    scene = run["scene"]
    command = [
        sys.executable, "-u", "-m", "scripts.train_se_dgs",
        "--scene-dir", str(args.data_root / scene),
        "--output-dir", str((args.output_root / run["source"]).parent),
        "--da3-raw", str(args.da3_cache_root / scene / "raw.npz"),
        "--train-views", str(len(config["scenes"][scene]["train_names"])),
        "--steps", str(config["steps"]),
        "--seed", str(run["seed"]),
        "--mode", run["mode"],
    ]
    for name, value in config["train_args"].items():
        if value is not None:
            command.extend(("--" + name.replace("_", "-"), str(value)))
    return command


def summarize(config: dict, runs: list[dict]) -> list[dict]:
    from scipy.stats import t

    by_run = {(row["scene"], row["seed"], row["mode"]): row for row in runs}
    baseline, method = config["modes"]
    summary = []
    for scene in config["scenes"]:
        for group in (baseline, method, "G5 − G1"):
            for metric in METRICS:
                values = {}
                for seed in config["seeds"]:
                    if group == "G5 − G1":
                        first = by_run[scene, seed, baseline][metric]
                        second = by_run[scene, seed, method][metric]
                        value = second - first if first is not None and second is not None else None
                    else:
                        value = by_run[scene, seed, group][metric]
                    if value is not None:
                        values[seed] = value
                n = len(values)
                mean = statistics.mean(values.values()) if n else None
                sd = statistics.stdev(values.values()) if n >= 2 else None
                half_width = None if sd is None else float(t.ppf(0.975, n - 1)) * sd / math.sqrt(n)
                summary.append({
                    "scene": scene, "group": group, "metric": metric, "n": n,
                    "planned_n": len(config["seeds"]), "seeds": " ".join(map(str, values)),
                    "mean": mean, "sample_sd": sd,
                    "ci95_low": mean - half_width if half_width is not None else None,
                    "ci95_high": mean + half_width if half_width is not None else None,
                })
    return summary


def write_text(path: Path, content: str) -> None:
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(content, encoding="utf-8", newline="")
    temporary.replace(path)


def write_csv(path: Path, rows: list[dict]) -> None:
    with StringIO(newline="") as output:
        writer = csv.DictWriter(output, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
        write_text(path, output.getvalue())


def display(value: float | None, signed: bool = False) -> str:
    if value is None:
        return "—"
    return f"{value:+.5f}" if signed else f"{value:.5f}"


def write_report(
    config: dict, root: Path, record: Path | None, web_data: Path | None = None
) -> None:
    runs = read_runs(config, root)
    summary = summarize(config, runs)
    done = sum(run["status"] == "completed" for run in runs)
    lines = [
        f"**定版 v1.5 实跑进度：{done}/{len(runs)}。**",
        "",
        "| 场景 | 种子 | 方法 | 状态 | " + " | ".join(METRICS.values()) + " |",
        "| --- | ---: | --- | --- | " + " | ".join(["---:"] * len(METRICS)) + " |",
    ]
    for run in runs:
        status = "已完成" if run["status"] == "completed" else "待实跑"
        values = " | ".join(display(run[key]) for key in METRICS)
        lines.append(
            f"| `{run['scene']}` | {run['seed']} | `{run['mode']}` | {status} | {values} |"
        )
    lines += [
        "",
        "各指标先在固定留出视角上求单次均值，再按种子汇总。配对差取同种子的 G5 − G1。",
        "95% Student t 区间按种子计算，n < 2 时留空，n 小于计划数时为阶段结果。",
        "深度误差的负配对差代表 G5 误差较低。区间仅反映固定场景与划分下的运行波动。",
    ]
    if done:
        lines += [
            "", "| 场景 | 方法 / 对比 | 指标 | n | 均值 | 样本 SD | 95% 区间 |",
            "| --- | --- | --- | ---: | ---: | ---: | ---: |",
        ]
        for row in summary:
            signed = row["group"] == "G5 − G1"
            interval = "—"
            if row["ci95_low"] is not None:
                low = display(row["ci95_low"], signed)
                high = display(row["ci95_high"], signed)
                interval = f"[{low}, {high}]"
            lines.append(
                f"| `{row['scene']}` | {row['group']} | {METRICS[row['metric']]} | "
                f"{row['n']}/{row['planned_n']} | {display(row['mean'], signed)} | "
                f"{display(row['sample_sd'])} | {interval} |"
            )
    else:
        lines += ["", "四个场景 × 方法组合均为 n = 0，均值、样本 SD 和区间均待实跑。"]

    body = "\n".join(lines)
    if record is not None:
        before = record.read_text(encoding="utf-8")
        if before.count(BEGIN) != 1 or before.count(END) != 1:
            raise ValueError(f"Expected one results block in {record}")
        prefix, block = before.split(BEGIN, 1)
        _, suffix = block.split(END, 1)
        write_text(record, f"{prefix}{BEGIN}\n\n{body}\n\n{END}{suffix}")

    report = root / "report"
    report.mkdir(parents=True, exist_ok=True)
    write_csv(report / "per_seed.csv", runs)
    write_csv(report / "seed_statistics.csv", summary)
    write_text(report / "multiseed_report.md", f"# SE-DGS 多随机种子复验\n\n{body}\n")
    if web_data is not None:
        manifest = root / "campaign_manifest.json"
        runtime = load_config(manifest).get("runtime", {}) if manifest.is_file() else {}
        payload = {
            "campaign": config["campaign"],
            "gpu": runtime.get("gpu"),
            "steps": config["steps"],
            "seeds": config["seeds"],
            "modes": config["modes"],
            "train_args": config["train_args"],
            "scenes": {
                name: {
                    "train_views": len(split["train_names"]),
                    "holdout_views": len(split["holdout_names"]),
                }
                for name, split in config["scenes"].items()
            },
            "completed": done,
            "planned": len(runs),
            "runs": runs,
            "statistics": [row for row in summary if row["group"] == "G5 − G1"],
        }
        web_data.parent.mkdir(parents=True, exist_ok=True)
        content = json.dumps(payload, ensure_ascii=False, allow_nan=False, indent=2)
        write_text(web_data, content + "\n")
    print(f"[REPORT] {done}/{len(runs)} completed. {report / 'multiseed_report.md'}", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=CONFIG)
    parser.add_argument("--data-root", type=Path, default=Path("cloud_data"))
    parser.add_argument("--da3-cache-root", type=Path, default=Path("da3_cache"))
    parser.add_argument("--output-root", type=Path, required=True)
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--plan", action="store_true", help="List completed and pending runs.")
    action.add_argument("--check-inputs", action="store_true", help="Validate cloud inputs on CPU.")
    args = parser.parse_args()
    config = load_config(args.config)
    runs = read_runs(config, args.output_root)
    if args.plan:
        for run in runs:
            print(f"[{run['status'].upper()}] {run['source']}")
        return 0
    if args.check_inputs:
        check_inputs(config, args.data_root, args.da3_cache_root)
        return 0
    if all(run["status"] == "completed" for run in runs):
        print("[SKIP] All campaign runs are complete.")
        return 0

    check_inputs(config, args.data_root, args.da3_cache_root)
    ensure_manifest(config, args.output_root)
    for run in runs:
        if run["status"] == "completed":
            print(f"[SKIP] {run['source']}", flush=True)
            continue
        print(f"[RUN] {run['source']}", flush=True)
        subprocess.run(training_command(config, args, run), check=True)
        if not (args.output_root / run["source"]).is_file():
            raise RuntimeError(f"Trainer did not produce {run['source']}")
        read_runs(config, args.output_root)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
