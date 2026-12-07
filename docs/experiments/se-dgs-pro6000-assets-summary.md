# EmbodiedSplat · SE-DGS 在 RTX PRO 6000 上的训练资产总览

> **算力平台**：Google Colab Pro · NVIDIA RTX PRO 6000 Blackwell（96 GB VRAM, CUDA 13.0）  
> **训练框架与先验**：`gsplat`（`render_mode="RGB+ED"`，`DefaultStrategy` 增密 500–4,550 步，总计 7,000 步，`seed=42`）+ 冻结上游深度先验 `DA3-BASE`（ICLR 2026）  
> **实验规模**：4 个场景共 **56 组完整 7,000 步 3DGS 训练**（首轮主消融 28 组 + 机制拆解与反证单因素消融 28 组）

---

## 一、资产性质说明（核心架构结论）

在整理本地与云端资产前，需先明确 **SE-DGS（`se-dgs-gsplat-v1`）** 的参数形态边界：

1. **门控与几何损失模块无 `.pt` 训练权重（0 可训练参数）**  
   - **B1 SE-Gate 三态路由**（`src/workers/da3_support_maps.py`）与 **B2 在线协同门控 + C DMOS 损失**（`src/workers/da3_geometry_losses.py`）均为 **Training-Free（0 可训练参数）** 的几何与光度重投影一致性算法。
   - 早期实验探索的 MLP 路由器权重（位于 `outputs/geometry-supervision-router-pilot/`、`outputs/geometry-supervision-router-anchored/`、`outputs/geometry-supervision-router-audit-20261205/`、`outputs/geometry-supervision-router-final-check/` 下的 `.pt` 文件）**已正式废弃**。
2. **上游深度底座 `DA3-BASE` 为冻结推理资产**  
   - `model.safetensors`（516.43 MB，已同步至 `outputs/SE-DGS_Portable_Demo/weights/da3_base/`）在实验全程保持冻结，未在 RTX PRO 6000 上微调。
   - 仅在各场景训练视角集上执行前向推理并缓存先验文件 `raw.npz`（位于 `outputs/da3-geometry-fusion-20261203/`）。
3. **RTX PRO 6000 真正训练产出的核心资产**  
   - 包括 **56 组 3DGS 高斯辐射场训练结果与量化指标**、**基于 56 组实验收敛冻结的层级 1 超参数配方**，以及**回传至本地仓库的消融合成图、渲染对比图、SE-Gate 诊断图与实验数据文档**。
   - 注：56 组训练过程中产生的全量原始 `.ply` 模型文件未全部留存在本地 `outputs/` 目录中；本地留存的是**全量量化指标、可视化证据图件、冻结配方配置**，以及面向演示打包的精选 `.sog` / `.ply` 场景资产。

---

## 二、56 组 3DGS 场景训练资产清单（按场景汇总）

下表列出在 RTX PRO 6000 上完成训练的 4 个场景、总运行次数、模型规模（高斯点数）与关键最优指标（数据来源：`docs/experiments/se-dgs-pro6000-ablation.md`、`src/web/src/features/lab/SeDgsPro6000Section.tsx`）：

| 场景 ID | 场景类型 | 训练/留出视角 | Pro 6000 运行次数 | 高斯点数规模 | 单次 7,000 步耗时 | 最优 / 代表性量化结果（对比 `G1_uniform` 基线） |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **`sim_corner`** | 虚拟仿真 · 强遮挡与穿模冲突 | 8 / 12 | **14 组**（主消融 7 + 单因素 7） | 25,627 – 27,362 | 29.3 – 49.2 s | **`surface_half (0.01)`**：PSNR **23.658 dB**（`+1.45 dB`），SSIM **0.8103**，LPIPS **0.2157**，Depth MAE **0.06199 m**（`-43.2%`）；`G5_se_dgs` Depth MAE 最低达 **0.06155 m** |
| **`sim_r7`** | 虚拟仿真 · 精细桌面零件环扫 | 8 / 12 | **14 组**（主消融 7 + 单因素 7） | 26,906 – 29,054 | 30.5 – 48.9 s | **`surface_half (0.01)`**：PSNR **25.511 dB**（反超 `G1` 25.397 dB），Depth MAE **0.00826 m**（`-21.3%`）；`G5_se_dgs` Depth MAE 最低达 **0.00806 m**（8.06 mm） |
| **`coffee_room`** | 公开实景 · 低重叠室内扫描 | 16 / 35 | **10 组**（主消融 7 + 单因素 3） | 1,086,492 – 1,109,054 | 72.5 – 90.9 s | **`G5_se_dgs`**：PSNR **17.743 dB**（`+0.13 dB`），SSIM **0.6836**；`surface_anneal` Depth MAE **0.16889 m**（优于 `G1` 的 0.17116 m） |
| **`selfcap_dual_height_28`** | 自采实拍 · 双高度平衡车 | 28 / 7 | **11 组**（主消融 7 + 单因素 4） | 537,966 – 573,416 | 94.3 – 113.7 s | **`G5_se_dgs`**：PSNR **21.050 dB**（相比纯 RGB `G0` 提升 `+0.79 dB`）；反证 `2B_ratio_noweight` 放行 59 万冲突像素导致 PSNR 暴跌 **`-1.98 dB`**（→ 19.067 dB） |
| **其余 7 组** | 各场景权重折半（`metric_half` / `ordinal_half`）与退火/对照 | — | **7 组**（合计 **56 组**） | — | — | 验证 `metric` 与 `ordinal` 双路缺一不可，并量化 `gsplat` `atomicAdd` 固有运行方差约 `±0.17 dB` |

