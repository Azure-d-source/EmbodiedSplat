<div align="center">

<img src="docs/assets/hero-banner.svg" alt="EmbodiedSplat (行视棱境) — Active Viewpoint Planning & Signed-Evidence 3D Gaussian Splatting" width="100%" />

<br />
<br />

<p>
  <strong>🌐 Language:</strong>&nbsp;
  <a href="README.md"><strong>English</strong></a>
  &nbsp;·&nbsp;
  <a href="README_zh.md">简体中文</a>
</p>

[![Preprint](https://img.shields.io/badge/Technical_Report-13--Page_PDF-b91c1c?style=flat-square&logo=adobeacrobatreader&logoColor=white)](docs/research/embodiedsplat-preprint/main.pdf)
[![Model](https://img.shields.io/badge/Core_Model-SE--DGS_v1.5_(Training--Free)-1d4ed8?style=flat-square)](docs/SE-DGS_对外演示与模型参数总览.md)
[![Experiments](https://img.shields.io/badge/Benchmarks-74_SE--DGS_%2B_91_H200-b45309?style=flat-square)](docs/experiments/se-dgs-pro6000-ablation.md)
[![Carriers](https://img.shields.io/badge/Carriers-6--DoF_Arm_%7C_STM32_Rover-7c3aed?style=flat-square)](docs/research/spatial-vision-research.md)
[![Stack](https://img.shields.io/badge/Stack-Python_3.12_%C2%B7_FastAPI_%C2%B7_React_19_%C2%B7_Three.js-334155?style=flat-square)](docs/architecture/README.md)
[![CI Gate](https://img.shields.io/badge/CI_Gate-Vitest_%C2%B7_Ruff_%C2%B7_Mypy_%C2%B7_Pytest-15803d?style=flat-square&logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-MIT-0284c7?style=flat-square)](LICENSE)

<h4>
  <a href="#-highlights">Highlights</a> ·
  <a href="#-method--core-innovations">Method</a> ·
  <a href="#-visual-evidence-gallery">Visual Gallery</a> ·
  <a href="#-quantitative-benchmarks">Benchmarks</a> ·
  <a href="#-full-stack-platform">Platform</a> ·
  <a href="#-embodied-hardware">Hardware</a> ·
  <a href="#-quick-start">Quick Start</a> ·
  <a href="#-citation--documentation">Citation</a>
</h4>

</div>

---

> [!IMPORTANT]
> **EmbodiedSplat** (*Chinese moniker: **行视棱境***) is a full-stack **active spatial perception and Signed-Evidence 3D Gaussian Splatting (`SE-DGS v1.5`)** platform designed for embodied agents. Addressing four persistent bottlenecks of sparse-view 3D reconstruction—*rear-occlusion collapse, depth-prior boundary streaking & specular conflicts, weak-texture floaters, and heavy `.ply` delivery overhead*—EmbodiedSplat unifies **Dual-Carrier Kinematics Capture → Embodied-NBV Active Viewpoint Planning → Frozen `DA3-BASE` Edge Purification & Training-Free `SE-Gate` Tri-State Routing + Co-Evolutionary DMOS → 83.7× PlayCanvas `.sog` Zero-Plugin WebGL Streaming** into one reproducible, verifiable codebase (**72.1K+ LOC**).

> [!TIP]
> **Latest Release (`v2.1` · Dec 2026):** Added the 13-page two-column technical preprint ([`main.pdf`](docs/research/embodiedsplat-preprint/main.pdf)) with 7 publication-grade figures, completed **74 full 7,000-step SE-DGS GPU runs** (56 RTX PRO 6000 + 6 T4 + 12 paired multi-seed runs) alongside **91 Round-1 NVIDIA H200 jobs**, and launched the interactive `/replay` hub and live STM32 rover capture workflow.

---

## ✨ Highlights

| Capability | Core Contribution | Verified Quantitative Evidence |
| :--- | :--- | :--- |
| **🎯 Active Occlusion Completion** | **Embodied-NBV** uncertainty-voxel planner combining blind-spot gain, grazing-edge uncertainty, 25%–70% SfM co-visibility regulation, and carrier kinematics cost | Rear holdout view jumps **+17.19 dB** (`13.24 → 30.43 dB`); 16-view 6-DoF arm achieves **96.21%** surface recall, **99.81%** rear-badge recall, and **−10.3%** motion cost |
| **🔬 Training-Free `SE-DGS v1.5`** | **B1 `SE-Gate`** tri-state signed-evidence router (`Corroborated` / `Unconfirmed` / `Rejected` + Auto `Opt A` visibility norm) + **B2** online co-evolution annealing + **C DMOS** losses | **74 GPU runs** (56 Pro 6000 + 6 T4 + 12 multi-seed); `sim_corner` gains **+1.45 dB** PSNR & **−43.2%** Depth MAE vs. uniform DA3; counterfactual veto removal drops **−1.98 dB** |
| **💎 Edge-Preserving Prior & Sim3** | Frozen **`DA3-BASE`** depth-discontinuity erosion + **RANSAC Umeyama Sim3** lossless injection into `COLMAP sparse/0` + **DN-Splatter** geometry baselines | Real handheld 25-view capture gains **+3.70 dB** at 400 steps (`19.73 → 23.43 dB`, **91.95%** Sim3 inliers); H200 10-room suite wins **9/10** PSNR, Coffee Room Z-MAE **4.57 cm** |
| **⚡ 83.7× WebGL Streaming** | **PlayCanvas `SplatTransform`** clustered `.sog` quantization paired with embedded **SuperSplat** zero-plugin WebGL viewer | Compresses `226.1 MB` PLY down to **`2.7 MB` SOG** (**83.7×**); DL3DV-32 loads first interactive frame in **`2.58 s`** over a throttled `10 Mb/s` link |
| **🤖 Low-Cost Embodied Carrier** | Custom **STM32F103C8T6** direct-drive dual-wheel balancing rover + action/360° camera, paired with analytical 6-DoF eye-in-hand manipulator simulation | Entry rover hardware BOM starts at **~$95 (`¥688`)** (**99.62%** cost reduction vs. ~$25K / `¥180K` terrestrial laser scanners) |
| **🏗️ Dual-Mode Full-Stack Platform** | **5-layer DDD FastAPI** backend (19 ORM tables, SQLite/PostgreSQL) + **VRAM-aware Model Registry** (9 recipes) + **React 19 / Three.js** 6-view workbench | Zero frontend mocks; full CI gate across **Vitest**, **Vite Three.js lazy-chunk guard**, **Ruff**, **Mypy**, **Pytest**, and algorithm **Unittest** |

---

## 🧠 Method & Core Innovations

<div align="center">
  <img src="docs/research/embodiedsplat-preprint/figures/fig1_framework_overview.png" alt="EmbodiedSplat & SE-DGS v1.5 End-to-End Framework Overview" width="100%" />
  <br />
  <sub><b>Figure 1 · Framework Overview:</b> (a) Dual-carrier kinematics-aware Embodied-NBV planning with SfM overlap safety band; (b) Training-free B1 SE-Gate multi-view signed log-depth residual routing; (c) B2 online co-evolution annealing and C DMOS losses driving <code>gsplat</code> RGB+ED optimization and WebGL <code>.sog</code> delivery.</sub>
</div>

<br />

### 1. SE-DGS v1.5: Training-Free Signed-Evidence Routing & Co-Evolutionary DMOS

Monocular and multi-view foundation depth priors (`DA3-BASE`, ICLR 2026) produce plausible global geometry yet suffer from high-confidence hallucinations on **specular surfaces, transparent objects, and occlusion boundaries**. Rather than training a fragile auxiliary network, [`src/workers/da3_support_maps.py`](src/workers/da3_support_maps.py) and [`src/workers/da3_geometry_losses.py`](src/workers/da3_geometry_losses.py) formulate a **zero-parameter (`0` trainable weights)** geometric-photometric verification pipeline:

1. **B1 `SE-Gate` Tri-State Routing + Auto `Opt A` Normalization**:
   Every source pixel is unprojected via frozen `DA3-BASE` depth and reprojected across sibling training cameras to compute signed log-depth residuals $r = \log z_{\text{proj}} - \log D_v$, modulated by a saturated **$12^\circ\text{–}75^\circ$ parallax band-pass gate** and **RGB photometric consistency** $\exp(-\|I_s - I_v\|_1 / \sigma_p)$:
   - **`CORROBORATED` (Green)**: Multi-view consistent ($|r| \le 0.03$) without free-space conflicts → receives continuous-weighted **Metric Log-Depth Huber Loss** ($\lambda_{\text{metric}} = 0.20$). In low-overlap scenes (base corroboration $< 25\%$), **`Opt A`** automatically activates visibility-normalized corroboration (`vis_norm_mode="auto"`).
   - **`UNCONFIRMED` (Amber)**: Occluded ($r > +0.06$) or under-observed without conflict → routed to **Multi-Stride Ordinal Ranking Loss** (strides `4, 8, 16`, $\lambda_{\text{ordinal}} = 0.05$) to preserve relative depth ordering without locking in scale bias.
   - **`REJECTED` (Red)**: Free-space contradiction ($r < -0.06$, point floats in front of neighbor surface) → **hard-vetoed ($w = 0$)** from both metric and ordinal supervision to block specular/transparent artifacts.
2. **B2 Online Co-Evolution Annealing**:
   Between `35% → 70%` of optimization steps, $\eta(t)$ ramps smoothly from `0` to `0.70`, attenuating static DA3 weights (up to `95%`) wherever multi-view RGB has already converged yet disagrees with blurred prior boundaries.
3. **C DMOS Surface Regularization**:
   Combines metric Huber, multi-stride ordinal ranking, and **edge-aware depth-normal smoothness** ($\lambda_{\text{surface}} = 0.01$) masked by image gradients and depth jumps.

<div align="center">
  <img src="docs/research/embodiedsplat-preprint/figures/fig2_se_gate_diagnostics.png" alt="Cross-Domain Real B1 SE-Gate Diagnostics and Mathematical Kernels" width="100%" />
  <br />
  <sub><b>Figure 2 · Cross-Domain SE-Gate Diagnostics:</b> Real tri-state maps on <code>Sim Corner</code> (occlusion), <code>Coffee Room</code> (low-overlap indoor), and <code>Self-Cap 28v</code> (specular floor &amp; transparent bottle), alongside signed residual decision bands (d) and parallax-photometric vote kernels (e).</sub>
</div>

---

### 2. Embodied-NBV: Kinematics-Constrained Active Viewpoint Planning

Implemented in [`src/workers/embodied_nbv.py`](src/workers/embodied_nbv.py), **Embodied-NBV** jointly optimizes volumetric coverage, grazing-angle uncertainty, Structure-from-Motion (SfM) registration stability, and physical carrier traversal cost:

$$\text{Score}(v) = w_1 \cdot U_{\text{voxel}}(v) + w_2 \cdot E_{\text{edge}}(v) + w_3 \cdot S_{\text{sfm}}(v) - w_4 \cdot C_{\text{kin}}(q, v)$$

- **Dual-Carrier Kinematics**: Supports both a **6-DoF eye-in-hand robotic arm** (analytical inverse kinematics across low `0.18 m`, mid `0.36 m`, and overhead `0.56 m` rings) and a **dual-height balancing rover** (`0.18 m` chassis orbit + `0.36 m` mast lift).
- **SfM Safety Window**: Enforces an inter-view co-visibility safety band (`25%–70%` overlap) to prevent feature-matching dropouts and pose drift.

<div align="center">
  <img src="docs/research/embodiedsplat-preprint/figures/fig6_embodied_nbv.png" alt="Dual-Carrier Embodied-NBV Trajectories and Recall-Cost Pareto Frontier" width="96%" />
  <br />
  <sub><b>Figure 3 · Dual-Carrier Embodied-NBV Planning:</b> 16-view hierarchical trajectory (a), cumulative surface coverage growth (b), inter-view SfM overlap regulation (c), and Recall–Motion-Cost Pareto frontier (d).</sub>
</div>

| Scene | Carrier & Strategy (16-View Budget) | Surface Recall ↑ | Rear Badge Recall ↑ | Top Coverage ↑ | Motion Cost ↓ |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `sim_corner` | 6-DoF Arm · Uniform Baseline (`arm_fixed16`) | 92.95% | 94.33% | 82.33% | 10.04 |
| `sim_corner` | **6-DoF Arm · Embodied-NBV (`arm_nbv16`)** | **96.21%** | **99.81%** | **93.37%** | **9.01 (−10.3%)** |
| `sim_corner` | Mobile Rover · Low-Only Baseline (`rover_low16`) | 70.66% | 90.36% | 14.83% | 12.17 |
| `sim_corner` | **Mobile Rover · Embodied-NBV (`rover_nbv16`)** | **82.17%** | **94.14%** | **48.91%** | **10.57 (−13.1%)** |
| `sim_r7` | 6-DoF Arm · Uniform Baseline (`arm_fixed16`) | 92.97% | 94.33% | 82.42% | 10.04 |
| `sim_r7` | **6-DoF Arm · Embodied-NBV (`arm_nbv16`)** | **95.77%** | **98.30%** | **91.77%** | **8.77 (−12.6%)** |

---

### 3. Edge-Preserving DA3 Purification & Lossless RANSAC Sim3 Injection

In weak-texture scenes, sparse COLMAP point clouds cause slow 3DGS convergence, while raw monocular depth back-projection creates boundary "flying needles." [`src/workers/da3_to_colmap_init.py`](src/workers/da3_to_colmap_init.py) executes three-stage purification: **(1)** log-depth discontinuity erosion & confidence gating, **(2)** deterministic cell-first voxel sampling, and **(3)** lossless **RANSAC Umeyama Sim3** alignment preserving PyCOLMAP's sub-pixel camera extrinsics while enriching `sparse/0/points3D.bin`.

| Initialization Ablation (`Cheese-25` Handheld · Brush 400 Steps) | Held-Out PSNR ↑ | Held-Out SSIM ↑ | Strong-Edge MAE ↓ | Key Takeaway |
| :--- | :---: | :---: | :---: | :--- |
| `A0` · Pure COLMAP Sparse Init | 19.73 dB | 0.8904 | 0.0434 | Slow warm-up; jagged high-contrast edges |
| **`A1` · DA3-BASE Dense Sim3 Injection** | **23.43 dB (+3.70)** | **0.9207** | **0.0355 (−18.2%)** | Massive early-step fidelity & edge sharpness gain |
| `A2` · DA3 Edge-Purified High-Cleanliness | 22.23 dB (+2.50) | 0.9146 | 0.0372 (−14.3%) | **91.95%** Sim3 inliers (`0.64%` median err), +24,813 clean seeds |

---

## 🖼️ Visual Evidence Gallery

### 1. Active Viewpoint Completion: Passive Front-View Collapse vs. Embodied-NBV (+17.19 dB)

<table>
  <tr>
    <th width="50%">Passive Front 9-View Capture (PSNR 13.24 dB · Severe Rear Collapse)</th>
    <th width="50%">Embodied-NBV 24-View Active Orbit (PSNR 30.43 dB · +17.19 dB)</th>
  </tr>
  <tr>
    <td align="center">
      <img src="src/web/public/showcase-media/r7/comparison-front.webp" alt="Front 9-view rear collapse" width="100%" />
    </td>
    <td align="center">
      <img src="src/web/public/showcase-media/r7/comparison-orbit.webp" alt="Embodied-NBV active completion" width="100%" />
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <sub><b>Left:</b> Without active planning, the 172.5° held-out rear view collapses completely. <b>Right:</b> Embodied-NBV guides targeted rear acquisition while maintaining SfM overlap, cleanly recovering the <code>R7</code> badge and bevel edges (interactive <code>256 KB</code> WebGL <code>.sog</code>).</sub>
    </td>
  </tr>
</table>

### 2. Qualitative SE-DGS Novel-View Renders & Round-1 Geometry Regularization

<table>
  <tr>
    <td align="center">
      <img src="docs/research/embodiedsplat-preprint/figures/fig5_qualitative_renders.png" alt="Matched Held-Out Renders, ROI Crops, and Calibrated Magma RGB L1 Error Maps" width="100%" />
      <br />
      <sub><b>SE-DGS v1.5 (`G5`) vs. Uniform DA3 (`G1`) — Matched Held-Out Renders &amp; Calibrated L1 Residual Maps:</b> Shows in-plane low-band improvements on <code>Sim R7</code> (<code>31.01 dB / 5.0 mm</code> vs. <code>29.57 dB / 8.2 mm</code>), OOD elevated-band behavior analysis, and real <code>Coffee Room</code> structural fidelity.</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="src/web/public/lab-data/comparison-sim_corner-mixed16-same.webp" alt="Dual-height sim_corner Reference vs 3DGS 2023 vs DN-Splatter" width="100%" />
      <br />
      <sub><b>Round-1 H200 Dual-Height Synergy (<code>sim_corner · mixed16</code>):</b> Classic <code>3DGS (2023)</code> smears across the R7 emblem; adding depth/normal supervision yields sharp boundaries, lifting raised-view PSNR by <b>+12.59 dB</b> and cutting Depth MAE by <b>−79%</b>.</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="src/web/public/lab-data/comparison-coffee_room-full-same.webp" alt="MuSHRoom Coffee Room Reference vs 3DGS 2023 vs DN-Splatter" width="100%" />
      <br />
      <sub><b>Round-1 H200 Real Indoor Space (<code>MuSHRoom · Coffee Room</code>):</b> On weak-texture walls and window blinds (left of TV), geometry-regularized <code>DN-Splatter</code> suppresses classic 3DGS floating ghost artifacts, achieving <b>4.57 cm</b> metric Z-MAE (<b>77.9%</b> within 5 cm).</sub>
    </td>
  </tr>
</table>

### 3. Real Handheld Capture, RTX 4060 E2E Pipeline & WebGL `.sog` Footprints

<div align="center">
  <img src="docs/research/embodiedsplat-preprint/figures/fig7_real_capture_and_platform.png" alt="Real Handheld Capture, DA3 Init Ablation, RTX 4060 E2E, and SOG WebGL Footprints" width="98%" />
  <br />
  <sub><b>Figure 4 · Real-World Capture &amp; Cross-Hardware Delivery:</b> Handheld <code>Cheese-25</code> held-out photo vs. 3DGS render (a–b), non-mock local RTX 4060 E2E execution (<code>37.7 s</code>, c), DA3 Sim3 initialization ablation (+3.70 dB, d), and compressed <code>.sog</code> asset footprints from <code>0.09 MB</code> to <code>10.12 MB</code> (e).</sub>
</div>

---

## 📊 Quantitative Benchmarks

### 1. SE-DGS v1.5 Ablation & Falsification Suite (74 Full 7,000-Step GPU Runs)

Evaluated across **56 NVIDIA RTX PRO 6000 Blackwell** runs, **6 Colab T4 Tier-2** runs, and **12 paired multi-seed (`42, 123, 2026`)** verification runs ([full experiment report](docs/experiments/se-dgs-pro6000-ablation.md)):

<div align="center">
  <img src="docs/research/embodiedsplat-preprint/figures/fig3_pro6000_ablation.png" alt="74-Run SE-DGS Ablation Ladder, Depth Error, Counterfactual Falsification, and Tier-2 Opt A vs Opt B" width="98%" />
  <br />
  <sub><b>Figure 5 · SE-DGS v1.5 Quantitative Ablation &amp; Falsification:</b> (a) <code>Sim Corner</code> 8-view progression ladder (<code>23.66 dB / 61.6 mm</code>); (b) Normalized depth MAE across three domains; (c) Single-factor counterfactual tests (releasing 590K specular conflict pixels causes a <b>−1.98 dB</b> collapse); (d) Tier-2 <code>Opt A</code> gain (<code>−11.0%</code> Depth MAE on <code>Coffee Room</code>) vs. falsified <code>Opt B</code> (<code>+89.1%</code> error).</sub>
</div>

| Scene (Train / Test) | Variant | PSNR (dB) ↑ | SSIM ↑ | Depth MAE (m) ↓ | Verified Finding |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `sim_corner` (8 / 12) | `G0_rgb` (Pure 3DGS) | 22.359 | 0.7929 | 0.1328 | Sparse occlusion baseline |
| `sim_corner` (8 / 12) | `G1_uniform` (Uniform DA3) | 22.204 | 0.7737 | 0.1091 | Uniform prior conflicts degrade PSNR |
| `sim_corner` (8 / 12) | **`G5_se_dgs` (`surf=0.01`)** | **23.658 (+1.45)** | **0.8103** | **0.0620 (−43.2%)** | Consistent gain across all 6 G5 runs (`23.22–23.92 dB`) |
| `sim_r7` (8 / 12, 3-seed) | `G1_uniform` (mean ± SD) | 25.534 ± 0.234 | 0.8908 | 0.01036 | Paired 3-seed baseline |
| `sim_r7` (8 / 12, 3-seed) | **`G5_se_dgs` v1.5 (mean ± SD)** | 25.362 ± 0.314 | 0.8645 | **0.00846 (−18.4%)** | In-plane band improves all metrics; OOD top trade-off analyzed |
| `coffee_room` (16 / 35) | `G5_base` → **`v1.5 Opt A`** | 17.743 → 17.608 | 0.6836 / 0.6770 | 0.1948 → **0.1734 (−11.0%)** | Auto `Opt A` doubles corroboration (`16.7% → 34.2%`) |
| `selfcap_28` (28 / 7) | `G5` vs. `2B_noweight` (Veto Off) | **21.050** vs. 19.067 | **0.8448** vs. 0.8302 | — | Releasing 590K specular/bottle conflicts crashes **−1.98 dB** |

<details>
<summary><b>📈 Expand Multi-Seed 95% Student-t Intervals, Elevation Stratification &amp; B2 Co-Evolution Dynamics (Fig. 4)</b></summary>

<br />
<div align="center">
  <img src="docs/research/embodiedsplat-preprint/figures/fig4_multiseed_and_dynamics.png" alt="Multi-Seed Paired Intervals, Elevation Stratification, and B2 Online Annealing Dynamics" width="96%" />
  <br />
  <sub>Paired 3-seed (<code>42, 123, 2026</code>) 95% Student-<i>t</i> intervals on <code>Sim R7</code> (a) and <code>Coffee Room</code> (b), discovery of elevation-band stratification separating observed vs. unobserved viewpoints (c), and real <code>train_log.csv</code> B2 effective metric coverage dynamics (d).</sub>
</div>

</details>

> [!NOTE]
> **Scientific Scope & Honest Boundaries:** In dense-view captures without ground-truth depth (`selfcap_28`, 28 views) or unstructured low-overlap rooms under noisy iPhone depth proxies (`coffee_room` 3-seed paired intervals spanning zero), `SE-DGS v1.5` does not claim unconditional PSNR dominance over uniform depth supervision (`G1`). Its primary operational sweet spot is **sparse-view, strongly occluded, or specular/transparent conflict regimes** where geometric fidelity and artifact vetoing matter most. Furthermore, `Embodied-NBV` is currently benchmarked in deterministic analytical kinematics simulation (`embodied_nbv.py`), while physical rover scans execute offline staged ingestion—online closed-loop coupling between `SE-Gate` unconfirmed boundaries and real-time robot actuation is our active next-stage research track.

---

### 2. Round-1 NVIDIA H200 Matrix (91/91 Jobs · 295 Slices) & Curated WebGL Gallery

Across **10 real `MuSHRoom` indoor rooms** and **2 dual-height synthetic setups** (`sim_r7`, `sim_corner`), 91 independent H200 jobs established four design laws:

1. **Coverage Leverage (2.9× > Algorithm Swap)**: Redistributing a fixed 16-frame budget from `contiguous16` to `spread16` improves PSNR by **+2.57 to +2.58 dB** and depth coverage by **+23.9–27.3 pp**—**2.9×** larger than switching reconstruction backbones.
2. **Dual-Height Embodied Synergy**: Upgrading `sim_corner` from low-only (`low16`) to alternating dual-height (`mixed16`, same 16 views) boosts raised-view PSNR by **+12.59 dB** (`15.90 → 28.49 dB`) and cuts depth MAE by **−79%**.
3. **Cross-Room Sparse Generalization**: Across 10 rooms (`spread16`), `DN-Splatter` outperforms vanilla 3DGS in **9/10 rooms** on PSNR (`+0.94 ± 0.68 dB`) and **10/10 rooms** on SSIM (`+0.059`) and depth error (`−0.333 m`).
4. **Pose Sensitivity**: Without `SO3×R3` pose refinement, a `0.8° / 8 mm` pose perturbation degrades PSNR by **−4.6 to −8.6 dB**, motivating our strict SfM co-visibility safety window.

| Exhibit ID | Real Asset | Compute & Pipeline | Gaussians | PLY → SOG Size (Ratio) | Held-Out PSNR / SSIM | Key Geometric Metric |
| :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| **EX-01** | MuSHRoom · Coffee Room | H200 · DN-Splatter (30K) | 216,000 | `226.1 MB` → **`2.7 MB` (83.7×)** | 22.24 dB / 0.7982 | Z-MAE **4.57 cm** (`77.9%` ≤ 5 cm) |
| **EX-02** | MuSHRoom · Coffee Room | H200 · Splatfacto (30K) | 156,000 | `154.6 MB` → **`2.0 MB` (77.3×)** | **22.60 dB** / 0.7997 | Strong-Edge MAE **0.0584** |
| **EX-03** | MuSHRoom · Koivu | H200 · DN-RGB (`spread16`) | 779,000 | `235.3 MB` → **`9.6 MB` (24.5×)** | 20.53 dB / 0.7385 | 16-view cross-height large-room baseline |
| **EX-04** | DL3DV-32 Real Indoor | RTX 4060 · DA3-Sim3-Brush (8K) | 141,300 | `31.8 MB` → **`2.56 MB` (12.4×)** | **26.80 dB** / 0.8850 | COLMAP **32/32** · TTFP **2.58 s** |
| **EX-05** | Handheld `Cheese-25` | RTX 4060 · Blur-Gate+DA3+Brush | 33,019 | `7.6 MB` → **`440.7 KB` (17.6×)** | 22.30 dB / **0.9195** | Sim3 inliers **91.95%** (`0.64%` err) |
| **EX-06** | R7 Active Orbit Specimen | Embodied-NBV + RGB-D + 3DGS | 17,534 | `2.5 MB` → **`256 KB` (10.0×)** | **30.43 dB / 0.9420** | Rear-occlusion gain **+17.19 dB** |

<details>
<summary><b>⚡ Expand Local Consumer RTX 4060 Laptop (8 GB) Latency &amp; End-to-End Benchmarks</b></summary>

- **DA3-BASE Multi-View Point Cloud Export (`.glb`)**: 1 image **`0.16 s`** · 4 images **`0.45 s`** · 8 images **`0.81 s`** · 16 images **`1.65 s`** (median).
- **DL3DV-32 Full Pipeline & Streaming**: 32/32 registered, `24.55 MiB` PLY → `1.89 MiB` SOG, median first-frame time **`2.58 s`** over `10 Mb/s` gzip.
- **Local Non-Mock SE-DGS E2E Verification**: Pure-PyTorch CUDA fallback ([`se_dgs_torch_engine.py`](src/workers/se_dgs_torch_engine.py)) completes PyCOLMAP → SE-Gate → DMOS → `.sog`/`.glb` in **`37.7 s`** on 8 GB Windows RTX 4060 without requiring `nvcc`/`gsplat` compilation. Full 7,000-step high-resolution training runs via compiled `gsplat` on 12 GB+ Linux/Cloud GPUs ([`train_se_dgs.py`](scripts/train_se_dgs.py)).

</details>

---

## 🏛️ Full-Stack Platform

<div align="center">
  <img src="docs/assets/pipeline-overview.svg" alt="EmbodiedSplat End-to-End Closed-Loop System Architecture" width="100%" />
</div>

<br />

### Six Converged Interactive Views (`AtelierLayout`)

| Route | View | Core Interactive Capabilities |
| :---: | :--- | :--- |
| `/` | **Overview · Light-Field Stage** | Real point-cloud-driven WebGL particle stage introducing **SE-DGS v1.5**, **Embodied-NBV**, and live split-curtain diagnostics |
| `/studio` | **Spatial Simulation & 3DGS Studio** | 4-step guided reconstruction, live **STM32 rover capture** & MP4 ingest, immutable `Revision` freezing, **9 VRAM-aware model recipes**, dual-carrier 3D simulation, and NBV voxel scoring |
| `/replay` | **Reproducible Replay Hub** | Staged end-to-end video-to-3DGS walkthrough with real GPU telemetry panel and zero-latency embedded WebGL scene preview |
| `/lab` | **SE-DGS × H200 Empirical Lab** | Interactive 74-run SE-DGS + 91-job H200 visual darkroom, split-curtain comparators, and 1-click **LaTeX / CSV / JSON** table export |
| `/showcase` | **Multi-Modal 3DGS & SE-Gate Gallery** | Login-free public pavilion featuring real **SE-Gate tri-state diagnostics**, interactive `.glb` sparse point clouds, 6 `.sog` exhibits, and 1-click studio cloning |
| `/applications` | **Industry Scenarios & BOM Estimator** | Smart campus, cultural heritage, and confined corridor blueprints paired with interactive STM32 rover hotspot explorer and ROI cost estimator |

<details>
<summary><b>📐 Expand Software Layering Diagram (4-Layer Frontend × 5-Layer DDD Backend × Decoupled Engines × Pull Worker)</b></summary>

```mermaid
flowchart TB
    subgraph WEB["Frontend (4-Layer Separation) · React 19 + TypeScript + Three.js + SuperSplat"]
        UI["6 Converged Views (/ · /studio · /replay · /lab · /showcase · /applications)<br/>Model Recipe Drawer · Rover Live Capture · Split-Curtain Lab"]
        STATE["TanStack Query v5 + Zustand + OpenAPI-Generated Typed Client"]
        E3D["Lazy-Loaded 3D Engine (engine3d/)<br/>VirtualCameraCanvas · PointCloudViewer · SuperSplatFrame"]
    end

    subgraph API["Unified v2 Backend (5-Layer DDD) · FastAPI + Alembic (SQLite / PostgreSQL)"]
        HTTP["interfaces/http/v1<br/>Standardized Envelope Contract + Origin/Cookie Security"]
        APP["application Services<br/>Auth · Scene · Revision · RoverCapture · SimNBV · Job · Benchmark · Showcase · AppHub"]
        INFRA["infrastructure<br/>Dual-Mode SQLite/PostgreSQL Repos (19 ORM Tables) + LocalFS SHA-256 Storage"]
    end

    subgraph COMPUTE["VRAM-Decoupled Compute Plane · Engines & Pull-Mode Worker"]
        REG["src/engines<br/>ModelRegistry (9 Recipes) · SEDGSAdapter · min_vram_gb Routing"]
        WAG["src/worker_agent<br/>Heartbeat · Lease Renewal · Idempotent Claim · SHA-256 Artifact Upload"]
        WRK["src/workers Core Vision Algorithms<br/>Embodied-NBV · DA3-BASE + B1 SE-Gate · B2+C DMOS · PyCOLMAP · gsplat/CUDA · SOG"]
    end

    UI --> STATE --> HTTP --> APP --> INFRA
    UI --> E3D
    APP -.->|Task Queue & State Machine| WAG
    WAG --> REG --> WRK
```

</details>

| Layer | Path | Engineering Responsibility |
| :--- | :--- | :--- |
| **Frontend & 3D Engine** | [`src/web/src/`](src/web/src/) | 4-layer separation: `app/`+`atelier/`, `pages/`+`features/`+`shared/`, `services/api/`+`stores/`, and isolated lazy-loaded `engine3d/` |
| **Unified v2 Backend** | [`src/backend/`](src/backend/) | 5-layer DDD (`interfaces/http/v1` → `schemas` → `application` → `domain` → `infrastructure`), 19 ORM tables, 4 Alembic migrations, `local-demo` & `team-prod` dual profiles |
| **Model Registry & Adapters** | [`src/engines/`](src/engines/) | Web/DB-free `ModelRegistry` (9 versioned `RecipeSpec`s), `SEDGSAdapter`, `EmbodiedNBVAdapter`, and VRAM capability router |
| **Core Vision Workers** | [`src/workers/`](src/workers/) | `da3_support_maps`, `da3_geometry_losses`, `da3_to_colmap_init`, `se_dgs_pipeline`, `se_dgs_torch_engine`, `embodied_nbv`, `reconstruct_gaussians` |
| **Pull-Mode Worker Agent** | [`src/worker_agent/`](src/worker_agent/) | Distributed GPU node registration, heartbeat/lease renewal, resumable claiming, and SHA-256 artifact streaming |
| **Automated Quality Gates** | [`tests/`](tests/) + `.github/` | Vitest, TypeScript check, Vite Three.js chunk guard, Ruff, Mypy, Pytest (unit/integration/E2E), and algorithm `unittest` |

---

## 🤖 Embodied Hardware

Built on a competition-proven direct-drive mobile chassis (**National Award foundation in China Robotics & AI Competition**), our dual-carrier strategy pairs an ultra-low-cost physical rover with high-DoF eye-in-hand manipulator simulation:

<table>
  <tr>
    <th width="34%">Assembled Rover (STM32 + OLED + MPU-6050)</th>
    <th width="34%">Zero-Backlash Direct-Drive Brushless Chassis</th>
    <th width="32%">Custom STM32F103C8T6 Carrier PCB</th>
  </tr>
  <tr>
    <td align="center"><img src="src/web/public/applications/rover-assembly.jpg" alt="STM32 Balancing Rover Assembly" width="100%" /></td>
    <td align="center"><img src="src/web/public/applications/rover-drive.jpg" alt="Direct-Drive Brushless Motors" width="100%" /></td>
    <td align="center"><img src="src/web/public/applications/rover-pcb.png" alt="Custom STM32 Carrier PCB" width="100%" /></td>
  </tr>
</table>

| Deployment Tier | Hardware Configuration | Est. BOM (USD / CNY) | Savings vs. Laser Scanner (`¥180K`) | Target Use Case |
| :--- | :--- | :---: | :---: | :--- |
| **Edu / Research Entry** | STM32F103C8T6 PCB + Dual Brushless Direct-Drive + MPU-6050 + SJCAM C100+ | **~$95 (`¥688`)** | **−99.62%** | Campus corridor patrols, lab tabletop & room scans |
| **Standard Inspection** | Upgraded 3D-printed damping mount + High-cap 3S LiPo + Wireless link | **~$137 (`¥988`)** | **−99.45%** | Smart building inspection, small museum display archiving |
| **Panoramic Rapid Scan** | Standalone 360° action camera + Multi-stop trajectory logging | **~$192 (`¥1,380`)** | **−99.23%** | Large indoor halls, server rooms & confined utility tunnels |
| **Pure-Vision Sim Rig** | 6-DoF Eye-in-Hand analytical IK + URDF/GLB workbench | **$0 (`¥0`)** | **Zero hardware** | NBV policy benchmarking, occlusion stress tests, sparse ablations |

---

## 🚀 Quick Start

### Prerequisites
- **Python 3.12+** · **Node.js 22.12+** · **FFmpeg** (for MP4 keyframe extraction)

### 1. One-Command Local Platform Launch (Recommended)

**Windows (PowerShell):** automatically initializes SQLite, starts the local worker, and launches `http://127.0.0.1:8000/` with one-click demo sign-in:
```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1 -WithMockWorker
```

**Manual Setup (Linux / macOS / Windows):**
```bash
python -m venv .venv
# Activate venv: source .venv/bin/activate  (or .\.venv\Scripts\Activate.ps1 on Windows)
pip install -r src/backend/requirements.txt
npm --prefix src/web ci && npm --prefix src/web run build
uvicorn src.backend.main:create_app --factory --host 127.0.0.1 --port 8000
```

### 2. Standalone SE-DGS v1.5 Training & DA3-Sim3 CLI

```bash
# Train SE-DGS v1.5 (B1 SE-Gate + Opt A auto + B2 Annealing + C DMOS) with gsplat
python scripts/train_se_dgs.py \
  --scene-dir ./cloud_data/sim_corner \
  --output-dir ./outputs/sim_corner_sedgs \
  --mode G5_se_dgs \
  --da3-raw ./da3_cache/sim_corner/raw.npz \
  --steps 7000 --lambda-metric 0.20 --lambda-ordinal 0.05 --lambda-surface 0.01 --eta-max 0.70

# Standalone Edge-Preserving DA3 Geometry Purification + Lossless RANSAC Sim3 Injection
python -m src.workers.da3_to_colmap_init \
  --base-registration-dir ./data/registered \
  --raw-npz ./data/point-multi/raw.npz \
  --train-images-list ./data/train_images.txt \
  --holdout-list ./data/holdout.txt \
  --output-registration-dir ./data/registered-purified \
  --mode edge-preserving --target-points 25000
```

### 3. Run Full-Stack CI Quality Gates

```bash
# Frontend: Vitest unit tests + TypeScript + Vite build + Three.js lazy-chunk guard
npm --prefix src/web run test && npm --prefix src/web run build

# Backend & Core Algorithms: Ruff + Mypy + Pytest + Algorithm Unittest
ruff check src/backend src/engines src/worker_agent tests/unit tests/integration tests/e2e
mypy src/backend src/engines src/worker_agent
pytest -v
python -m unittest tests/test_embodied_nbv.py tests/test_da3_to_colmap_init.py tests/test_splat_registration.py tests/test_worker_reporting.py tests/test_workflow.py -v
```

---

## 🗺️ Roadmap

- [x] **M0–M4 Full-Stack Convergence**: 5-layer DDD FastAPI backend, `ModelRegistry` (9 recipes), Pull-Mode GPU Worker, and 6 converged React 19 views including `/replay` and Rover Live Capture.
- [x] **SE-DGS v1.5 & 13-Page Technical Preprint**: Training-free B1 `SE-Gate` + Auto `Opt A` + B2 online annealing + C DMOS, validated across **74 GPU runs** (56 Pro 6000 + 6 T4 + 12 multi-seed) with publication figures (`fig1`–`fig7`).
- [x] **Round-1 H200 Benchmark Matrix**: 91/91 independent jobs (295 evaluation slices) integrated into `/lab` with one-click LaTeX/CSV/JSON export.
- [x] **Edge-Preserving DA3 Sim3 & Dual-Carrier Embodied-NBV**: Real handheld `+3.70 dB` init ablation and `+17.19 dB` active rear-occlusion completion.
- [ ] **Closed-Loop `SE-Gate` → Physical Rover NBV Actuation**: Feed real-time `UNCONFIRMED` boundary uncertainty directly into rover waypoint navigation under matched travel budgets.
- [ ] **Dynamic 4DGS & Collidable Manifold Meshes**: Extend to dynamic 4D Gaussians and watertight 2DGS/TSDF mesh extraction for Sim2Real manipulation.

---

## 📚 Citation & Documentation

### Documentation Hub

| Category | Key Documents |
| :--- | :--- |
| **Technical Preprint & Research** | [13-Page Preprint PDF](docs/research/embodiedsplat-preprint/main.pdf) · [Preprint & Figure Suite](docs/research/embodiedsplat-preprint/README.md) · [Spatial Vision Research](docs/research/spatial-vision-research.md) · [Competition Review](docs/research/4c-award-review.md) |
| **Experiments & Parameters** | [SE-DGS Demo & Params Overview](docs/SE-DGS_对外演示与模型参数总览.md) · [SE-DGS 74-Run Ablation Report](docs/experiments/se-dgs-pro6000-ablation.md) · [Frozen Params JSON](docs/experiments/se_dgs_pro6000_params.json) · [Public Sample Benchmark](docs/experiments/public-sample-benchmark.md) · [Sim Scan Validation](docs/experiments/sim-scan-demo.md) |
| **Architecture & Contracts** | [Architecture Hub](docs/architecture/README.md) · [PRD](docs/architecture/00-PRD-业务需求与边界说明书.md) · [ADR](docs/architecture/01-ADR-技术选型决策记录.md) · [HLD](docs/architecture/02-HLD-系统分层架构设计.md) · [DB & State Machines](docs/architecture/03-DB-数据模型与状态机设计.md) · [API Spec](docs/architecture/04-API-接口与响应规范.md) · [Engine Protocol](docs/architecture/05-MODEL-模型引擎与Worker协议.md) |
| **Project Ops & Governance** | [Project Overview](docs/design/project-overview.md) · [Cloud Pilot Guide](docs/design/cloud-pilot.md) · [Source Layout](src/README.md) · [Changelog](CHANGELOG.md) · [Contributing Guide](CONTRIBUTING.md) |

### BibTeX Citation

If you find **EmbodiedSplat** or **SE-DGS v1.5** helpful in your research or engineering, please cite our repository (or click **Cite this repository** in the GitHub sidebar):

```bibtex
@software{embodiedsplat_sedgs_2026,
  title   = {EmbodiedSplat (行视棱境): Active Viewpoint Planning and Signed-Evidence 3D Gaussian Splatting for Embodied Agents},
  author  = {EmbodiedSplat Contributors},
  year    = {2026},
  version = {2.1.0},
  url     = {https://github.com/Azure-d-source/EmbodiedSplat}
}
```

---

## 🤝 License & Acknowledgements

Released under the [MIT License](LICENSE). We gratefully acknowledge the open-source foundations powering this work: [3D Gaussian Splatting](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/), [gsplat](https://github.com/nerfstudio-project/gsplat), [Depth Anything V3 (`DA3-BASE`)](https://huggingface.co/depth-anything/DA3-BASE), [DN-Splatter](https://github.com/maturk/dn-splatter), [Nerfstudio / Splatfacto](https://docs.nerf.studio/), [COLMAP / PyCOLMAP](https://colmap.github.io/), [Brush](https://github.com/ArthurBrussee/brush), and [PlayCanvas SuperSplat & SplatTransform](https://developer.playcanvas.com/user-manual/supersplat/viewer/).

<div align="center">
  <sub>🌐 Prefer Chinese? <a href="README_zh.md">切换到简体中文文档 (README_zh.md) →</a></sub>
</div>
