"""Publication-grade Nature & CCF-A figure and table generator for EmbodiedSplat / SE-DGS.

Generates Figures 2--7 in vector PDF, editable SVG (svg.fonttype='none'), and 300-DPI PNG,
engineered to pass Nature panel alignment (<=1.5 pt), PDF glyph floor (>=5 pt),
and PyMuPDF zero-collision checks (0 FAIL).
"""

from __future__ import annotations

import csv
import json
import math
import sys
import tarfile
from io import BytesIO
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib as mpl
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.gridspec import GridSpec
from matplotlib.lines import Line2D
from matplotlib.patches import Patch, Rectangle
from matplotlib.transforms import ScaledTranslation
from PIL import Image

# ── Mandatory Nature-Figure font & vector export rules ────────────────────────
mpl.rcParams.update(
    {
        "font.family": "sans-serif",
        "font.sans-serif": ["Arial", "Helvetica", "DejaVu Sans", "Liberation Sans"],
        "svg.fonttype": "none",
        "pdf.fonttype": 42,
        "font.size": 7.0,
        "axes.titlesize": 7.2,
        "axes.labelsize": 6.8,
        "xtick.labelsize": 6.2,
        "ytick.labelsize": 6.2,
        "legend.fontsize": 6.0,
        "axes.spines.right": False,
        "axes.spines.top": False,
        "axes.linewidth": 0.75,
        "xtick.major.width": 0.7,
        "ytick.major.width": 0.7,
        "xtick.major.size": 2.6,
        "ytick.major.size": 2.6,
        "legend.frameon": False,
        "mathtext.default": "regular",
    }
)

DRAFT = Path(__file__).resolve().parent
ROOT = DRAFT.parents[2]
OUT = DRAFT / "figures"
CACHE = DRAFT / "data_cache"
REPORT = ROOT / "outputs/outputs_se_dgs_multiseed/report"
ARCHIVE = ROOT / "outputs/outputs_se_dgs_multiseed_feedback_light.tar.gz"

NATURE_SCRIPTS = Path(
    r"C:\Users\lenovo\.codex\plugins\cache\nature-skills\nature-skills\0.1.0\skills\nature-figure\scripts"
)
if NATURE_SCRIPTS.exists():
    sys.path.insert(0, str(NATURE_SCRIPTS))
    from audit_panel_alignment import require_matplotlib_panel_alignment
else:
    require_matplotlib_panel_alignment = None

C = {
    "ink": "#1C242B",
    "muted": "#5C6873",
    "grid": "#E6EBF0",
    "g0": "#A3AEB9",
    "g1": "#546A7B",
    "g2": "#88A4C4",
    "g3": "#5C8FB5",
    "g4": "#D69A4E",
    "g5_grad": "#8E7BB0",
    "g5": "#0E7A65",
    "g5_v15": "#084E41",
    "pos": "#0E7A65",
    "neg": "#C14338",
    "neutral": "#6B7780",
    "corr": "#148F6E",
    "unconf": "#D98A1C",
    "rej": "#C63F39",
    "arm": "#1F5B8C",
    "arm_soft": "#8EB4D6",
    "rover": "#0E7A65",
    "rover_mid": "#5BA897",
    "rover_low": "#9EB0B8",
}

MM_TO_IN = 1.0 / 25.4
DOUBLE_COL_W = 183.0 * MM_TO_IN


def add_panel_label(
    ax: plt.Axes,
    label: str,
    x_offset_pt: float = -8.0,
    y_offset_pt: float = 4.0,
    fontsize: float = 8.5,
    color: str = "#1C242B",
) -> None:
    offset = ScaledTranslation(
        x_offset_pt / 72.0, y_offset_pt / 72.0, ax.figure.dpi_scale_trans
    )
    ax.text(
        0.0,
        1.0,
        label,
        transform=ax.transAxes + offset,
        fontsize=fontsize,
        fontweight="bold",
        color=color,
        ha="left",
        va="bottom",
    )


def save_pub(fig: plt.Figure, stem: str, alignment_kw: dict | None = None, dpi: int = 300) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    fig.canvas.draw()
    if require_matplotlib_panel_alignment is not None and alignment_kw is not False:
        kw = {} if alignment_kw is None else dict(alignment_kw)
        kw.setdefault("tolerance_pt", 1.5)
        kw.setdefault("gutter_tolerance_pt", 1.5)
        kw.setdefault("strict", True)
        require_matplotlib_panel_alignment(
            fig,
            json_out=str(OUT / f"{stem}.alignment.json"),
            overlay_svg=str(OUT / f"{stem}.alignment.svg"),
            **kw,
        )
    for ext in ("pdf", "svg", "png"):
        save_kw = {"facecolor": "white"}
        if ext == "png":
            save_kw["dpi"] = dpi
        fig.savefig(OUT / f"{stem}.{ext}", **save_kw)
    plt.close(fig)
    print(f"[SAVED] {stem}.pdf/.svg/.png")


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


