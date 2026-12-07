"""Orchestrate full 7-group SE-DGS ablations across multiple scenes and export summary tables."""

from __future__ import annotations

import argparse
import csv
import json
import subprocess
import sys
from pathlib import Path

from scripts.train_se_dgs import ABLATION_MODES


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-root", type=Path, required=True, help="Folder containing scene subdirectories")
    parser.add_argument("--output-root", type=Path, required=True)
    parser.add_argument(
        "--scenes",
        nargs="+",
        default=["sim_r7:8", "sim_corner:8", "coffee_room:16", "koivu:16"],
        help="List of scene[:train_views] specs",
    )
    parser.add_argument("--modes", nargs="+", default=list(ABLATION_MODES), choices=ABLATION_MODES)
    parser.add_argument("--da3-cache-root", type=Path, default=None)
    parser.add_argument("--run-da3", action="store_true")
    parser.add_argument("--da3-model", type=str, default="depth-anything/DA3-BASE")
    parser.add_argument("--steps", type=int, default=7000)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--max-side", type=int, default=None)
    parser.add_argument("--force", action="store_true", help="Re-run even if metrics.json exists")
    args = parser.parse_args()

    args.output_root.mkdir(parents=True, exist_ok=True)
    cache_root = args.da3_cache_root or (args.output_root / "_da3_cache")
    all_rows: list[dict] = []

    for spec in args.scenes:
        if ":" in spec:
            scene_name, views_str = spec.split(":", 1)
            train_views = int(views_str)
        else:
            scene_name, train_views = spec, None

        scene_dir = args.data_root / scene_name
        if not scene_dir.exists():
            print(f"[SKIP] Missing scene directory: {scene_dir}")
            continue

        # Locate or designate cached DA3 raw.npz
        da3_raw = cache_root / scene_name / "raw.npz"
        if not da3_raw.exists() and (scene_dir / "da3_raw" / "raw.npz").exists():
            da3_raw = scene_dir / "da3_raw" / "raw.npz"

        for mode in args.modes:
            out_dir = args.output_root / scene_name / mode
            metrics_file = out_dir / "metrics.json"
            if metrics_file.exists() and not args.force:
                print(f"[RESUME] Using existing {metrics_file}")
                res = json.loads(metrics_file.read_text(encoding="utf-8"))
            else:
                cmd = [
                    sys.executable,
                    "-m",
                    "scripts.train_se_dgs",
                    "--scene-dir", str(scene_dir),
                    "--output-dir", str(out_dir),
                    "--mode", mode,
                    "--steps", str(args.steps),
                    "--seed", str(args.seed),
                    "--da3-raw", str(da3_raw),
                    "--save-da3-raw", str(da3_raw),
                    "--da3-model", args.da3_model,
                ]
                if train_views is not None:
                    cmd.extend(["--train-views", str(train_views)])
                if args.max_side is not None:
                    cmd.extend(["--max-side", str(args.max_side)])
                if args.run_da3:
                    cmd.append("--run-da3")
                print(f"\n>>> Running {scene_name} | {mode}")
                completed = subprocess.run(cmd, check=False)
                if completed.returncode != 0:
                    print(f"[ERROR] Failed: {scene_name} | {mode} (code={completed.returncode})")
                    continue
                res = json.loads(metrics_file.read_text(encoding="utf-8"))

            m = res["mean"]
            all_rows.append(
                {
                    "scene": scene_name,
                    "mode": mode,
                    "train_views": res["train_views"],
                    "test_views": res["test_views"],
                    "psnr_db": m.get("psnr_db"),
                    "ssim": m.get("ssim"),
                    "lpips": m.get("lpips"),
                    "depth_mae_m": m.get("depth_mae_m"),
                    "depth_abs_rel": m.get("depth_abs_rel"),
                    "depth_edge_mae_m": m.get("depth_edge_mae_m"),
                    "num_gaussians": res["num_gaussians"],
                    "train_seconds": res["train_seconds"],
                }
            )

    # Write CSV & Markdown summary tables
    summary_json = args.output_root / "ablation_summary.json"
    summary_csv = args.output_root / "ablation_summary.csv"
    summary_md = args.output_root / "ablation_summary.md"
    summary_json.write_text(json.dumps(all_rows, indent=2), encoding="utf-8")

    if all_rows:
        fieldnames = list(all_rows[0].keys())
        with summary_csv.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(all_rows)

        lines = [
            "# SE-DGS Cloud Ablation Summary",
            "",
            "| Scene | Mode | Views | PSNR ↑ | SSIM ↑ | LPIPS ↓ | Depth MAE (m) ↓ | AbsRel ↓ | Edge MAE (m) ↓ | GS | Time (s) |",
            "| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
        ]
        def _fmt(val: object, digits: int = 4) -> str:
            return "—" if val is None else f"{val:.{digits}f}" if isinstance(val, float) else str(val)

        for r in all_rows:
            lines.append(
                f"| {r['scene']} | `{r['mode']}` | {r['train_views']} | "
                f"{_fmt(r['psnr_db'], 2)} | {_fmt(r['ssim'], 4)} | {_fmt(r['lpips'], 4)} | "
                f"{_fmt(r['depth_mae_m'], 4)} | {_fmt(r['depth_abs_rel'], 4)} | {_fmt(r['depth_edge_mae_m'], 4)} | "
                f"{r['num_gaussians']} | {_fmt(r['train_seconds'], 1)} |"
            )
        summary_md.write_text("\n".join(lines) + "\n", encoding="utf-8")
        print(f"\nSaved summary tables to:\n  {summary_md}\n  {summary_csv}")

    # Automatically run post-training scientific analysis & chart generation
    print("\n>>> Running automated post-training analysis & chart generator ...")
    analyze_cmd = [
        sys.executable,
        "-m",
        "scripts.analyze_se_dgs_results",
        "--results-root",
        str(args.output_root),
    ]
    subprocess.run(analyze_cmd, check=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
