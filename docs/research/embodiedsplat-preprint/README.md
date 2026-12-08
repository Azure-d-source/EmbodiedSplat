# EmbodiedSplat & SE-DGS — Two-Column arXiv Preprint & Publication Figure Suite

[Read the compiled 13-page PDF](main.pdf) · [Competition benchmark & figure guide](benchmark-and-figures.md)

This directory contains the complete two-column arXiv-formatted technical preprint (`main.tex` / `main.pdf`) and a seven-figure publication-grade visual suite (`figures/fig1_*` through `figures/fig7_*`) built under **CCF-A (`ccf-visual-composer`, `ccf-paper-writer`)** and **Nature-Skills (`nature-figure`, `nature-writing`, `nature-polishing`)** standards. All quantitative panels and tables are programmatically generated from verified repository experiment outputs (74 full 7,000-step 3DGS runs, deterministic dual-carrier `Embodied-NBV` trajectories, real handheld scans, and local RTX 4060 E2E logs).

## Build & Reproduce

```powershell
# 1. Extract deterministic NBV trajectories, multi-seed train logs, and WebGL .sog footprints
python extract_data.py

# 2. Rebuild all Nature-grade multi-panel figures (PDF + editable SVG + 300-DPI PNG) & LaTeX tables
python build_nature_figures.py

# 3. Compile the 13-page two-column arXiv preprint
tectonic -X compile main.tex
```

## Deliverable Inventory & Nature QA Verification

| Figure / Asset | Formats | Role in Manuscript & Competition PPT | Nature / CCF-A Automated QA |
| --- | --- | --- | --- |
| `figures/fig1_framework_overview.png` | PNG (1376×740) | Page-1 Teaser: End-to-end Embodied-NBV + B1 SE-Gate + B2/C DMOS + WebGL `.sog` | 3-stage CCFA diagram workflow (G0→G1 refined, zero stray connectors) |
| `figures/fig2_se_gate_diagnostics` | PDF, SVG, PNG | Cross-domain real SE-Gate overlays (`sim_corner`, `coffee_room`, `selfcap_28`) + signed residual & $12^\circ\text{--}75^\circ$ parallax kernels | Alignment PASS (≤1.5 pt), Glyph Floor PASS (≥5.3 pt), Collisions **0 FAIL / 0 WARN** |
| `figures/fig3_pro6000_ablation` | PDF, SVG, PNG | 56-run RTX PRO 6000 architecture ladder, normalized depth reduction, counterfactual falsification (−1.98 dB), and Tier-2 Opt A vs Opt B | Alignment PASS, Glyph Floor PASS (≥5.3 pt), Collisions **0 FAIL / 0 WARN** |
| `figures/fig4_multiseed_and_dynamics` | PDF, SVG, PNG | 12-run paired multi-seed 95% Student-$t$ intervals, `sim_r7` low-vs-raised elevation stratification discovery, and real 3-seed B2 `train_log.csv` dynamics | Alignment PASS, Glyph Floor PASS (≥5.2 pt), Collisions **0 FAIL** |
| `figures/fig5_qualitative_renders` | PDF, SVG, PNG | Matched held-out novel views (`eval_01_low`, `eval_01_raised`, `frame_00051`) with fixed ROI crops and calibrated Magma RGB L1 error maps | Alignment PASS, Glyph Floor PASS (≥5.6 pt), Collisions **0 FAIL / 0 WARN** |
| `figures/fig6_embodied_nbv` | PDF, SVG, PNG | Dual-carrier 6-DoF Arm & Balancing Rover NBV trajectories, 16-view coverage growth, $[25\%,70\%]$ SfM overlap regulation, and recall–cost Pareto frontier | Alignment PASS, Glyph Floor PASS (≥5.2 pt), Collisions **0 FAIL** |
| `figures/fig7_real_capture_and_platform` | PDF, SVG, PNG | Real handheld `cheese_25` holdout render & DA3 initialization ablation (+3.70 dB), local RTX 4060 E2E (37.7 s), and SuperSplat WebGL `.sog` footprints | Alignment PASS, Glyph Floor PASS (≥5.7 pt), Collisions **0 FAIL / 0 WARN** |
| `main.pdf` / `main.tex` | PDF (13 pp.), TeX, Bib | Complete 2-column arXiv preprint (6 sections + Appendix A, Algorithm 1, 6 booktabs tables, 7 figures, 15 BibTeX references) | Zero overfull `\hbox`, zero undefined citations/refs, zero orphan float pages |

> **Internal draft notice**: Author list and institutional affiliations remain placeholders pending team confirmation. All limitations (shared SfM on self-captured sequences, iPhone depth proxy noise on `coffee_room`, known-geometry analytical NBV simulation, and pending matched external baselines) are explicitly disclosed in Section 5.
