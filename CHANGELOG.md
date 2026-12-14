# Changelog · 版本变更记录

All notable changes to **EmbodiedSplat (行视棱境)** are documented in this file.

---

## [2.1.0] - 2026-12-14 · Technical Preprint, SE-DGS v1.5 Multi-Seed Convergence & Bilingual GitHub Release

### ✨ Highlights
- **International Bilingual GitHub Packaging**: Upgraded default `README.md` to English with seamless bidirectional switching to [`README_zh.md`](README_zh.md), refreshed dark-slate bilingual SVG hero banners and closed-loop pipeline diagrams, and standardized `CITATION.cff`, `CONTRIBUTING.md`, and `.github/` templates.
- **13-Page Technical Preprint & 7 Publication-Grade Figures**: Published [`docs/research/embodiedsplat-preprint/main.pdf`](docs/research/embodiedsplat-preprint/main.pdf) with Nature/CCF-A audited vector/raster figures (`fig1`–`fig7`) covering Embodied-NBV, B1 `SE-Gate` diagnostics, 74-run ablations, multi-seed Student-$t$ intervals, qualitative ROI crops, and WebGL `.sog` footprints.
- **SE-DGS v1.5 Multi-Seed Verification (74 Total Runs)**: Completed 12 paired multi-seed (`42, 123, 2026`) verification runs on top of 56 RTX PRO 6000 and 6 Tier-2 Colab T4 runs, finalizing `vis_norm_mode="auto"` (`Opt A`), falsifying `Opt B`, and documenting elevation-band stratification.
- **Six Converged Platform Views (`/replay` & Rover Live Capture)**: Added the reproducible `/replay` hub with staged video-to-3DGS playback and real GPU telemetry, integrated live STM32 rover capture into `/studio`, and converged legacy routes cleanly.

---

## [2.0.0] - 2026-12-01 · Official Rebrand & Full-Stack Platform Upgrade

### ✨ Major Features
- **Unified Brand Identity**: Standardized project naming to **EmbodiedSplat (行视棱境)** across backend, frontend, CLI workers, and repository documentation, adding CI quality gates (`.github/workflows/ci.yml`) and `CITATION.cff`.
- **Full-Stack Spatial Workbench**: Launched interactive WebGL particle stage (`/`), dual-carrier simulation & reconstruction studio (`/studio`), H200 benchmark darkroom with LaTeX/CSV/JSON export (`/lab`), public 6-exhibit `.sog` gallery (`/showcase`), and industry application & BOM estimator hub (`/applications`).
- **Application Domain Expansion**: Added `application_plans` Alembic migration (`20261201_04`), industry scenario catalog, CRUD APIs, and E2E test suite.

---

## [1.5.0] - 2026-11-30 · Unified v2 Architecture (M0–M4 Acceptance)

### 🏗️ Architecture Refactor
- **5-Layer DDD Unified Backend (`src/backend/`)**: Implemented `interfaces/http/v1 → schemas → application → domain → infrastructure` supporting dual-mode `local-demo` (SQLite) and `team-prod` (PostgreSQL) profiles with OpenAPI 3.1 contract generation.
- **VRAM-Decoupled Engine Layer (`src/engines/`) & Pull-Mode Worker (`src/worker_agent/`)**: Isolated web/DB-free `ModelAdapter` & `ModelRegistry` for automatic `min_vram_gb` routing across consumer RTX 4060 and cloud GPU nodes.
- **React 19 Frontend & Bundle Guard (`src/web/`)**: Adopted TanStack Query v5, Zustand, Recharts, embedded SuperSplat, and automated `check-viewer-chunks.mjs` Three.js lazy-loading enforcement.

---

## [1.0.0] - 2026-11-28 · Round-1 H200 91/91 Matrix & Edge-Preserving DA3 Pipeline

### 🔬 Research Milestones
- **Round-1 NVIDIA H200 Matrix (91/91 Jobs · 295 Slices)**: Benchmarked 10 MuSHRoom real indoor rooms and 2 dual-height synthetic scenes, quantifying coverage leverage (+2.58 dB / 2.9×), dual-height synergy (+12.59 dB / −79% zMAE), cross-room sparse generalization (9/10 PSNR, 10/10 SSIM/zMAE), and pose perturbation sensitivity.
- **DA3-BASE Edge Purification & Lossless RANSAC Sim3 Injection**: Achieved +3.70 dB early convergence at 400 Brush steps on real handheld 25-view scans (`91.95%` Sim3 inliers, `0.64%` median error).
- **Embodied-NBV Dual-Carrier Planner**: Reached `96.21%` surface recall and `99.81%` rear badge recall with `−10.3%` motion cost on 16-view 6-DoF arm trajectories (+17.19 dB rear completion on R7).

---

## [0.5.0] - 2026-11-22 · Local RTX 4060 E2E Loop & PlayCanvas SOG Streaming

- Validated end-to-end DA3-BASE point cloud export (16 views in `1.65 s`), PyCOLMAP 32/32 registration, Brush v0.3.0 reconstruction, and PlayCanvas `SplatTransform` `.sog` compression (`24.55 MiB → 1.89 MiB`, `2.58 s` TTFP on `10 Mb/s` link).