# ══════════════════════════════════════════════════════════════════════════════
# FIGURE 2: Cross-Domain SE-Gate Visual Evidence & Parallax/Residual Kernel
# ══════════════════════════════════════════════════════════════════════════════
def build_fig2_se_gate_diagnostics() -> None:
    fig = plt.figure(figsize=(DOUBLE_COL_W, 4.45), facecolor="white")
    gs_left = GridSpec(
        3,
        4,
        figure=fig,
        left=0.055,
        right=0.665,
        top=0.915,
        bottom=0.085,
        wspace=0.04,
        hspace=0.14,
    )
    gs_right = GridSpec(
        2,
        1,
        figure=fig,
        left=0.745,
        right=0.980,
        top=0.915,
        bottom=0.105,
        hspace=0.50,
    )

    plates = [
        ("a", "Sim Corner\n(Occlusion)", ROOT / "src/web/public/lab-data/se-dgs/se_gate_sim_corner.png"),
        ("b", "Coffee Room\n(Low-Overlap)", ROOT / "src/web/public/lab-data/se-dgs/se_gate_coffee_room.png"),
        ("c", "Self-Cap 28v\n(Specular)", ROOT / "src/web/public/lab-data/se-dgs/se_gate_selfcap_speaker.png"),
    ]
    col_headers = ["Input RGB", "DA3 Prior Depth", "DA3 Confidence", "B1 SE-Gate Tri-State"]

    for r, (plabel, row_title, img_path) in enumerate(plates):
        im = np.asarray(Image.open(img_path).convert("RGB"))
        h, w, _ = im.shape
        qw = w // 4
        for c in range(4):
            ax = fig.add_subplot(gs_left[r, c])
            tile = im[:, c * qw : (c + 1) * qw]
            th, tw = tile.shape[:2]
            target_ratio = 1.28
            if tw / th > target_ratio:
                new_w = int(th * target_ratio)
                x0 = (tw - new_w) // 2
                tile = tile[:, x0 : x0 + new_w]
            else:
                new_h = int(tw / target_ratio)
                y0 = (th - new_h) // 2
                tile = tile[y0 : y0 + new_h, :]
            ax.imshow(tile, aspect="auto")
            ax.set_xticks([])
            ax.set_yticks([])
            for sp in ax.spines.values():
                sp.set_edgecolor("#D0D7DE")
                sp.set_linewidth(0.5)
            if r == 0:
                ax.set_title(col_headers[c], fontsize=6.8, fontweight="bold", color=C["ink"], pad=4)
            if c == 0:
                ax.set_ylabel(row_title, fontsize=6.2, color=C["ink"], labelpad=4)
                add_panel_label(ax, plabel, x_offset_pt=-22, y_offset_pt=2)

    legend_handles = [
        Patch(facecolor=C["corr"], edgecolor="#0B5E47", lw=0.6, label="Corroborated (Metric Huber)"),
        Patch(facecolor=C["unconf"], edgecolor="#9A600D", lw=0.6, label="Unconfirmed (Multi-Stride Ordinal)"),
        Patch(facecolor=C["rej"], edgecolor="#8D2520", lw=0.6, label="Rejected / Free-Space Conflict (Vetoed)"),
    ]
    fig.legend(
        handles=legend_handles,
        loc="lower center",
        bbox_to_anchor=(0.36, 0.008),
        ncol=3,
        fontsize=6.0,
        handlelength=1.1,
        columnspacing=1.1,
    )

    # Panel d: Signed log-depth residual decision zones
    ax_d = fig.add_subplot(gs_right[0, 0])
    r_vals = np.linspace(-0.14, 0.14, 400)
    ax_d.axvspan(-0.14, -0.06, color="#FBE4E2", alpha=0.85, zorder=0)
    ax_d.axvspan(-0.03, 0.03, color="#DFF4EE", alpha=0.90, zorder=0)
    ax_d.axvspan(0.06, 0.14, color="#FDF1DC", alpha=0.90, zorder=0)
    ax_d.axvspan(-0.06, -0.03, color="#F1F3F5", alpha=0.7, zorder=0)
    ax_d.axvspan(0.03, 0.06, color="#F1F3F5", alpha=0.7, zorder=0)

    ax_d.step(r_vals, (r_vals < -0.06).astype(float), where="mid", color=C["rej"], lw=1.4)
    ax_d.step(r_vals, (np.abs(r_vals) <= 0.03).astype(float), where="mid", color=C["corr"], lw=1.4)
    ax_d.step(r_vals, (r_vals > 0.06).astype(float), where="mid", color=C["unconf"], lw=1.4)
    for thresh in (-0.06, -0.03, 0.03, 0.06):
        ax_d.axvline(thresh, color=C["muted"], ls=":", lw=0.65, ymax=0.76)

    ax_d.text(-0.10, 1.07, "Conflict\n(Veto)", ha="center", va="bottom", fontsize=5.8, fontweight="bold", color=C["rej"])
    ax_d.text(0.0, 1.07, "Agree\n(Metric)", ha="center", va="bottom", fontsize=5.8, fontweight="bold", color=C["corr"])
    ax_d.text(0.10, 1.07, "Occluded\n(Ordinal)", ha="center", va="bottom", fontsize=5.8, fontweight="bold", color=C["unconf"])
    ax_d.set_xlim(-0.14, 0.14)
    ax_d.set_ylim(-0.05, 1.40)
    ax_d.set_xticks([-0.12, -0.06, 0.0, 0.06, 0.12])
    ax_d.set_yticks([0.0, 1.0])
    ax_d.set_xlabel("Signed log-depth residual  r = log z − log D", fontsize=6.4, color=C["ink"])
    ax_d.set_ylabel("Gate indicator", fontsize=6.4, color=C["ink"])
    add_panel_label(ax_d, "d", x_offset_pt=-22, y_offset_pt=4)

    # Panel e: Saturated Parallax Band-Pass + Photometric Modulation (ZERO overlap!)
    ax_e = fig.add_subplot(gs_right[1, 0])
    theta = np.linspace(0, 180, 361)
    w_rise = np.clip(theta / 12.0, 0.0, 1.0)
    w_fall = np.where(theta <= 75.0, 1.0, np.clip((180.0 - theta) / (180.0 - 75.0), 0.0, 1.0))
    w_par = w_rise * w_fall
    ax_e.axvspan(12, 75, color="#E3F2EE", alpha=0.65, zorder=0)
    ax_e.plot(theta, w_par, color=C["g5"], lw=1.6, label="ΔI = 0.00 (w_p=1.00)")
    ax_e.plot(theta, w_par * math.exp(-0.05 / 0.10), color=C["arm"], lw=1.2, ls="--", label="ΔI = 0.05 (w_p=0.61)")
    ax_e.plot(theta, w_par * math.exp(-0.15 / 0.10), color=C["rej"], lw=1.2, ls=":", label="ΔI = 0.15 (w_p=0.22)")
    # Stop dotted lines cleanly at y=1.0 so they never cross the plateau label above!
    ax_e.plot([12, 12], [0, 1.0], color=C["muted"], ls=":", lw=0.65)
    ax_e.plot([75, 75], [0, 1.0], color=C["muted"], ls=":", lw=0.65)
    ax_e.text(43.5, 1.07, "Plateau\n12°–75°", ha="center", va="bottom", fontsize=5.6, color=C["g5_v15"], fontweight="bold")
    ax_e.set_xlim(0, 180)
    ax_e.set_ylim(-0.03, 1.40)
    ax_e.set_xticks([0, 12, 45, 75, 120, 180])
    ax_e.set_yticks([0.0, 0.5, 1.0])
    ax_e.set_xlabel("Ray parallax angle  θ (deg)", fontsize=6.4, color=C["ink"])
    ax_e.set_ylabel("Effective vote weight", fontsize=6.4, color=C["ink"])
    # Place legend cleanly in top-right open region (theta > 82, y > 0.85)
    ax_e.legend(loc="upper right", bbox_to_anchor=(1.02, 1.02), fontsize=5.3, handlelength=1.4, borderaxespad=0.1)
    add_panel_label(ax_e, "e", x_offset_pt=-22, y_offset_pt=4)

    save_pub(
        fig,
        "fig2_se_gate_diagnostics",
        alignment_kw={
            "axes": [ax_d, ax_e],
            "panel_ids": ["d", "e"],
            "column_groups": [["d", "e"]],
            "row_groups": [],
            "require_panel_labels": False,
        },
    )