> **补充说明**：后续在 **Colab T4（16 GB）** 上额外完成了 **6 组** 层级 2 增量验证（`Opt A` 与 `Opt B`，累计 62 组训练），将 `Opt A` 收敛为低重叠自适应策略 `vis_norm_mode="auto"`，并证伪淘汰了 `Opt B (alpha >= 0.90)`。

---

## 三、本地仓库已落地的 Pro 6000 相关文件资产

### 1. 可视化证据与渲染对比图件
以下图片资产直接来自 RTX PRO 6000 56 组消融实验结果与定性渲染对比，存放在前端公共资源目录及独立演示包中：

| 文件类型 | 本地仓库路径 | 文件大小 | 资产内容说明 |
| :--- | :--- | :---: | :--- |
| **56 组消融四联总览图** | `src/web/public/lab-data/se-dgs/se_dgs_pro6000_full_synthesis.png` | 558,262 B | 300-DPI 四联归因总图（A: `sim_corner` PSNR/MAE；B: `G5` vs `G5_grad`；C: 相对 RGB-Only 误差下降；D: 单因素反证） |
| **`sim_r7` 留出视角渲染对比** | `src/web/public/lab-data/se-dgs/montage_sim_r7.jpg` | 62,544 B | `sim_r7` 8 视训练留出对比（`GT \| G0 \| G1 \| G3 \| G5`），揭示正/背视锐度优势与顶部 `surface=0.02` 拉丝成因 |
| **`selfcap_28` 渲染对比** | `src/web/public/lab-data/se-dgs/montage_selfcap28.jpg` | 84,525 B | `selfcap_dual_height_28` 实拍留出视角渲染对比拼图 |
| **SE-Gate 三态诊断精选图** | `src/web/public/lab-data/se-dgs/se_gate_sim_corner.png`<br>`src/web/public/lab-data/se-dgs/se_gate_coffee_room.png`<br>`src/web/public/lab-data/se-dgs/se_gate_selfcap_speaker.png` | 281,220 B<br>665,363 B<br>277,789 B | 原图 \| DA3 深度 \| 原生置信度 \| SE-Gate 三态图（绿=Corroborated / 黄=Unconfirmed / 红=Rejected） |
| **SE-Gate 全场景诊断图集** | `outputs/se-dgs-visuals/{cheese25,coffee_room,koivu,selfcap_*,sim_corner,sim_r7}/` | 共 32 张 PNG | 8 个场景各 4 视角的 `se_gate_*.png` 诊断输出 |

*(注：`src/web/public/lab-data/se-dgs/` 下的 6 张核心图件及 T4 对比图均已同步打包至 `outputs/SE-DGS_Portable_Demo/evidence/`。)*

---

### 2. 冻结配方配置与算法核心源码
由 RTX PRO 6000 56 组消融实验直接收敛定版的 **层级 1（Tier-1）冻结超参数**（`se-dgs-gsplat-v1`）：
- `steps=7000`, `geo_start_step=100`
- `lambda_metric=0.20`, `lambda_ordinal=0.05`（步长 `[4, 8, 16]`）, **`lambda_surface=0.01`**（由 `0.02` 调优定版）
- `eta_max=0.70`（`35% → 70%` 步线性退火）
- `agree_log_tolerance=0.03`, `occlusion_log_tolerance=0.06`, `min_parallax_deg=12.0°`, `max_good_deg=75.0°`, `photo_sigma=0.10`, `min_agree_score=1.20`, `max_conflict_score=0.35`

对应落地文件：
- **训练与门控源码**：
  - `src/workers/da3_support_maps.py`（B1 SE-Gate 三态路由）
  - `src/workers/da3_geometry_losses.py`（B2 + C DMOS 损失）
  - `src/workers/da3_to_colmap_init.py`（B1 净化点云初始化）
  - `scripts/train_se_dgs.py`（完整 7,000 步 `gsplat` 训练脚本）
- **参数与指标清单 JSON**：
  - `outputs/SE-DGS_Portable_Demo/weights/se_dgs/se_dgs_weights_and_params.json`（7,018 B）
  - `outputs/SE-DGS_Portable_Demo/manifest.json`
- **前端展示与文档资产**：
  - `src/web/src/features/lab/SeDgsPro6000Section.tsx`（`/lab` 页面 Pro 6000 56 组全量消融交互图表与数据）
  - `docs/experiments/se-dgs-pro6000-ablation.md`（56 组 Pro 6000 + 6 组 T4 完整实验记录）
  - `docs/SE-DGS_对外演示与模型参数总览.md`（对外演示与参数总表）

---

### 3. 上游缓存先验与打包分发资产
- **DA3-BASE 缓存先验**（`outputs/da3-geometry-fusion-20261203/`）：
  - 包含 `coffee_room`、`koivu`、`selfcap_dual_height_28`、`selfcap_dual_height_45`、`selfcap_low_only_28`、`sim_corner`、`sim_r7` 的 `raw.npz` 与 `train-images.txt` 及 `summary.json`（供复现实验与离线支持图构建使用）。
- **便携演示与云端同步包**（`outputs/`）：
  - `outputs/SE-DGS_Portable_Demo/`（含 10 套可直接在 SuperSplat WebGL 渲染的 `.sog` 场景、6 套 `.ply` 资产、2 套 1m 小车初始化 `.ply`、`DA3-BASE` 权重及 Pro 6000 证据图件）
  - `outputs/SE-DGS_Portable_Demo_Full.zip`（约 517 MB，含 `DA3-BASE` 完整权重）
  - `outputs/SE-DGS_Portable_Demo_ShareLite.zip`（约 35.9 MB，轻量分享版）
  - `outputs/se-dgs-a100-pack.zip`（约 787 MB，云端实验打包资源）
