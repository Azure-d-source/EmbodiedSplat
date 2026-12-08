"""Build the paired-result figure, measured table, and matched render plate."""

from __future__ import annotations

import csv
from io import BytesIO
import json
from pathlib import Path
import tarfile

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.font_manager import FontProperties
from matplotlib.patches import Rectangle
from matplotlib.ticker import MaxNLocator
import numpy as np
from PIL import Image


DRAFT = Path(__file__).resolve().parent
ROOT = DRAFT.parents[2]
OUTPUT = DRAFT / "figures"
REPORT = ROOT / "outputs/outputs_se_dgs_multiseed/report"
ARCHIVE = ROOT / "outputs/outputs_se_dgs_multiseed_feedback_light.tar.gz"
SCENES = (("sim_r7", "Sim R7", "Synthetic depth"),
          ("coffee_room", "Coffee Room", "iPhone depth proxy"))
METRICS = (
    ("depth_mae_m", "Depth MAE (mm)", 1000, 2, -1),
    ("depth_edge_mae_m", "Edge MAE (mm)", 1000, 2, -1),
    ("ssim", "SSIM", 1, 3, 1),
    ("psnr_db", "PSNR (dB)", 1, 2, 1),
)
INK, MUTED, GRID = "#142922", "#576661", "#d9e2dd"
FAVORABLE, UNFAVORABLE = "#006951", "#a53f26"


def read_csv(path):
    with path.open(newline="", encoding="utf-8") as stream:
        return list(csv.DictReader(stream))


def save(fig, name):
    for extension in ("pdf", "png"):
        fig.savefig(OUTPUT / f"{name}.{extension}", dpi=170, facecolor="white")
    plt.close(fig)


def paired_results():
    stats = {(r["scene"], r["group"], r["metric"]): r
             for r in read_csv(REPORT / "seed_statistics.csv")}
    runs = {(r["scene"], r["seed"], r["mode"]): r for r in read_csv(REPORT / "per_seed.csv")}
    assert len(runs) == 12 and all(r["status"] == "completed" for r in runs.values())
    fig, cells = plt.subplots(2, 4, figsize=(10.6, 4.25))
    fig.subplots_adjust(left=.055, right=.98, bottom=.13, top=.78, wspace=.31, hspace=1.02)
    fig.text(.055, .944, "Paired change under a fixed training protocol", color=INK,
             fontsize=17, weight="bold")
    fig.text(.055, .88, "SE-DGS (G5) minus uniform depth (G1)  /  3 seeds per scene  /  7,000 steps",
             color=MUTED, fontsize=10)
    table = []
    for row_index, (scene, display, reference) in enumerate(SCENES):
        row_top = cells[row_index, 0].get_position().y1
        fig.text(.055, row_top + .038, f"{display}  /  {reference}", color=INK,
                 fontsize=11, weight="bold")
        for ax, (key, title, multiplier, decimals, preferred_sign) in zip(cells[row_index], METRICS):
            delta = stats[scene, "G5 − G1", key]
            assert delta["seeds"] == "42 123 2026" and delta["n"] == "3"
            mean, lo, hi = (float(delta[field]) * multiplier
                            for field in ("mean", "ci95_low", "ci95_high"))
            points = [multiplier * (float(runs[scene, seed, "G5_se_dgs"][key])
                                    - float(runs[scene, seed, "G1_uniform"][key]))
                      for seed in ("42", "123", "2026")]
            assert abs(np.mean(points) - mean) < 1e-8
            color = MUTED
            if lo > 0 or hi < 0:
                color = FAVORABLE if mean * preferred_sign > 0 else UNFAVORABLE
            limit = 1.18 * max(map(abs, [lo, hi, *points]))
            ax.axvline(0, ymax=.74, color="#98a4a0", ls=(0, (2, 2)), lw=.9, zorder=1)
            ax.errorbar(mean, .62, xerr=[[mean-lo], [hi-mean]], fmt="o", ms=4.5,
                        color=color, capsize=3.2, lw=1.8, zorder=4)
            ax.scatter(points, [.32, .26, .20], marker="o", s=18, facecolors="white",
                       edgecolors=color, linewidths=.9, zorder=3)
            ax.text(.5, .83, f"{mean:+.{decimals}f}  [{lo:+.{decimals}f}, {hi:+.{decimals}f}]",
                    transform=ax.transAxes, ha="center", color=color, fontsize=8.8)
            ax.set_title(title, loc="left", pad=0, fontsize=9.7, color=INK)
            ax.set(xlim=(-limit, limit), ylim=(0, 1), yticks=[])
            ax.xaxis.set_major_locator(MaxNLocator(4, symmetric=True))
            ax.tick_params(axis="x", labelsize=8, labelcolor=MUTED, color=GRID, length=3)
            for side in ("left", "right", "top"):
                ax.spines[side].set_visible(False)
            ax.spines["bottom"].set_color(GRID)
            g1, g5 = (float(stats[scene, g, key]["mean"]) * multiplier
                      for g in ("G1_uniform", "G5_se_dgs"))
            table.append(f"{display} & {title} & {g1:.{decimals}f} & {g5:.{decimals}f} & "
                         f"${mean:+.{decimals}f}$ & $[{lo:+.{decimals}f},\\,{hi:+.{decimals}f}]$ " + r"\\")
    fig.text(.055, .035, "Filled point: mean   |   Whisker: paired 95% t interval   |   Open points: paired seeds   |   Axes vary by panel",
             color=MUTED, fontsize=9)
    save(fig, "paired-results")
    (DRAFT / "paired-table.tex").write_text("\n".join(table) + "\n", encoding="utf-8")