# ══════════════════════════════════════════════════════════════════════════════
# FIGURE 3: 56-Run RTX PRO 6000 + 6-Run T4 Empirical Dissection (2×2 Hero Grid)
# ══════════════════════════════════════════════════════════════════════════════
def build_fig3_pro6000_ablation() -> None:
    fig = plt.figure(figsize=(DOUBLE_COL_W, 5.25), facecolor="white")
    # Use clean uniform left=0.195 so Panel c's horizontal labels have generous room with zero clipping,
    # while all 4 panels keep strict 2x2 Nature alignment!
    gs = GridSpec(
        2,
        2,
        figure=fig,
        left=0.185,
        right=0.965,
        top=0.935,
        bottom=0.09,
        wspace=0.38,
        hspace=0.44,
    )

    # ── Panel a: Progressive Architecture Ladder on sim_corner (8v/12v) ───────
    ax_a = fig.add_subplot(gs[0, 0])
    labels_a = ["G0\nRGB", "G1\nUnif", "G2\nConf", "G3\nv1", "G4\nGate", "G5g\nGrad", "G5\n0.02", "G5*\n0.01"]
    psnr_a = [22.359, 22.204, 21.965, 22.454, 22.123, 22.616, 23.613, 23.658]
    mae_a = [132.77, 109.11, 143.46, 98.19, 128.56, 69.35, 61.55, 61.99]
    x = np.arange(len(labels_a))
    bar_cols = [C["g0"], C["g1"], C["g2"], C["g3"], C["g4"], C["g5_grad"], C["g5"], C["g5_v15"]]

    ax_a.bar(x, [p - 21.2 for p in psnr_a], bottom=21.2, width=0.58, color=bar_cols, edgecolor=C["ink"], linewidth=0.5, zorder=2)
    ax_a.set_ylim(21.2, 24.55)
    ax_a.set_xticks(x)
    ax_a.set_xticklabels(labels_a, fontsize=5.5)
    ax_a.set_ylabel("Held-out PSNR (dB) ↑", color=C["ink"], fontsize=6.5)

    ax_a2 = ax_a.twinx()
    ax_a2.spines["top"].set_visible(False)
    ax_a2.spines["right"].set_visible(True)
    ax_a2.spines["right"].set_color(C["neg"])
    ax_a2.spines["right"].set_linewidth(0.75)
    ax_a2.plot(
        x,
        mae_a,
        color=C["neg"],
        lw=1.35,
        marker="D",
        ms=3.4,
        markerfacecolor="white",
        markeredgewidth=1.0,
        zorder=5,
    )
    ax_a2.set_ylim(38, 175)
    ax_a2.set_ylabel("Depth MAE (mm) ↓", color=C["neg"], fontsize=6.5)
    ax_a2.tick_params(axis="y", colors=C["neg"], labelsize=6.0)

    # Clean non-overlapping hero callouts in open white space
    ax_a.text(7.0, 23.78, "23.66 dB", ha="center", va="bottom", fontsize=5.7, fontweight="bold", color=C["g5_v15"])
    ax_a2.annotate(
        "61.6 mm (−43.2%)",
        xy=(6.0, 64.5),
        xytext=(5.2, 138.0),
        ha="center",
        va="bottom",
        fontsize=5.5,
        fontweight="bold",
        color=C["neg"],
        arrowprops={"arrowstyle": "->", "color": C["neg"], "lw": 0.8, "shrinkA": 2, "shrinkB": 3},
    )
    ax_a.set_title("Sim Corner (8v): architecture ladder", fontsize=7.0, fontweight="bold", loc="left", pad=6)
    add_panel_label(ax_a, "a", x_offset_pt=-28, y_offset_pt=6)

    # ── Panel b: Cross-Scene Normalized Depth MAE (G0 = 1.00×) ────────────────
    ax_b = fig.add_subplot(gs[0, 1])
    scenes_b = ["Sim Corner\n(GT depth)", "Sim R7\n(GT depth)", "Coffee Room\n(iPhone proxy)"]
    series_b = {
        "G0 RGB-only": [1.0, 1.0, 1.0],
        "G1 Uniform DA3": [109.11 / 132.77, 10.49 / 16.04, 171.16 / 223.57],
        "G5 SE-DGS": [61.55 / 132.77, 8.06 / 16.04, 194.78 / 223.57],
        "G5 v1.5 (auto/0.01)": [61.99 / 132.77, 8.26 / 16.04, 173.43 / 223.57],
    }
    cols_b = [C["g0"], C["g1"], C["g5"], C["g5_v15"]]
    xb = np.arange(len(scenes_b))
    bw = 0.19
    for idx, ((lbl, vals), col) in enumerate(zip(series_b.items(), cols_b)):
        off = (idx - 1.5) * bw
        ax_b.bar(xb + off, vals, width=bw * 0.90, color=col, edgecolor=C["ink"], lw=0.45, label=lbl, zorder=2)

    # Place physical mm annotations cleanly ABOVE the bars with zero bar edge intersection
    ann_b = [
        (0 + 1.5 * bw, 61.99 / 132.77 + 0.04, "62.0\nmm"),
        (1 + 1.5 * bw, 8.26 / 16.04 + 0.04, "8.3\nmm"),
        (2 + 1.5 * bw + 0.03, 1.03, "173.4*\nmm"),
    ]
    for xa, ya, txt in ann_b:
        ax_b.text(xa, ya, txt, ha="center", va="bottom", fontsize=5.4, fontweight="bold", color=C["g5_v15"])

    ax_b.axhline(1.0, color=C["muted"], ls="--", lw=0.65, zorder=1)
    ax_b.set_xticks(xb)
    ax_b.set_xticklabels(scenes_b, fontsize=6.0)
    ax_b.set_ylim(0, 1.38)
    ax_b.set_yticks([0.0, 0.25, 0.50, 0.75, 1.00])
    ax_b.set_ylabel("Depth MAE relative to G0 ↓", fontsize=6.5)
    ax_b.legend(loc="upper center", ncol=2, fontsize=5.3, bbox_to_anchor=(0.5, 1.03), columnspacing=0.8, handlelength=1.0)
    ax_b.set_title("Normalized 3D depth error across scenes", fontsize=7.0, fontweight="bold", loc="left", pad=6)
    add_panel_label(ax_b, "b", x_offset_pt=-28, y_offset_pt=6)

    # ── Panel c: Controlled Single-Factor Mechanism & Falsification Lollipop ──
    ax_c = fig.add_subplot(gs[1, 0])
    items_c = [
        ("R7: surf 0.02→0.01", +0.427, C["pos"]),
        ("Corner: surf 0.02→0.01", +0.045, C["pos"]),
        ("Corner: no B2 (η=0)", -0.214, C["neg"]),
        ("Corner: ½ Ordinal", -0.265, C["neg"]),
        ("Self-Cap: no B2 (η=0)", -0.637, C["neg"]),
        ("Corner: ½ Metric", -0.829, C["neg"]),
        ("Corner: Opt B (α≥0.9)†", -1.078, C["neg"]),
        ("Self-Cap: +590k conflicts", -1.983, C["neg"]),
    ]
    yc = np.arange(len(items_c))[::-1]
    ax_c.axvline(0.0, color=C["ink"], lw=0.75, zorder=2)
    for y_pos, (lbl, val, col) in zip(yc, items_c):
        ax_c.hlines(y_pos, 0.0, val, color=col, lw=2.0, zorder=3)
        ax_c.scatter([val], [y_pos], color=col, s=22, zorder=4, edgecolors="white", linewidths=0.5)
        pad = 0.12 if val >= 0 else -0.12
        ha = "left" if val >= 0 else "right"
        ax_c.text(val + pad, y_pos, f"{val:+.2f}", va="center", ha=ha, fontsize=5.6, fontweight="bold", color=col)
    ax_c.set_yticks(yc)
    ax_c.set_yticklabels([x[0] for x in items_c], fontsize=5.7)
    ax_c.set_xlim(-2.65, 1.05)
    ax_c.set_xticks([-2.5, -1.5, -0.5, 0.0, 0.5])
    ax_c.set_xlabel("ΔPSNR vs reference G5 (dB)", fontsize=6.5)
    ax_c.set_title("Single-factor ablations & falsification", fontsize=7.0, fontweight="bold", loc="left", pad=6)
    add_panel_label(ax_c, "c", x_offset_pt=-28, y_offset_pt=6)

    # ── Panel d: Tier-2 Opt A (Low-Overlap Rescue) vs Opt B (Falsified) ───────
    ax_d = fig.add_subplot(gs[1, 1])
    cats_d = ["Coffee Room\n(Corr: 16.7→34.2%)", "Sim Corner\n(Corr: 48.0→60.5%)"]
    base_d = [194.78, 61.55]
    opta_d = [173.43, 71.99]
    optab_d = [167.23, 136.15]
    xd = np.arange(len(cats_d))
    wd = 0.23
    ax_d.bar(xd - wd, base_d, width=wd * 0.88, color=C["g1"], edgecolor=C["ink"], lw=0.5, label="G5 base (Pro 6000)", zorder=2)
    ax_d.bar(xd, opta_d, width=wd * 0.88, color=C["g5"], edgecolor=C["ink"], lw=0.5, label="v1.5 Opt A (T4)", zorder=2)
    ax_d.bar(xd + wd, optab_d, width=wd * 0.88, color=C["neg"], edgecolor=C["ink"], lw=0.5, label="v1.5 Opt A+B (α≥0.9)", zorder=2)

    ax_d.text(0.0, 179.0, "−11.0%", ha="center", va="bottom", fontsize=5.6, fontweight="bold", color=C["g5_v15"])
    ax_d.text(1.0 + wd, 142.0, "+89.1%\n(Falsified)", ha="center", va="bottom", fontsize=5.5, fontweight="bold", color=C["neg"])

    ax_d.set_xticks(xd)
    ax_d.set_xticklabels(cats_d, fontsize=6.0)
    ax_d.set_ylim(0, 245)
    ax_d.set_yticks([0, 50, 100, 150, 200])
    ax_d.set_ylabel("Depth MAE (mm) ↓", fontsize=6.5)
    ax_d.legend(loc="upper right", fontsize=5.4, handlelength=1.0, borderaxespad=0.1)
    ax_d.set_title("Tier-2 v1.5: auto-Opt A vs Opt B", fontsize=7.0, fontweight="bold", loc="left", pad=6)
    add_panel_label(ax_d, "d", x_offset_pt=-28, y_offset_pt=6)

    save_pub(
        fig,
        "fig3_pro6000_ablation",
        alignment_kw={
            "axes": [ax_a, ax_b, ax_c, ax_d],
            "panel_ids": ["a", "b", "c", "d"],
            "row_groups": [["a", "b"], ["c", "d"]],
            "column_groups": [["a", "c"], ["b", "d"]],
            "exclude_axes": [ax_a2],
            "require_panel_labels": False,
        },
    )


