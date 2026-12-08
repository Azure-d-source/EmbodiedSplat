"""Automated post-training analysis, statistical deltas, and publication-grade charts for SE-DGS."""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path
from typing import Any

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from PIL import Image, ImageDraw

MODE_ORDER = [
    "G0_rgb",
    "G1_uniform",
    "G2_conf",
    "G3_v1_signed",
    "G4_se_gate",
    "G5_se_dgs",
    "G5_grad",
]

MODE_LABELS = {
    "G0_rgb": "G0: RGB Only",
    "G1_uniform": "G1: Uniform DA3",
    "G2_conf": "G2: DA3 Conf",
    "G3_v1_signed": "G3: Signed v1",
    "G4_se_gate": "G4: +SE-Gate",
    "G5_se_dgs": "G5: SE-DGS (Ours)",
    "G5_grad": "G5-grad: RelGrad",
}

MODE_COLORS = {
    "G0_rgb": "#94a3b8",
    "G1_uniform": "#64748b",
    "G2_conf": "#60a5fa",
    "G3_v1_signed": "#38bdf8",
    "G4_se_gate": "#f59e0b",
    "G5_se_dgs": "#10b981",
    "G5_grad": "#a78bfa",
}


def load_all_metrics(results_root: Path) -> dict[str, dict[str, dict[str, Any]]]:
    data: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    for mfile in sorted(results_root.glob("*/*/metrics.json")):
        mode = mfile.parent.name
        scene = mfile.parent.parent.name
        if scene.startswith("_") or scene == "report":
            continue
        data[scene][mode] = json.loads(mfile.read_text(encoding="utf-8"))
    return dict(data)


def plot_rgb_ablation(data: dict[str, dict[str, Any]], out_path: Path) -> None:
    scenes = sorted(data.keys())
    modes = [m for m in MODE_ORDER if any(m in data[s] for s in scenes)]
    if not scenes or not modes:
        return

    fig, axes = plt.subplots(2, 1, figsize=(max(10, 2.4 * len(scenes)), 8.5), sharex=True)
    x = np.arange(len(scenes))
    width = 0.8 / max(len(modes), 1)

    for ax, metric_key, ylabel, fmt in (
        (axes[0], "psnr_db", "Held-out PSNR (dB) ↑", "{:.2f}"),
        (axes[1], "ssim", "Held-out SSIM ↑", "{:.3f}"),
    ):
        for i, mode in enumerate(modes):
            vals = [data[s].get(mode, {}).get("mean", {}).get(metric_key) or 0.0 for s in scenes]
            offset = (i - (len(modes) - 1) / 2.0) * width
            bars = ax.bar(
                x + offset,
                vals,
                width * 0.92,
                label=MODE_LABELS.get(mode, mode),
                color=MODE_COLORS.get(mode, "#334155"),
                edgecolor="#0f172a" if mode == "G5_se_dgs" else "none",
                linewidth=1.2 if mode == "G5_se_dgs" else 0.0,
            )
            if mode in ("G0_rgb", "G1_uniform", "G5_se_dgs"):
                for b, v in zip(bars, vals):
                    if v > 0:
                        ax.text(
                            b.get_x() + b.get_width() / 2,
                            v,
                            fmt.format(v),
                            ha="center",
                            va="bottom",
                            fontsize=7.5,
                            fontweight="bold" if mode == "G5_se_dgs" else "normal",
                            rotation=90 if len(scenes) >= 5 else 0,
                        )
        ax.set_ylabel(ylabel, fontsize=10, fontweight="bold")
        ax.grid(axis="y", linestyle="--", alpha=0.35)
        ax.spines["top"].set_visible(False)
        ax.spines["right"].set_visible(False)

    axes[0].set_title("SE-DGS Held-out Rendering Quality Ablation (PSNR & SSIM)", fontsize=12, fontweight="bold")
    axes[0].legend(ncol=min(4, len(modes)), frameon=False, fontsize=8.5, loc="upper center", bbox_to_anchor=(0.5, 1.24))
    axes[1].set_xticks(x)
    axes[1].set_xticklabels(scenes, rotation=15, ha="right", fontsize=9.5)
    fig.tight_layout()
    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)