def sample_renders():
    wanted = (("sim_r7", "eval_01_raised", "R7 · raised view 01", (.28, .78, .0, .51)),
              ("coffee_room", "frame_00031", "Coffee Room · frame 00031", (.43, .82, .30, .67)))
    with tarfile.open(ARCHIVE, "r:gz") as archive:
        named = {}
        for member in archive.getmembers():
            for scene, frame, _, _ in wanted:
                prefix = f"outputs_se_dgs_multiseed/{scene}/seed_42/"
                if not member.name.startswith(prefix):
                    continue
                for group in ("G1_uniform", "G5_se_dgs"):
                    for kind in ("pred", "eval"):
                        if member.name == f"{prefix}{group}/eval_renders/{kind}_{frame}.png":
                            with Image.open(BytesIO(archive.extractfile(member).read())) as image:
                                named[scene, group, kind] = np.asarray(image.convert("RGB"))
    fig = plt.figure(figsize=(10.6, 5.72))
    grid = fig.add_gridspec(6, 3, left=.055, right=.98, bottom=.045, top=.905,
                           wspace=.035, hspace=.13, height_ratios=[.50,2,1.12,.25,2,1.12])
    fig.text(.055, .955, "Matched held-out views with fixed crops", color=INK,
             fontsize=17, weight="bold")
    for row, (scene, _, name, (a, b, c, d)) in enumerate(wanted):
        g1 = named[scene, "G1_uniform", "pred"]
        g5 = named[scene, "G5_se_dgs", "pred"]
        h, w = g1.shape[:2]
        ref = named[scene, "G5_se_dgs", "eval"][:, :w]
        assert np.array_equal(ref, named[scene, "G1_uniform", "eval"][:, :w])
        assert ref.shape == g1.shape == g5.shape
        x0, x1, y0, y1 = int(a*w), int(b*w), int(c*h), int(d*h)
        labels = fig.add_subplot(grid[3*row, :])
        labels.set_axis_off()
        labels.text(0, .82 if row == 0 else .5, name + "  /  seed 42", va="center", color=MUTED, fontsize=9)
        for col, (label, rgb) in enumerate(zip(("Reference RGB", "G1 · Uniform depth", "G5 · SE-DGS"), (ref,g1,g5))):
            full = fig.add_subplot(grid[3*row+1, col])
            full.imshow(rgb)
            full.add_patch(Rectangle((x0, y0), x1-x0, y1-y0, fill=False, ec="#ffd15a", lw=1.3))
            full.set_axis_off()
            if row == 0:
                full.set_title(label, fontsize=10, color=INK, pad=3, weight="bold")
            crop = fig.add_subplot(grid[3*row+2, col])
            crop.imshow(rgb[y0:y1, x0:x1], interpolation="nearest")
            crop.set_axis_off()
    save(fig, "render-comparison")


def capture_case():
    source = ROOT / "data/real-custom-cheese"
    paths = (source / "colmap_baseline/images/frame_00010.jpg",
             source / "smoke_brush_2k/eval_2000/frame_00010.png")
    info = json.loads((source / "dataset_manifest.json").read_text(encoding="utf-8"))
    train = info["split"]["train_count"]
    held_out = info["split"]["holdout_count"]
    count = info["brush_smoke_2k"]["gaussians"]
    bg, high, low = "#11231e", "#fff9ea", "#b8c9c0"
    windows_font = Path("C:/Windows/Fonts/msyh.ttc")
    windows_bold = windows_font.with_name("msyhbd.ttc")
    regular = FontProperties(fname=windows_font) if windows_font.exists() else FontProperties(family="Noto Sans CJK SC")
    bold = FontProperties(fname=windows_bold) if windows_bold.exists() else FontProperties(family="Noto Sans CJK SC", weight="bold")
    fig = plt.figure(figsize=(12.8, 7.2), facecolor=bg)
    fig.text(.052, .925, "行视棱境  /  团队手持采集", fontproperties=regular, fontsize=13, color="#8bceab")
    fig.text(.052, .849, "从手持照片到三维重建", fontproperties=bold, fontsize=34, color=high)
    fig.text(.052, .786, "奶酪样件  ·  Brush 训练 2,000 步  ·  共享 SfM 位姿", fontproperties=regular, fontsize=14, color=low)
    images = []
    for path in paths:
        with Image.open(path) as frame:
            images.append(np.asarray(frame.convert("RGB")))
    assert images[0].shape == images[1].shape
    for left, label, rgb in zip((.052, .513), ("留出帧原始照片", "同一机位的 3DGS 渲染"), images):
        h, w = rgb.shape[:2]
        ax = fig.add_axes([left, .203, .433, .537])
        ax.imshow(rgb[int(.10*h):int(.65*h), int(.08*w):int(.92*w)])
        ax.set_axis_off()
        fig.text(left + .2165, .159, label, fontproperties=bold, color=high, fontsize=14, ha="center")
    fig.text(.052, .078, f"{train} 训练视角  /  {held_out} 留出视角  /  {count:,} 个高斯",
             fontproperties=regular, fontsize=12, color=low)
    fig.text(.945, .078, "留出帧 00010  /  两图裁切范围一致", fontproperties=regular, fontsize=11, color=low, ha="right")
    fig.savefig(OUTPUT / "handheld-capture-case.png", dpi=150, facecolor=bg)
    plt.close(fig)


if __name__ == "__main__":
    OUTPUT.mkdir(exist_ok=True)
    paired_results()
    sample_renders()
    capture_case()