# ══════════════════════════════════════════════════════════════════════════════
# FIGURE 4: Multi-Seed Paired Inference, Elevation Stratification & Dynamics
# ══════════════════════════════════════════════════════════════════════════════
def build_fig4_multiseed_and_dynamics() -> None:
    stats = {(r["scene"], r["group"], r["metric"]): r for r in read_csv(REPORT / "seed_statistics.csv")}
    runs = {(r["scene"], r["seed"], r["mode"]): r for r in read_csv(REPORT / "per_seed.csv")}
    details = json.loads((CACHE / "multiseed_details.json").read_text(encoding="utf-8"))

    fig = plt.figure(figsize=(DOUBLE_COL_W, 5.55), facecolor="white")
    gs_top = GridSpec(
        2,
        4,
        figure=fig,
        left=0.065,
        right=0.980,
        top=0.925,
        bottom=0.515,
        wspace=0.32,
        hspace=0.78,
    )
    gs_bot = GridSpec(
        1,
        2,
        figure=fig,
        left=0.085,
        right=0.970,
        top=0.395,
        bottom=0.095,
        wspace=0.30,
    )

    metrics = [
        ("depth_mae_m", "Depth MAE (mm)", 1000.0, 2, -1),
        ("depth_edge_mae_m", "Edge MAE (mm)", 1000.0, 2, -1),
        ("ssim", "SSIM", 1.0, 3, 1),
        ("psnr_db", "PSNR (dB)", 1.0, 2, 1),
    ]
    scenes = [
        ("sim_r7", "a", "Sim R7 (synthetic GT depth, n = 3 seeds)"),
        ("coffee_room", "b", "Coffee Room (iPhone depth proxy, n = 3 seeds)"),
    ]

    paired_table_rows = []
    for r, (scene, plabel, row_header) in enumerate(scenes):
        row_ax_list = []
        for c, (key, title, mult, dec, pref) in enumerate(metrics):
            ax = fig.add_subplot(gs_top[r, c])
            delta = stats[scene, "G5 − G1", key]
            mean = float(delta["mean"]) * mult
            lo = float(delta["ci95_low"]) * mult
            hi = float(delta["ci95_high"]) * mult
            pts = [
                mult
                * (
                    float(runs[scene, s, "G5_se_dgs"][key])
                    - float(runs[scene, s, "G1_uniform"][key])
                )
                for s in ("42", "123", "2026")
            ]
            col = C["neutral"]
            if lo > 0 or hi < 0:
                col = C["pos"] if mean * pref > 0 else C["neg"]

            lim = 1.24 * max(abs(lo), abs(hi), *(abs(p) for p in pts))
            ax.axvline(0.0, ymax=0.70, color="#9AA5AE", ls=(0, (2, 2)), lw=0.8, zorder=1)
            ax.errorbar(
                mean,
                0.55,
                xerr=[[mean - lo], [hi - mean]],
                fmt="o",
                ms=3.8,
                color=col,
                capsize=2.5,
                lw=1.35,
                zorder=4,
            )
            ax.scatter(
                pts,
                [0.28, 0.20, 0.12],
                s=13,
                facecolors="white",
                edgecolors=col,
                linewidths=0.85,
                zorder=3,
            )
            ax.text(
                0.5,
                0.79,
                f"{mean:+.{dec}f} [{lo:+.{dec}f}, {hi:+.{dec}f}]",
                transform=ax.transAxes,
                ha="center",
                va="bottom",
                fontsize=5.5,
                fontweight="bold",
                color=col,
            )
            ax.set_title(title, fontsize=6.5, color=C["ink"], loc="left", pad=2)
            ax.set_xlim(-lim, lim)
            ax.set_ylim(0.0, 1.05)
            ax.set_yticks([])
            ax.spines["left"].set_visible(False)
            ax.spines["bottom"].set_color("#C6CFD6")
            ax.xaxis.set_major_locator(mpl.ticker.MaxNLocator(3, symmetric=True))
            ax.tick_params(axis="x", labelsize=5.7, colors=C["muted"])
            row_ax_list.append(ax)

            g1m = float(stats[scene, "G1_uniform", key]["mean"]) * mult
            g5m = float(stats[scene, "G5_se_dgs", key]["mean"]) * mult
            sname = "Sim R7" if scene == "sim_r7" else "Coffee Room"
            paired_table_rows.append(
                f"{sname} & {title} & {g1m:.{dec}f} & {g5m:.{dec}f} & "
                f"${mean:+.{dec}f}$ & $[{lo:+.{dec}f},\\,{hi:+.{dec}f}]$ " + r"\\"
            )
        pos0 = row_ax_list[0].get_position()
        fig.text(pos0.x0 - 0.025, pos0.y1 + 0.036, plabel, fontsize=8.5, fontweight="bold", color=C["ink"], va="bottom")
        fig.text(pos0.x0, pos0.y1 + 0.036, row_header, fontsize=7.1, fontweight="bold", color=C["ink"], va="bottom")

    (DRAFT / "paired-table.tex").write_text("\n".join(paired_table_rows) + "\n", encoding="utf-8")

    # ── Panel c: Elevation Stratification on Sim R7 (Low vs Raised OOD, 3 seeds) ─
    ax_c = fig.add_subplot(gs_bot[0, 0])
    strata = [
        ("In-plane Low", lambda s: "low" in s),
        ("Elevated OOD", lambda s: "raised" in s),
    ]
    strat_metrics = [
        ("psnr_db", "ΔPSNR\n(dB)", 1.0),
        ("depth_mae_m", "−ΔDepth MAE\n(mm, gain)", -1000.0),
        ("depth_edge_mae_m", "−ΔEdge MAE\n(mm, gain)", -1000.0),
    ]
    vals_low, sds_low, vals_high, sds_high = [], [], [], []
    for mkey, _, scale in strat_metrics:
        for idx_st, (_, filt) in enumerate(strata):
            diffs = []
            for seed in ("42", "123", "2026"):
                v1 = np.mean([x[mkey] for x in details["metrics"]["sim_r7"]["G1_uniform"][seed]["per_view"] if filt(x["name"])])
                v5 = np.mean([x[mkey] for x in details["metrics"]["sim_r7"]["G5_se_dgs"][seed]["per_view"] if filt(x["name"])])
                diffs.append((v5 - v1) * scale)
            if idx_st == 0:
                vals_low.append(float(np.mean(diffs)))
                sds_low.append(float(np.std(diffs, ddof=1)))
            else:
                vals_high.append(float(np.mean(diffs)))
                sds_high.append(float(np.std(diffs, ddof=1)))

    strat_rows_tex = []
    for label_st, filt in [("In-plane Low (6 views)", lambda s: "low" in s), ("Elevated Raised OOD (6 views)", lambda s: "raised" in s)]:
        cols_str = []
        for mkey, scale, dec in [("psnr_db", 1.0, 2), ("ssim", 1.0, 3), ("depth_mae_m", 1000.0, 2), ("depth_edge_mae_m", 1000.0, 2)]:
            g1s = [np.mean([x[mkey] for x in details["metrics"]["sim_r7"]["G1_uniform"][s]["per_view"] if filt(x["name"])]) * scale for s in ("42", "123", "2026")]
            g5s = [np.mean([x[mkey] for x in details["metrics"]["sim_r7"]["G5_se_dgs"][s]["per_view"] if filt(x["name"])]) * scale for s in ("42", "123", "2026")]
            d = np.array(g5s) - np.array(g1s)
            cols_str.append(f"{np.mean(g1s):.{dec}f} / {np.mean(g5s):.{dec}f} (${np.mean(d):+.{dec}f}$)")
        strat_rows_tex.append(f"{label_st} & " + " & ".join(cols_str) + r" \\")
    (DRAFT / "stratified-table.tex").write_text("\n".join(strat_rows_tex) + "\n", encoding="utf-8")

    xc = np.arange(len(strat_metrics))
    wc = 0.34
    ax_c.axhline(0.0, color=C["ink"], lw=0.75, zorder=2)
    ax_c.bar(
        xc - wc / 2,
        vals_low,
        width=wc,
        yerr=sds_low,
        color=C["g5"],
        edgecolor=C["ink"],
        lw=0.5,
        capsize=2.4,
        error_kw={"lw": 0.9, "ecolor": C["ink"]},
        label="In-plane low (observed band)",
        zorder=3,
    )
    ax_c.bar(
        xc + wc / 2,
        vals_high,
        width=wc,
        yerr=sds_high,
        color=C["neg"],
        edgecolor=C["ink"],
        lw=0.5,
        capsize=2.4,
        error_kw={"lw": 0.9, "ecolor": C["ink"]},
        label="Elevated OOD (unobserved top)",
        zorder=3,
    )
    ax_c.set_xticks(xc)
    ax_c.set_xticklabels([m[1] for m in strat_metrics], fontsize=6.1)
    ax_c.set_ylim(-8.2, 3.6)
    ax_c.set_yticks([-8, -6, -4, -2, 0, 2])
    ax_c.set_ylabel("Paired gain of SE-DGS over G1\n(positive = SE-DGS better)", fontsize=6.3)
    # Place legend cleanly in lower-left empty quadrant (no gridlines, no bars!)
    ax_c.legend(loc="lower left", fontsize=5.5, handlelength=1.1, borderaxespad=0.3)
    ax_c.set_title("Sim R7 stratification by camera elevation (mean ± SD)", fontsize=6.9, fontweight="bold", loc="left", pad=5)
    add_panel_label(ax_c, "c", x_offset_pt=-24, y_offset_pt=5)

    # ── Panel d: Real B2 Online Co-Evolution Dynamics (3-seed train_log.csv) ──
    ax_d = fig.add_subplot(gs_bot[0, 1])

    def load_curve(scene_key: str, mode_key: str, col_name: str):
        arrs = []
        steps_ref = None
        for seed in ("42", "123", "2026"):
            rows = details["train_logs"][scene_key][mode_key][seed]
            st = np.array([int(r["step"]) for r in rows])
            vv = np.array([float(r[col_name]) for r in rows])
            mask = st >= 100
            steps_ref = st[mask]
            arrs.append(vv[mask])
        mat = np.vstack(arrs)
        return steps_ref, mat.mean(axis=0), mat.std(axis=0, ddof=1)

    st_r7, cov_r7, cov_r7_sd = load_curve("sim_r7", "G5_se_dgs", "eff_metric_cov")
    st_cr, cov_cr, cov_cr_sd = load_curve("coffee_room", "G5_se_dgs", "eff_metric_cov")
    _, eta_r7, _ = load_curve("sim_r7", "G5_se_dgs", "eta")

    ax_d.axvspan(2450, 4900, color="#FEF3DF", alpha=0.85, zorder=0)
    ax_d.text(3675, 0.90, "B2 ramp\n(35%–70%)", ha="center", va="bottom", fontsize=5.4, color="#9C5D0C", fontweight="bold")

    ax_d.plot(st_r7, cov_r7, color=C["g5"], lw=1.35, label="Sim R7 cov.")
    ax_d.fill_between(st_r7, cov_r7 - cov_r7_sd, cov_r7 + cov_r7_sd, color=C["g5"], alpha=0.18)

    ax_d.plot(st_cr, cov_cr, color=C["arm"], lw=1.35, label="Coffee cov.")
    ax_d.fill_between(st_cr, cov_cr - cov_cr_sd, cov_cr + cov_cr_sd, color=C["arm"], alpha=0.18)

    ax_d.plot(st_r7, eta_r7, color=C["unconf"], lw=1.2, ls="--", label="B2 η(t)")

    ax_d.set_xlim(100, 7000)
    ax_d.set_ylim(0.0, 1.24)
    ax_d.set_xticks([100, 2000, 4000, 6000, 7000])
    ax_d.set_xticklabels(["0.1k", "2k", "4k", "6k", "7k"])
    ax_d.set_yticks([0.0, 0.25, 0.50, 0.75, 1.00])
    ax_d.set_xlabel("Optimization step", fontsize=6.4)
    ax_d.set_ylabel("Effective coverage / η(t)", fontsize=6.4)
    ax_d.legend(loc="upper left", bbox_to_anchor=(0.0, 1.02), fontsize=5.2, handlelength=1.0, borderaxespad=0.1)
    ax_d.set_title("B2 online co-evolution dynamics (mean ± SD, n=3)", fontsize=6.9, fontweight="bold", loc="left", pad=5)
    add_panel_label(ax_d, "d", x_offset_pt=-24, y_offset_pt=5)

    save_pub(
        fig,
        "fig4_multiseed_and_dynamics",
        alignment_kw={
            "axes": [ax_c, ax_d],
            "panel_ids": ["c", "d"],
            "row_groups": [["c", "d"]],
            "column_groups": [],
            "require_panel_labels": False,
        },
    )