def plot_geometry_ablation(data: dict[str, dict[str, Any]], out_path: Path) -> None:
    depth_scenes = [
        s
        for s in sorted(data.keys())
        if any(data[s][m]["mean"].get("depth_mae_m") is not None for m in data[s])
    ]
    modes = [m for m in MODE_ORDER if any(m in data[s] for s in depth_scenes)]
    if not depth_scenes or not modes:
        return

    fig, axes = plt.subplots(3, 1, figsize=(max(9, 2.5 * len(depth_scenes)), 10.5), sharex=True)
    x = np.arange(len(depth_scenes))
    width = 0.8 / max(len(modes), 1)

    for ax, key, ylabel in (
        (axes[0], "depth_mae_m", "Depth MAE (m) ↓"),
        (axes[1], "depth_abs_rel", "Depth AbsRel ↓"),
        (axes[2], "depth_edge_mae_m", "Depth Boundary MAE (m) ↓"),
    ):
        for i, mode in enumerate(modes):
            vals = [data[s].get(mode, {}).get("mean", {}).get(key) or 0.0 for s in depth_scenes]
            offset = (i - (len(modes) - 1) / 2.0) * width
            bars = ax.bar(
                x + offset,
                vals,
                width * 0.92,
                label=MODE_LABELS.get(mode, mode),
                color=MODE_COLORS.get(mode, "#334155"),
                edgecolor="#0f172a" if mode == "G5_se_dgs" else "none",
                linewidth=1.2 if mode == "G5_se_dgs" else 0.0,
            )
            if mode in ("G0_rgb", "G1_uniform", "G5_se_dgs"):
                for b, v in zip(bars, vals):
                    if v > 0:
                        ax.text(
                            b.get_x() + b.get_width() / 2,
                            v,
                            f"{v:.3f}",
                            ha="center",
                            va="bottom",
                            fontsize=7.5,
                            fontweight="bold" if mode == "G5_se_dgs" else "normal",
                        )
        ax.set_ylabel(ylabel, fontsize=10, fontweight="bold")
        ax.grid(axis="y", linestyle="--", alpha=0.35)
        ax.spines["top"].set_visible(False)
        ax.spines["right"].set_visible(False)

    axes[0].set_title("SE-DGS Held-out 3D Geometry Accuracy Ablation", fontsize=12, fontweight="bold")
    axes[0].legend(ncol=min(4, len(modes)), frameon=False, fontsize=8.5, loc="upper center", bbox_to_anchor=(0.5, 1.28))
    axes[2].set_xticks(x)
    axes[2].set_xticklabels(depth_scenes, fontsize=10)
    fig.tight_layout()
    fig.savefig(out_path, dpi=300, bbox_inches="tight")
    plt.close(fig)