# ══════════════════════════════════════════════════════════════════════════════
# FIGURE 5: Qualitative Held-Out Renders, Zoom Crops & Calibrated RGB Error Maps
# ══════════════════════════════════════════════════════════════════════════════
def build_fig5_qualitative_renders() -> None:
    details = json.loads((CACHE / "multiseed_details.json").read_text(encoding="utf-8"))
    specs = [
        ("a", "sim_r7", "eval_01_low", "Sim R7 · low 01", (0.20, 0.80, 0.20, 0.78)),
        ("b", "sim_r7", "eval_01_raised", "Sim R7 · raised 01", (0.24, 0.76, 0.02, 0.48)),
        ("c", "coffee_room", "frame_00051", "Coffee · fr. 00051", (0.12, 0.88, 0.25, 0.72)),
    ]

    imgs = {}
    with tarfile.open(ARCHIVE, "r:gz") as tf:
        for _, scene, frame, _, _ in specs:
            for grp in ("G1_uniform", "G5_se_dgs"):
                for kind in ("pred", "eval"):
                    member = f"outputs_se_dgs_multiseed/{scene}/seed_42/{grp}/eval_renders/{kind}_{frame}.png"
                    with Image.open(BytesIO(tf.extractfile(member).read())) as im:
                        imgs[scene, frame, grp, kind] = np.asarray(im.convert("RGB"))

    fig = plt.figure(figsize=(DOUBLE_COL_W, 5.05), facecolor="white")
    gs = GridSpec(
        3,
        5,
        figure=fig,
        left=0.045,
        right=0.900,
        top=0.920,
        bottom=0.040,
        wspace=0.055,
        hspace=0.22,
    )
    headers = [
        "Reference RGB\n(ROI box)",
        "G1 · Uniform\n(ROI crop)",
        "G5 · SE-DGS\n(ROI crop)",
        "G1 · |Err| × 4\n(RGB L1)",
        "G5 · |Err| × 4\n(RGB L1)",
    ]

    last_err_im = None
    grid_axes = []
    for r, (plabel, scene, frame, label_str, (x0f, x1f, y0f, y1f)) in enumerate(specs):
        g1 = imgs[scene, frame, "G1_uniform", "pred"]
        g5 = imgs[scene, frame, "G5_se_dgs", "pred"]
        h, w = g1.shape[:2]
        ref = imgs[scene, frame, "G5_se_dgs", "eval"][:, :w]
        assert np.array_equal(ref, imgs[scene, frame, "G1_uniform", "eval"][:, :w])

        if h > w:
            ch = int(w * 0.82)
            cy0 = (h - ch) // 2
            ref_d, g1_d, g5_d = ref[cy0 : cy0 + ch], g1[cy0 : cy0 + ch], g5[cy0 : cy0 + ch]
        else:
            ref_d, g1_d, g5_d = ref, g1, g5

        hd, wd = ref_d.shape[:2]
        x0, x1, y0, y1 = int(x0f * wd), int(x1f * wd), int(y0f * hd), int(y1f * hd)

        pv1 = {x["name"]: x for x in details["metrics"][scene]["G1_uniform"]["42"]["per_view"]}
        pv5 = {x["name"]: x for x in details["metrics"][scene]["G5_se_dgs"]["42"]["per_view"]}
        k = frame if frame in pv1 else f"{frame}.png"
        m1, m5 = pv1[k], pv5[k]

        err1 = np.mean(np.abs(g1_d[y0:y1, x0:x1].astype(float) - ref_d[y0:y1, x0:x1].astype(float)), axis=-1) / 255.0
        err5 = np.mean(np.abs(g5_d[y0:y1, x0:x1].astype(float) - ref_d[y0:y1, x0:x1].astype(float)), axis=-1) / 255.0

        row_ax = []
        ax0 = fig.add_subplot(gs[r, 0])
        ax0.imshow(ref_d, aspect="auto")
        ax0.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, fill=False, ec="#FFD24C", lw=1.2))
        ax0.set_xticks([])
        ax0.set_yticks([])
        ax0.set_ylabel(label_str, fontsize=6.0, color=C["ink"], labelpad=3)
        add_panel_label(ax0, plabel, x_offset_pt=-16, y_offset_pt=2)
        row_ax.append(ax0)

        ax1 = fig.add_subplot(gs[r, 1])
        ax1.imshow(g1_d[y0:y1, x0:x1], aspect="auto")
        ax1.set_xticks([])
        ax1.set_yticks([])
        ax1.set_xlabel(f"{m1['psnr_db']:.2f} dB · {m1['depth_mae_m']*1000:.1f} mm", fontsize=5.6, color=C["muted"], labelpad=2)
        row_ax.append(ax1)

        ax2 = fig.add_subplot(gs[r, 2])
        ax2.imshow(g5_d[y0:y1, x0:x1], aspect="auto")
        ax2.set_xticks([])
        ax2.set_yticks([])
        c_g5 = C["g5_v15"] if m5["psnr_db"] >= m1["psnr_db"] else C["neg"]
        ax2.set_xlabel(f"{m5['psnr_db']:.2f} dB · {m5['depth_mae_m']*1000:.1f} mm", fontsize=5.6, fontweight="bold", color=c_g5, labelpad=2)
        row_ax.append(ax2)

        for col_i, emap in ((3, err1), (4, err5)):
            ax_e = fig.add_subplot(gs[r, col_i])
            last_err_im = ax_e.imshow(emap, cmap="magma", vmin=0.0, vmax=0.25, aspect="auto")
            ax_e.set_xticks([])
            ax_e.set_yticks([])
            ax_e.set_xlabel(f"ROI L1: {emap.mean()*100:.1f}%", fontsize=5.6, color=C["muted"], labelpad=2)
            row_ax.append(ax_e)

        for col_i, ax in enumerate(row_ax):
            for sp in ax.spines.values():
                sp.set_edgecolor("#C9D1D9")
                sp.set_linewidth(0.55)
            if r == 0:
                ax.set_title(headers[col_i], fontsize=6.5, fontweight="bold", color=C["ink"], pad=4)
        grid_axes.append(row_ax)

    # Generous right margin so colorbar label stays well inside the page boundary!
    cax = fig.add_axes([0.916, 0.16, 0.013, 0.66])
    cbar = fig.colorbar(last_err_im, cax=cax)
    cbar.set_label("Per-pixel RGB L1 error", fontsize=6.1, color=C["ink"], labelpad=3)
    cbar.set_ticks([0.0, 0.08, 0.16, 0.25])
    cbar.ax.tick_params(labelsize=5.7)

    save_pub(
        fig,
        "fig5_qualitative_renders",
        alignment_kw={
            "axes": [ax for row in grid_axes for ax in row],
            "panel_ids": [f"r{r}c{c}" for r in range(3) for c in range(5)],
            "row_groups": [[f"r{r}c{c}" for c in range(5)] for r in range(3)],
            "column_groups": [[f"r{r}c{c}" for r in range(3)] for c in range(5)],
            "exclude_axes": [cax],
            "require_panel_labels": False,
        },
    )


# ══════════════════════════════════════════════════════════════════════════════
# FIGURE 6: Dual-Carrier Embodied-NBV Active View Planning (2×2 Nature Figure)
# ══════════════════════════════════════════════════════════════════════════════
def build_fig6_embodied_nbv() -> None:
    nbv = json.loads((CACHE / "nbv_trajectories.json").read_text(encoding="utf-8"))
    r2 = json.loads((ROOT / "src/web/public/lab-data/round2-highlights.json").read_text(encoding="utf-8"))

    fig = plt.figure(figsize=(DOUBLE_COL_W, 5.05), facecolor="white")
    gs = GridSpec(
        2,
        2,
        figure=fig,
        left=0.080,
        right=0.975,
        top=0.930,
        bottom=0.095,
        wspace=0.30,
        hspace=0.42,
    )

    # ── Panel a: Top-Down Camera Trajectory Map (Arm NBV-16) ──────────────────
    ax_a = fig.add_subplot(gs[0, 0])
    theta_ring = np.linspace(0, 2 * np.pi, 200)
    ax_a.plot(0.79 * np.sin(theta_ring), 0.79 * np.cos(theta_ring), color="#CBD5E1", ls="--", lw=0.7, zorder=1)
    ax_a.plot(0.62 * np.sin(theta_ring), 0.62 * np.cos(theta_ring), color="#CBD5E1", ls=":", lw=0.7, zorder=1)
    ax_a.add_patch(Rectangle((-0.24, -0.19), 0.48, 0.38, facecolor="#EEF3F7", edgecolor=C["ink"], lw=0.75, zorder=5))
    ax_a.text(0.0, 0.0, "Target\nExhibit", ha="center", va="center", fontsize=5.6, fontweight="bold", color=C["ink"], zorder=6)

    posture_style = {
        "low": (C["rover_low"], "o"),
        "mid": (C["arm_soft"], "s"),
        "raised": (C["rover_mid"], "s"),
        "overhead": (C["arm"], "^"),
    }
    arm_steps = nbv["arm_nbv16"]["steps"]
    # Plot collision-free orbital path segments (interpolating azimuth & radius around Target Exhibit!)
    for idx_seg in range(len(arm_steps) - 1):
        p0 = arm_steps[idx_seg]["chosen_pose"]
        p1 = arm_steps[idx_seg + 1]["chosen_pose"]
        a0 = p0["azimuth_deg"]
        d_az = ((p1["azimuth_deg"] - a0 + 180.0) % 360.0) - 180.0
        ts = np.linspace(0.0, 1.0, 24)
        az_arc = np.radians(a0 + ts * d_az)
        r_arc = p0["radius_m"] + ts * (p1["radius_m"] - p0["radius_m"])
        ax_a.plot(r_arc * np.sin(az_arc), r_arc * np.cos(az_arc), color=C["arm"], lw=1.0, alpha=0.58, zorder=2)

    custom_offsets = {
        1: (0.0, 0.17),
        4: (0.22, -0.15),
        8: (0.18, -0.14),
        16: (-0.18, 0.15),
    }
    for idx, s in enumerate(arm_steps, start=1):
        p = s["chosen_pose"]
        col, mk = posture_style[p["posture"]]
        x_p = p["radius_m"] * math.sin(math.radians(p["azimuth_deg"]))
        z_p = p["radius_m"] * math.cos(math.radians(p["azimuth_deg"]))
        ax_a.scatter([x_p], [z_p], color=col, marker=mk, s=26, edgecolors=C["ink"], lw=0.5, zorder=5)
        if idx in custom_offsets:
            dx, dz = custom_offsets[idx]
            ax_a.text(x_p + dx, z_p + dz, f"v{idx}", fontsize=5.5, fontweight="bold", color=C["ink"], ha="center", va="center", zorder=6)

    leg_a = [
        Line2D([0], [0], marker="o", color="w", markerfacecolor=C["rover_low"], markeredgecolor=C["ink"], ms=4.2, label="Low (0.18 m)"),
        Line2D([0], [0], marker="s", color="w", markerfacecolor=C["arm_soft"], markeredgecolor=C["ink"], ms=4.2, label="Mid (0.36 m)"),
        Line2D([0], [0], marker="^", color="w", markerfacecolor=C["arm"], markeredgecolor=C["ink"], ms=4.5, label="Overhead (0.56 m)"),
    ]
    ax_a.legend(handles=leg_a, loc="upper right", bbox_to_anchor=(1.02, 1.02), fontsize=5.2, handletextpad=0.25, borderaxespad=0.1)
    ax_a.set_xlim(-1.12, 1.12)
    ax_a.set_ylim(-1.08, 1.12)
    ax_a.set_xticks([-0.8, 0.0, 0.8])
    ax_a.set_yticks([-0.8, 0.0, 0.8])
    ax_a.set_xlabel("Workspace X (m)", fontsize=6.4)
    ax_a.set_ylabel("Workspace Z (m)", fontsize=6.4)
    ax_a.set_title("6-DoF Arm Embodied-NBV trajectory (16 views)", fontsize=6.9, fontweight="bold", loc="left", pad=5)
    add_panel_label(ax_a, "a", x_offset_pt=-22, y_offset_pt=5)

    # ── Panel b: Cumulative Surface Recall vs View Budget (Steps 1–16) ────────
    ax_b = fig.add_subplot(gs[0, 1])
    policies_b = [
        ("arm_nbv16", "Arm NBV-16 (Ours)", C["arm"], "-", 1.7),
        ("arm_fixed16", "Arm Fixed-16", C["arm_soft"], "--", 1.2),
        ("rover_nbv16", "Rover NBV-16 (Ours)", C["rover"], "-", 1.7),
        ("rover_mixed16", "Rover Dual-Height-16", C["rover_mid"], "--", 1.2),
        ("rover_low16", "Rover Low-Only-16", C["rover_low"], ":", 1.3),
    ]
    for key, lbl, col, ls, lw in policies_b:
        st = [s["step"] for s in nbv[key]["steps"]]
        rec = [s["surface_recall"] * 100.0 for s in nbv[key]["steps"]]
        ax_b.plot(st, rec, color=col, ls=ls, lw=lw, label=lbl, marker="o", ms=2.2 if lw > 1.5 else 0)

    ax_b.set_xlim(1, 16.5)
    ax_b.set_ylim(18, 102)
    ax_b.set_xticks([1, 4, 8, 12, 16])
    ax_b.set_yticks([20, 40, 60, 80, 100])
    ax_b.set_xlabel("Captured view count", fontsize=6.4)
    ax_b.set_ylabel("Cumulative surface recall (%)", fontsize=6.4)
    ax_b.legend(loc="lower right", fontsize=5.3, handlelength=1.4, borderaxespad=0.2)
    ax_b.set_title("Surface coverage growth under 16-view budget", fontsize=6.9, fontweight="bold", loc="left", pad=5)
    add_panel_label(ax_b, "b", x_offset_pt=-22, y_offset_pt=5)

    # ── Panel c: SfM Overlap Regulation During Planning ───────────────────────
    ax_c = fig.add_subplot(gs[1, 0])
    st_arm = [s["step"] for s in nbv["arm_nbv16"]["steps"][2:]]
    ov_arm = [s["sfm_overlap_ratio"] * 100.0 for s in nbv["arm_nbv16"]["steps"][2:]]
    st_rov = [s["step"] for s in nbv["rover_nbv16"]["steps"][2:]]
    ov_rov = [s["sfm_overlap_ratio"] * 100.0 for s in nbv["rover_nbv16"]["steps"][2:]]

    ax_c.axhspan(25, 70, color="#E1F3EE", alpha=0.80, zorder=0, label="SfM safety band (25%–70%)")
    ax_c.axhline(25, color=C["g5"], ls="--", lw=0.7)
    ax_c.axhline(70, color=C["g5"], ls="--", lw=0.7)
    ax_c.plot(st_arm, ov_arm, color=C["arm"], lw=1.35, marker="o", ms=2.8, label="Arm NBV overlap")
    ax_c.plot(st_rov, ov_rov, color=C["rover"], lw=1.35, marker="s", ms=2.8, label="Rover NBV overlap")

    ax_c.set_xlim(2.5, 16.5)
    ax_c.set_ylim(-2, 105)
    ax_c.set_xticks([3, 6, 9, 12, 16])
    ax_c.set_yticks([0, 25, 50, 70, 100])
    ax_c.set_xlabel("Planning step", fontsize=6.4)
    ax_c.set_ylabel("Inter-view SfM overlap (%)", fontsize=6.4)
    # Place legend cleanly inside bottom-right empty band (y = 0..22, strictly below 25% dashed line!)
    ax_c.legend(loc="lower right", bbox_to_anchor=(0.99, 0.01), fontsize=5.2, handlelength=1.2, borderaxespad=0.1, ncol=1)
    ax_c.set_title("Co-visibility overlap regulation during planning", fontsize=6.9, fontweight="bold", loc="left", pad=5)
    add_panel_label(ax_c, "c", x_offset_pt=-22, y_offset_pt=5)

    # ── Panel d: Recall–Motion Cost Pareto Frontier (Sim Corner) ──────────────
    ax_d = fig.add_subplot(gs[1, 1])
    rows_sc = [r for r in r2["nbv16"]["rows"] if r["layout"] == "sim_corner"]
    style_map = {
        "arm_nbv16": (C["arm"], "^", 50, "Arm NBV-16 (Ours)"),
        "arm_fixed16": (C["arm_soft"], "^", 36, "Arm Fixed-16"),
        "rover_nbv16": (C["rover"], "s", 50, "Rover NBV-16 (Ours)"),
        "rover_mixed16": (C["rover_mid"], "s", 36, "Rover Dual-Height-16"),
        "rover_low16": (C["rover_low"], "o", 36, "Rover Low-Only-16"),
    }
    pts_by_pol = {}
    for row in rows_sc:
        pol = row["policy"]
        col, mk, sz, lbl = style_map[pol]
        ax_d.scatter([row["cost"]], [row["recall"] * 100], color=col, marker=mk, s=sz, edgecolors=C["ink"], lw=0.6, label=lbl, zorder=4)
        pts_by_pol[pol] = (row["cost"], row["recall"] * 100)

    for src, dst, col in [("arm_fixed16", "arm_nbv16", C["arm"]), ("rover_low16", "rover_nbv16", C["rover"])]:
        x0, y0 = pts_by_pol[src]
        x1, y1 = pts_by_pol[dst]
        ax_d.annotate(
            "",
            xy=(x1, y1),
            xytext=(x0, y0),
            arrowprops={"arrowstyle": "->", "color": col, "lw": 1.05, "ls": "--", "shrinkA": 5, "shrinkB": 5},
            zorder=3,
        )

    ax_d.text(9.0, 90.0, "96.2% recall\nTop: 93.4%", fontsize=5.5, fontweight="bold", color=C["arm"], ha="center", va="top")
    ax_d.text(11.45, 84.0, "82.2% recall\nTop: 48.9%", fontsize=5.5, fontweight="bold", color=C["rover"], ha="center", va="bottom")
    ax_d.set_xlim(8.2, 12.8)
    ax_d.set_ylim(64, 102)
    ax_d.set_xticks([9, 10, 11, 12])
    ax_d.set_yticks([70, 80, 90, 100])
    ax_d.set_xlabel("Cumulative kinematic motion cost ↓", fontsize=6.4)
    ax_d.set_ylabel("Final surface recall (%) ↑", fontsize=6.4)
    ax_d.legend(loc="lower left", fontsize=5.2, handletextpad=0.25, borderaxespad=0.2)
    ax_d.set_title("Sim Corner recall–cost Pareto frontier (16 views)", fontsize=6.9, fontweight="bold", loc="left", pad=5)
    add_panel_label(ax_d, "d", x_offset_pt=-22, y_offset_pt=5)

    save_pub(
        fig,
        "fig6_embodied_nbv",
        alignment_kw={
            "axes": [ax_a, ax_b, ax_c, ax_d],
            "panel_ids": ["a", "b", "c", "d"],
            "row_groups": [["a", "b"], ["c", "d"]],
            "column_groups": [["a", "c"], ["b", "d"]],
            "require_panel_labels": False,
        },
    )