def plot_training_curves(results_root: Path, scene: str, out_path: Path) -> None:
    logs: dict[str, dict[str, list[float]]] = {}
    for mode in MODE_ORDER:
        csv_p = results_root / scene / mode / "train_log.csv"
        if not csv_p.exists():
            continue
        cols: dict[str, list[float]] = defaultdict(list)
        with csv_p.open("r", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                for k, v in row.items():
                    cols[k].append(float(v))
        if cols:
            logs[mode] = dict(cols)
    if not logs:
        return

    fig, axes = plt.subplots(2, 2, figsize=(12, 8))
    # 1. RGB Loss
    ax = axes[0, 0]
    for mode, cols in logs.items():
        ax.plot(cols["step"], cols["loss_rgb"], label=MODE_LABELS.get(mode, mode), color=MODE_COLORS.get(mode), linewidth=2.0 if mode == "G5_se_dgs" else 1.2)
    ax.set_title(f"{scene}: RGB Photometric Loss")
    ax.set_xlabel("Step")
    ax.set_ylabel("0.8 L1 + 0.2 (1-SSIM)")
    ax.grid(True, linestyle="--", alpha=0.3)
    ax.legend(fontsize=7.5, frameon=False)

    # 2. G5 Decomposed Geometry Losses
    ax = axes[0, 1]
    if "G5_se_dgs" in logs:
        c5 = logs["G5_se_dgs"]
        ax.plot(c5["step"], c5["loss_metric"], label="Metric Huber", color="#10b981", linewidth=1.8)
        ax.plot(c5["step"], c5["loss_ordinal"], label="Ordinal Ranking", color="#f59e0b", linewidth=1.8)
        ax.plot(c5["step"], c5["loss_surface"], label="Edge-Normal Surface", color="#6366f1", linewidth=1.8)
        ax.legend(fontsize=8.5, frameon=False)
    ax.set_title(f"{scene}: SE-DGS (G5) DMOS Loss Breakdown")
    ax.set_xlabel("Step")
    ax.set_ylabel("Unscaled Term Loss")
    ax.grid(True, linestyle="--", alpha=0.3)

    # 3. Gaussian count
    ax = axes[1, 0]
    for mode, cols in logs.items():
        ax.plot(cols["step"], np.array(cols["num_gaussians"]) / 1000.0, label=MODE_LABELS.get(mode, mode), color=MODE_COLORS.get(mode), linewidth=2.0 if mode == "G5_se_dgs" else 1.2)
    ax.set_title(f"{scene}: Active Gaussians (k)")
    ax.set_xlabel("Step")
    ax.set_ylabel("Gaussians (thousands)")
    ax.grid(True, linestyle="--", alpha=0.3)

    # 4. Online Gate B2 eta & effective metric coverage
    ax = axes[1, 1]
    if "G5_se_dgs" in logs:
        c5 = logs["G5_se_dgs"]
        ax.plot(c5["step"], c5["eta"], label="Online Gate eta(t)", color="#ef4444", linewidth=1.8)
        ax.plot(c5["step"], c5["eff_metric_cov"], label="Effective Metric Coverage", color="#0ea5e9", linewidth=1.8)
        ax.legend(fontsize=8.5, frameon=False)
    ax.set_title(f"{scene}: B2 Online Co-Evolution Gate Dynamics")
    ax.set_xlabel("Step")
    ax.set_ylabel("Ratio [0, 1]")
    ax.grid(True, linestyle="--", alpha=0.3)

    fig.tight_layout()
    fig.savefig(out_path, dpi=250, bbox_inches="tight")
    plt.close(fig)


def build_qualitative_montage(results_root: Path, scene: str, data_scene: dict[str, Any], out_path: Path) -> None:
    show_modes = [m for m in ("G0_rgb", "G1_uniform", "G3_v1_signed", "G5_se_dgs") if m in data_scene]
    if len(show_modes) < 2:
        return
    ref_dir = results_root / scene / show_modes[0] / "eval_renders"
    pred_files = sorted(ref_dir.glob("pred_*.png"))[:3]
    if not pred_files:
        return

    rows = []
    for pf in pred_files:
        stem = pf.stem.replace("pred_", "")
        tiles = []
        gt_file = results_root / scene / "G0_rgb" / "eval_renders" / f"gt_{stem}.png"
        if gt_file.exists():
            tiles.append(("GT", Image.open(gt_file).convert("RGB")))
        for m in show_modes:
            p = results_root / scene / m / "eval_renders" / f"pred_{stem}.png"
            if p.exists():
                psnr_val = None
                for pv in data_scene[m].get("per_view", []):
                    if Path(pv["name"]).stem == stem:
                        psnr_val = pv.get("psnr_db")
                        break
                lbl = f"{m} ({psnr_val:.2f}dB)" if psnr_val is not None else m
                tiles.append((lbl, Image.open(p).convert("RGB")))
        if not tiles:
            continue
        w, h = tiles[0][1].size
        scale = min(1.0, 420.0 / max(w, 1))
        tw, th = int(w * scale), int(h * scale)
        banner = 26
        strip = Image.new("RGB", (tw * len(tiles), th + banner), (20, 24, 33))
        draw = ImageDraw.Draw(strip)
        for idx, (lbl, im) in enumerate(tiles):
            strip.paste(im.resize((tw, th), Image.Resampling.LANCZOS), (idx * tw, banner))
            color = (52, 211, 153) if "G5_se_dgs" in lbl else (241, 245, 249)
            draw.text((idx * tw + 8, 6), lbl, fill=color)
        rows.append(strip)

    if rows:
        total_h = sum(r.height for r in rows)
        max_w = max(r.width for r in rows)
        canvas = Image.new("RGB", (max_w, total_h), (20, 24, 33))
        y = 0
        for r in rows:
            canvas.paste(r, (0, y))
            y += r.height
        canvas.save(out_path)


def write_analysis_report(data: dict[str, dict[str, Any]], report_dir: Path) -> None:
    lines = [
        "# SE-DGS Cloud Experiment Feedback & Scientific Analysis Report",
        "",
        "## 1. Per-Scene Quantitative Summary",
        "",
        "| Scene | Mode | Views | PSNR (dB) ↑ | SSIM ↑ | LPIPS ↓ | Depth MAE (m) ↓ | AbsRel ↓ | Edge MAE (m) ↓ | GS | Time (s) |",
        "| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]

    def _f(v: Any, d: int = 4) -> str:
        return "—" if v is None else f"{v:.{d}f}"

    for scene in sorted(data.keys()):
        for mode in MODE_ORDER:
            if mode not in data[scene]:
                continue
            r = data[scene][mode]
            m = r["mean"]
            lines.append(
                f"| {scene} | `{mode}` | {r['train_views']} | "
                f"{_f(m.get('psnr_db'), 2)} | {_f(m.get('ssim'), 4)} | {_f(m.get('lpips'), 4)} | "
                f"{_f(m.get('depth_mae_m'), 4)} | {_f(m.get('depth_abs_rel'), 4)} | {_f(m.get('depth_edge_mae_m'), 4)} | "
                f"{r['num_gaussians']} | {_f(r['train_seconds'], 1)} |"
            )

    lines.extend(["", "## 2. Component Attribution Deltas (G5_se_dgs vs Baselines)", ""])
    lines.append("| Scene | ΔPSNR vs G0 | ΔPSNR vs G1 (Uniform) | ΔPSNR vs G2 (Conf) | ΔPSNR vs G3 (v1) | ΔPSNR vs G4 (Gate) | ΔPSNR vs G5_grad | ΔDepthMAE vs G1 |")
    lines.append("| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |")

    def _delta(scene_dict: dict[str, Any], a: str, b: str, key: str, digits: int = 2) -> str:
        va = scene_dict.get(a, {}).get("mean", {}).get(key)
        vb = scene_dict.get(b, {}).get("mean", {}).get(key)
        if va is None or vb is None:
            return "—"
        diff = va - vb
        sign = "+" if diff >= 0 else ""
        return f"{sign}{diff:.{digits}f}"

    for scene in sorted(data.keys()):
        sd = data[scene]
        if "G5_se_dgs" not in sd:
            continue
        lines.append(
            f"| {scene} | {_delta(sd, 'G5_se_dgs', 'G0_rgb', 'psnr_db')} | "
            f"{_delta(sd, 'G5_se_dgs', 'G1_uniform', 'psnr_db')} | "
            f"{_delta(sd, 'G5_se_dgs', 'G2_conf', 'psnr_db')} | "
            f"{_delta(sd, 'G5_se_dgs', 'G3_v1_signed', 'psnr_db')} | "
            f"{_delta(sd, 'G5_se_dgs', 'G4_se_gate', 'psnr_db')} | "
            f"{_delta(sd, 'G5_se_dgs', 'G5_grad', 'psnr_db')} | "
            f"{_delta(sd, 'G5_se_dgs', 'G1_uniform', 'depth_mae_m', 4)} |"
        )

    # Embodied Dual-Height vs Low-Only comparison on self-captured real photos
    if "selfcap_low_only_28" in data and "selfcap_dual_height_28" in data:
        lines.extend(["", "## 3. Self-Captured Embodied Dual-Height vs Low-Only (Same 28-Frame Budget, Same 7 Holdouts)", ""])
        lines.append("| Method | Low-Only 28 PSNR ↑ | Dual-Height 28 PSNR ↑ | Dual-Height Gain | Low-Only SSIM | Dual-Height SSIM |")
        lines.append("| :--- | ---: | ---: | ---: | ---: | ---: |")
        for m in MODE_ORDER:
            lo = data["selfcap_low_only_28"].get(m, {}).get("mean", {})
            dh = data["selfcap_dual_height_28"].get(m, {}).get("mean", {})
            if not lo or not dh:
                continue
            dp = (dh["psnr_db"] - lo["psnr_db"]) if (dh.get("psnr_db") and lo.get("psnr_db")) else None
            lines.append(
                f"| `{m}` | {_f(lo.get('psnr_db'), 2)} | {_f(dh.get('psnr_db'), 2)} | "
                f"{('+' + f'{dp:.2f}') if dp is not None and dp >= 0 else _f(dp, 2)} dB | "
                f"{_f(lo.get('ssim'), 4)} | {_f(dh.get('ssim'), 4)} |"
            )

    lines.extend([
        "",
        "## 4. Generated Feedback Figures",
        "- `fig1_rgb_ablation.png`: Held-out PSNR & SSIM across all scenes and 7 groups",
        "- `fig2_geometry_ablation.png`: Held-out Depth MAE, AbsRel & Depth Boundary MAE",
        "- `fig3_training_dynamics_<scene>.png`: Step-by-step loss curves, Gaussian counts, and B2 online gate dynamics",
        "- `fig4_qualitative_montage_<scene>.png`: Held-out GT vs G0 vs G1 vs G3 vs G5 visual strip",
    ])
    (report_dir / "analysis_report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results-root", type=Path, required=True)
    parser.add_argument(
        "--multiseed-config", type=Path, help="Summarize a fixed multi-seed campaign."
    )
    parser.add_argument("--record", type=Path, help="Update the multi-seed experiment record.")
    parser.add_argument("--web-data", type=Path, help="Export results for the research workbench.")
    args = parser.parse_args()

    if args.multiseed_config is not None:
        from scripts.run_se_dgs_multiseed import load_config, write_report

        write_report(
            load_config(args.multiseed_config), args.results_root, args.record, args.web_data
        )
        return 0
    if args.record is not None or args.web_data is not None:
        parser.error("--record and --web-data require --multiseed-config")

    data = load_all_metrics(args.results_root)
    if not data:
        print(f"[WARN] No metrics.json found under {args.results_root}")
        return 1

    report_dir = args.results_root / "report"
    report_dir.mkdir(parents=True, exist_ok=True)
    write_analysis_report(data, report_dir)
    plot_rgb_ablation(data, report_dir / "fig1_rgb_ablation.png")
    plot_geometry_ablation(data, report_dir / "fig2_geometry_ablation.png")
    for scene in sorted(data.keys()):
        plot_training_curves(args.results_root, scene, report_dir / f"fig3_training_dynamics_{scene}.png")
        build_qualitative_montage(args.results_root, scene, data[scene], report_dir / f"fig4_qualitative_montage_{scene}.png")

    print(f"[REPORT READY] {report_dir / 'analysis_report.md'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