# ══════════════════════════════════════════════════════════════════════════════
# FIGURE 7: Real-World Handheld Validation & Cross-Hardware Systems Footprint
# ══════════════════════════════════════════════════════════════════════════════
def build_fig7_real_capture_and_platform() -> None:
    r2 = json.loads((ROOT / "src/web/public/lab-data/round2-highlights.json").read_text(encoding="utf-8"))

    fig = plt.figure(figsize=(DOUBLE_COL_W, 4.55), facecolor="white")
    gs_top = GridSpec(
        1,
        3,
        figure=fig,
        left=0.055,
        right=0.975,
        top=0.920,
        bottom=0.550,
        wspace=0.08,
    )
    # Two cleanly separated bottom sub-grids so Panel d's right axis and Panel e's left labels have generous air!
    gs_bot_l = GridSpec(1, 1, figure=fig, left=0.075, right=0.410, top=0.415, bottom=0.115)
    gs_bot_r = GridSpec(1, 1, figure=fig, left=0.630, right=0.965, top=0.415, bottom=0.115)

    cheese_ref = np.asarray(
        Image.open(ROOT / "data/real-custom-cheese/colmap_baseline/images/frame_00010.jpg").convert("RGB")
    )
    cheese_ren = np.asarray(
        Image.open(ROOT / "data/real-custom-cheese/smoke_brush_2k/eval_2000/frame_00010.png").convert("RGB")
    )
    e2e_render = np.asarray(
        Image.open(ROOT / "outputs/se_dgs_local_e2e_verify/eval_renders/eval_00020.png").convert("RGB")
    )
    h, w = cheese_ref.shape[:2]
    crop_ref = cheese_ref[int(0.12 * h) : int(0.66 * h), int(0.10 * w) : int(0.90 * w)]
    crop_ren = cheese_ren[int(0.12 * h) : int(0.66 * h), int(0.10 * w) : int(0.90 * w)]

    top_items = [
        ("a", "Handheld holdout photo (frame 00010)", crop_ref),
        ("b", "3DGS novel-view render (Brush 2k)", crop_ren),
        ("c", "Local RTX 4060 E2E (18.39 dB, 37.7 s)", e2e_render),
    ]
    top_ax = []
    for i, (plabel, title, arr) in enumerate(top_items):
        ax = fig.add_subplot(gs_top[0, i])
        ax.imshow(arr, aspect="auto")
        ax.set_xticks([])
        ax.set_yticks([])
        for sp in ax.spines.values():
            sp.set_edgecolor("#C9D1D9")
            sp.set_linewidth(0.6)
        ax.set_title(title, fontsize=6.6, fontweight="bold", color=C["ink"], pad=4)
        add_panel_label(ax, plabel, x_offset_pt=-8, y_offset_pt=4)
        top_ax.append(ax)

    # Panel d: Cheese-25 DA3 Initialization Ablation (Brush 400 steps)
    ax_d = fig.add_subplot(gs_bot_l[0, 0])
    arms = r2["cheese25"]["arms"]
    lbls_d = ["A0 · COLMAP\nSparse", "A1 · DA3\nDense", "A2 · DA3\nFiltered"]
    psnrs_d = [a["psnr_db"] for a in arms]
    edges_pct = [a["strong_edge_mae"] * 100.0 for a in arms]
    xd = np.arange(len(lbls_d))
    ax_d.bar(xd - 0.16, [p - 16.0 for p in psnrs_d], bottom=16.0, width=0.30, color=[C["g1"], C["g5"], C["arm"]], edgecolor=C["ink"], lw=0.5, zorder=2)
    for xi, pv in zip(xd - 0.16, psnrs_d):
        ax_d.text(xi, pv + 0.45, f"{pv:.2f}", ha="center", va="bottom", fontsize=5.7, fontweight="bold", color=C["ink"])
    ax_d.set_ylim(16, 26.2)
    ax_d.set_yticks([16, 18, 20, 22, 24, 26])
    ax_d.set_xticks(xd)
    ax_d.set_xticklabels(lbls_d, fontsize=6.0)
    ax_d.set_ylabel("Held-out PSNR (dB) ↑", fontsize=6.4)

    ax_d2 = ax_d.twinx()
    ax_d2.spines["top"].set_visible(False)
    ax_d2.spines["right"].set_visible(True)
    ax_d2.spines["right"].set_color(C["neg"])
    ax_d2.spines["right"].set_linewidth(0.75)
    ax_d2.plot(xd + 0.16, edges_pct, color=C["neg"], lw=1.35, marker="o", ms=4.0, markerfacecolor="white", zorder=4)
    ax_d2.set_ylim(2.8, 5.2)
    ax_d2.set_yticks([3.0, 3.5, 4.0, 4.5, 5.0])
    ax_d2.set_ylabel("Strong-edge MAE (%) ↓", color=C["neg"], fontsize=6.3)
    ax_d2.tick_params(axis="y", colors=C["neg"], labelsize=5.9)
    ax_d.set_title("Cheese-25 init ablation (400 steps)", fontsize=6.9, fontweight="bold", loc="left", pad=5)
    add_panel_label(ax_d, "d", x_offset_pt=-22, y_offset_pt=5)

    # Panel e: WebGL .sog Asset Footprint
    ax_e = fig.add_subplot(gs_bot_r[0, 0])
    ordered_assets = [
        ("RTX 4060 E2E (6k GS)", 91573 / 1e6, C["g5"]),
        ("Sim R7 (24v)", 262306 / 1e6, C["g5"]),
        ("Handheld Cheese (25v)", 451258 / 1e6, C["arm"]),
        ("DL3DV Public", 2619129 / 1e6, C["g1"]),
        ("Coffee Room DN", 2710436 / 1e6, C["g1"]),
        ("Koivu DN (large)", 10117736 / 1e6, C["g0"]),
    ]
    ye = np.arange(len(ordered_assets))[::-1]
    ax_e.barh(ye, [x[1] for x in ordered_assets], height=0.58, color=[x[2] for x in ordered_assets], edgecolor=C["ink"], lw=0.5, zorder=2)
    for yp, (_, sz, _) in zip(ye, ordered_assets):
        ax_e.text(sz + 0.25, yp, f"{sz:.2f} MB", va="center", ha="left", fontsize=5.7, fontweight="bold", color=C["ink"])
    ax_e.set_yticks(ye)
    ax_e.set_yticklabels([x[0] for x in ordered_assets], fontsize=5.9)
    ax_e.set_xlim(0, 12.8)
    ax_e.set_xticks([0, 3, 6, 9, 12])
    ax_e.set_xlabel("Compressed WebGL .sog size (MB)", fontsize=6.4)
    ax_e.set_title("Delivered .sog WebGL footprints", fontsize=6.9, fontweight="bold", loc="left", pad=5)
    add_panel_label(ax_e, "e", x_offset_pt=-22, y_offset_pt=5)

    save_pub(
        fig,
        "fig7_real_capture_and_platform",
        alignment_kw={
            "axes": top_ax + [ax_d, ax_e],
            "panel_ids": ["a", "b", "c", "d", "e"],
            "row_groups": [["a", "b", "c"], ["d", "e"]],
            "column_groups": [],
            "exclude_axes": [ax_d2],
            "require_panel_labels": False,
        },
    )


if __name__ == "__main__":
    build_fig2_se_gate_diagnostics()
    build_fig3_pro6000_ablation()
    build_fig4_multiseed_and_dynamics()
    build_fig5_qualitative_renders()
    build_fig6_embodied_nbv()
    build_fig7_real_capture_and_platform()
    print("[DONE] All polished Nature-grade figures (Figs 2-7) generated.")
