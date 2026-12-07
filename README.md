<div align="center">

<img src="docs/assets/hero-banner.svg" alt="行视棱境 — 面向具身智能体的主动视角规划与保边三维高斯重构系统" width="100%" />

<br />
<br />

[![Task](https://img.shields.io/badge/Task-Embodied_Active_Spatial_Vision-0f766e?style=flat-square)](docs/design/project-overview.md)
[![3D Representation](https://img.shields.io/badge/3D_Representation-SE--DGS_v1.5_%26_SOG-1d4ed8?style=flat-square)](docs/SE-DGS_对外演示与模型参数总览.md)
[![Dual Carriers](https://img.shields.io/badge/Carriers-6--DoF_Arm_%7C_STM32_Rover-7c3aed?style=flat-square)](docs/research/spatial-vision-research.md)
[![H200 Benchmark](https://img.shields.io/badge/Experiments-62_SE--DGS_%2B_91_H200-b45309?style=flat-square)](docs/experiments/se-dgs-pro6000-ablation.md)
[![Stack](https://img.shields.io/badge/Stack-Python_3.12_%C2%B7_FastAPI_%C2%B7_React_19_%C2%B7_Three.js-334155?style=flat-square)](docs/architecture/README.md)
[![Tests](https://img.shields.io/badge/CI_Gate-Vitest_%C2%B7_Mypy_%C2%B7_Pytest-15803d?style=flat-square)](.github/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-MIT-0284c7?style=flat-square)](LICENSE)

<h3>
  <a href="#-视觉实证展廊">视觉实证</a> ·
  <a href="#-核心技术壁垒与模型创新">核心创新</a> ·
  <a href="#-系统架构与工程收敛">系统架构</a> ·
  <a href="#-系统定量消融与实测基准">实验矩阵</a> ·
  <a href="#-五大收敛协同平台视图">平台视图</a> ·
  <a href="#-具身硬件载体与低成本落地">硬件落地</a> ·
  <a href="#-快速开始">快速开始</a> ·
  <a href="#-引用与文档导航">引用与文档</a>
</h3>

</div>

---

> [!IMPORTANT]
> **行视棱境**（代码仓库：`EmbodiedSplat`）是一套面向**具身智能体的全链路主动空间感知与结构证据驱动三维高斯（SE-DGS v1.5）重建平台**。针对传统被动采集与单目几何先验存在的**“遮挡盲区坍塌、单目深估计尺度/边界撕裂、弱纹理虚空伪影、大体积 PLY 难以端侧流式交付”**四大工程痛点，本项目打通 **「双载体运动学采集 → Embodied-NBV 主动视角规划 → DA3 保边几何净化与 SE-DGS v1.5（B1 SE-Gate 三态路由 + Opt A 自适应归一化 + B2 在线退火 + C DMOS 几何约束）→ 83.7× SOG 浏览器零插件实时漫游」** 闭环，依托 **62 项 SE-DGS GPU 消融实验（56 PRO 6000 + 6 T4）** 与 **91 项第一轮 NVIDIA H200 基准作业** 完成端到端验证，并支持消费级 **RTX 4060** 本地一键实跑。

---

## ✨ 项目精华速览（Highlights）

| 能力维度 | 核心突破 | 实测定量证据 |
| :--- | :--- | :--- |
| **🎯 主动视点补盲** | **Embodied-NBV** 不确定性体素决策器（融合盲区增益 + 擦边增益 + 30%–60% SfM 共视窗 − 运动代价） | 背面留出视角 PSNR 跃升 **+17.19 dB**（13.24 → **30.43 dB**）；16 视点机械臂表面召回达 **96.21%**、标贴召回 **99.81%**、运动代价反降 **10.3%** |
| **🔬 SE-DGS v1.5 结构证据驱动** | **B1 SE-Gate 三态路由**（`Corroborated` / `Unconfirmed` / `Rejected` + Opt A 自适应可见度归一化）+ **B2 在线退火** + **C DMOS 多步长几何损失** | **56 项 RTX PRO 6000 + 6 项 T4** 共 **62 项系统消融**验证收敛净度；本地 **RTX 4060** 8 帧 `.webp` 实拍端到端重建并输出 `se_gate_*.png` 诊断图谱与 `.sog`/`.glb` |
| **💎 保边几何净化与正则** | **DA3-BASE** 深度梯度断层剔除 + **RANSAC Umeyama Sim3** 外参无损注入 + **DN-Splatter** 几何监督 | 自建实拍 25 帧 400 步即获 **+3.70 dB**（19.73 → **23.43 dB**），Sim3 内点率 **91.95%**；H200 10 房 **9/10 房 PSNR 胜出**、Coffee Room Z-MAE **4.57 cm** |
| **⚡ 极轻流式交付** | **PlayCanvas SOG** 聚类量化封装 + 同源 **SuperSplat** WebGL 零插件查看器 | 226.1 MB PLY 压制至 **2.7 MB SOG**（最高 **83.7×** 压缩）；DL3DV-32 场景在 10 Mb/s 弱网下首帧仅 **2.58 s** |
| **🤖 极低成本实体落地** | 自研 **STM32F103C8T6** 双轮无刷直驱平衡小车 + 全景相机，配合 6-DoF 眼在手机械臂高保真仿真 | 实体采集硬件 BOM 仅 **¥688 起**（对比传统 ¥180,000 激光测绘方案成本降低 **99.62%**） |
| **🏗️ 收敛全栈工程底座** | **后端五层 DDD**（19 张 ORM 表，SQLite/PG 双模）+ **独立引擎层**（9 套配方路由）+ **前端四层关注点分离**（5 大收敛视图） | 清理旧版冗余页面、Legacy 接口与前端 Mock；全栈具备 Vitest、Vite Three.js 分包守卫、Mypy、Pytest 与 Unittest 完整校验闭环 |

---

## 🖼️ 视觉实证展廊

### 1. 主动视点规划（Embodied-NBV）实测：从背面坍塌到 +17.19 dB 高清重构

<table>
  <tr>
    <th width="50%">传统前视 9 机位采集（PSNR 13.24 dB · 背面严重坍塌）</th>
    <th width="50%">行视棱境 Embodied-NBV 24 机位主动环拍（PSNR 30.43 dB · +17.19 dB）</th>
  </tr>
  <tr>
    <td align="center">
      <img src="src/web/public/showcase-media/r7/comparison-front.webp" alt="前视 9 机位背面坍塌对比" width="100%" />
    </td>
    <td align="center">
      <img src="src/web/public/showcase-media/r7/comparison-orbit.webp" alt="Embodied-NBV 主动环拍高清还原" width="100%" />
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <sub>左：缺乏主动规划的前视采样在 172.5° 留出背面视角完全失真；右：Embodied-NBV 结合体素盲区与共视窗自动引导补拍后，背面 <code>R7</code> 标贴与几何棱角清晰还原（256 KB SOG 实时可交互）。</sub>
    </td>
  </tr>
</table>

### 2. 保边几何正则化对比：Reference vs 经典 3DGS (2023) vs DN-Splatter（H200 实测）

<table>
  <tr>
    <td align="center">
      <img src="src/web/public/lab-data/comparison-sim_corner-mixed16-same.webp" alt="sim_corner 双高度 16 帧 Reference vs 3DGS vs DN-Splatter" width="100%" />
      <br />
      <sub><b>双高度具身协同（sim_corner · mixed16）</b>：原始 3DGS 在 R7 标识边缘出现严重拉丝涂抹；引入深度/法向几何监督后边缘锐利如真，抬头视角 PSNR 跃升 <b>+12.59 dB</b>、深度 MAE 骤降 <b>-79%</b>。</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="src/web/public/lab-data/comparison-coffee_room-full-same.webp" alt="MuSHRoom Coffee Room 真实室内 Reference vs 3DGS vs DN-Splatter" width="100%" />
      <br />
      <sub><b>真实室内大空间（MuSHRoom · Coffee Room）</b>：对比左侧百叶窗与弱纹理墙面，DN-Splatter 显著消除原版 3DGS 浮尘重影，实测度量深度误差 Z-MAE 仅 <b>4.57 cm</b>（5 cm 命中率 <b>77.9%</b>）。</sub>
    </td>
  </tr>
</table>

### 3. 低成本实体具身载体实拍：STM32 无刷直驱平衡小车硬件平台

<table>
  <tr>
    <th width="34%">整机装配实拍（STM32 + OLED + MPU-6050）</th>
    <th width="34%">双轮无刷直驱与编码器底盘</th>
    <th width="32%">自研载板 PCB 布局设计</th>
  </tr>
  <tr>
    <td align="center"><img src="src/web/public/applications/rover-assembly.jpg" alt="STM32 平衡小车整机实拍" width="100%" /></td>
    <td align="center"><img src="src/web/public/applications/rover-drive.jpg" alt="无刷直驱电机与双轮底盘" width="100%" /></td>
    <td align="center"><img src="src/web/public/applications/rover-pcb.png" alt="STM32F103C8T6 载板 PCB" width="100%" /></td>
  </tr>
</table>

---

## 🧠 核心技术壁垒与模型创新

### 1. Embodied-NBV：面向具身约束的下一最优视角决策器
传统 NBV 算法往往忽略运动学可达性与 SfM 配准稳定性。我们在 [`src/workers/embodied_nbv.py`](src/workers/embodied_nbv.py) 中构建了联合三维体素占据场、边缘不确定性与相机共视约束的综合效用函数：

$$\text{Score}(v) = w_1 \cdot U_{\text{voxel}}(v) + w_2 \cdot E_{\text{edge}}(v) + w_3 \cdot S_{\text{sfm}}(v) - w_4 \cdot C_{\text{kin}}(q, v)$$

- **盲区增益 $U_{\text{voxel}}$ 与薄边增益 $E_{\text{edge}}$**：优先探索遮挡前沿体素与高几何曲率细边区域；
- **SfM 共视安全窗 $S_{\text{sfm}}$**：将相邻帧重叠率锁定在 **30%–60%** 黄金区间，避免位姿漂移或注册断裂；
- **载体运动学代价 $C_{\text{kin}}$**：分别针对 **6-DoF 眼在手机械臂（关节逆解与工作空间边界）** 与 **移动底盘（可通行驻停位与转向能耗）** 实时罚权。

| 实验布景 | 采集载体与策略（同为 16 视点） | 表面召回率 ↑ | 背面标贴召回 ↑ | 顶面覆盖率 ↑ | 运动总代价 ↓ |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `sim_corner` | 6-DoF 机械臂 · 等距基线 (`arm_fixed16`) | 92.95% | 94.33% | 82.33% | 10.04 |
| `sim_corner` | **6-DoF 机械臂 · Embodied-NBV (`arm_nbv16`)** | **96.21%** | **99.81%** | **93.37%** | **9.01 (-10.3%)** |
| `sim_corner` | 移动载体 · 纯低姿基线 (`rover_low16`) | 70.66% | 90.36% | 14.83% | 12.17 |
| `sim_corner` | **移动载体 · Embodied-NBV (`rover_nbv16`)** | **82.17%** | **94.14%** | **48.91%** | **10.57 (-13.1%)** |
| `sim_r7` | 6-DoF 机械臂 · 等距基线 (`arm_fixed16`) | 92.97% | 94.33% | 82.42% | 10.04 |
| `sim_r7` | **6-DoF 机械臂 · Embodied-NBV (`arm_nbv16`)** | **95.77%** | **98.30%** | **91.77%** | **8.77 (-12.6%)** |

---

### 2. 保边型 DA3 几何净化与 RANSAC Sim3 外参无损注入
纯 RGB 场景下 COLMAP 稀疏点云常因弱纹理过稀导致 3DGS 初始化发散，而直接引入单目深度大模型（DA3-BASE）又会在物体边界产生“深度断层飞点”。[`src/workers/da3_to_colmap_init.py`](src/workers/da3_to_colmap_init.py) 实现三阶段几何净化：

1. **深度梯度断层剔除 & 置信度门控**：剔除深度跳变处的拉丝飞点，仅保留高置信度几何表面；
2. **确定性 Cell-First 体素采样**：兼顾全局结构与局部强边缘锚点密度；
3. **外参无损 RANSAC Umeyama Sim3 注入**：严格保留 PyCOLMAP 标定的亚像素相机外参，仅将尺度对齐后的稠密锚点直接写入 `sparse/0/points3D.bin`，无缝反哺 Brush / Splatfacto / DN-Splatter。

| 消融方案（团队自建实拍 25 帧 · Brush 400 Steps） | 留出 PSNR (dB) ↑ | 留出 SSIM ↑ | 强边缘 MAE ↓ | 关键实证结论 |
| :--- | :---: | :---: | :---: | :--- |
| `A0` · 纯 COLMAP 稀疏初始化 | 19.73 | 0.8904 | 0.0434 | 稀疏锚点起步慢，边缘易出现毛刺 |
| **`A1` · DA3-BASE 稠密几何 Sim3 注入** | **23.43 (+3.70)** | **0.9207** | **0.0355 (-18.2%)** | 同步数下画质与强边缘保真度显著跃升 |
| `A2` · DA3 保边滤波净化（高洁净版） | 22.23 (+2.50) | 0.9146 | 0.0372 (-14.3%) | Sim3 内点率 **91.95%**、中位误差 **0.64%**，稳定增补 24,813 锚点 |

---

### 3. SE-DGS v1.5：结构证据驱动的混合先验三维高斯重建
在第一轮保边正则基础上，我们在 [`src/workers/da3_support_maps.py`](src/workers/da3_support_maps.py)、[`src/workers/da3_geometry_losses.py`](src/workers/da3_geometry_losses.py) 与 [`src/workers/se_dgs_pipeline.py`](src/workers/se_dgs_pipeline.py) 中提出 **SE-DGS v1.5（Structural-Evidence Driven 3DGS）**，通过 **62 项 GPU 消融实验（56 项 RTX PRO 6000 + 6 项 T4）** 系统验证与证伪收敛（详见 [`docs/experiments/se-dgs-pro6000-ablation.md`](docs/experiments/se-dgs-pro6000-ablation.md)）：

1. **B1 SE-Gate 三态路由 + Opt A 自适应可见度归一化**：结合冻结 `DA3-BASE` 先验、PyCOLMAP 多视角稀疏支撑与置信度门控，将像素划分进 **`Corroborated`（多视角共证高可信）**、**`Unconfirmed`（待收敛候选）** 与 **`Rejected`（断层/低置信剔除）** 三态；视角覆盖偏置时自动触发 Opt A 归一化（`vis_norm_triggered`），保障边界净度；
2. **B2 在线共演化退火（Online Co-Evolution Annealing）**：训练阶段按步数平滑退火几何先验权重，防止早期单目尺度偏差锁死后期高精度辐射场优化；
3. **C DMOS 几何正则（Metric Depth + Multi-Stride Ordinal + Edge-Normal Loss）**：联合度量深度对齐、多步长序数相对深度排序与边缘法向约束；通过 `se-dgs-gsplat-v1` 配方支持本地 **RTX 4060（8 GB）** 实跑，自动产出 `se_gate_*.png` 诊断面板、`.sog` 流式场与 `.glb` 稀疏点云资产。

---

### 4. 83.7× SOG 极轻流式交付与跨终端漫游
统一编排本地消费级 **RTX 4060 (8 GB)**（`se-dgs-gsplat-v1` / `brush-3dgs-local`）与云端 **NVIDIA H200** 集群（`3DGS / Splatfacto / DN-Splatter`），全线经 Z-up 坐标系扶正与 `SplatTransform` 压缩为 `.sog` 格式，嵌入同源 **SuperSplat** 查看器，实现**跨终端零插件 60+ FPS 实时漫游**。

---

### 5. 后端五层 DDD × 独立引擎层 × 前端四层关注点分离
平台明确区分“后端领域驱动设计（DDD）”与“前端四层关注点分离”的分层职责，采用**企业级一码双模架构**（`APP_PROFILE=local-demo` 满足本机开箱离线实跑，`APP_PROFILE=team-prod` 无缝切换至 PostgreSQL + 分布式 Pull-Mode GPU Worker）：
- **显存感知路由**：[`src/engines/registry.py`](src/engines/registry.py) 注册 9 套配方并声明 `min_vram_gb` 与技术描述，8 GB 消费级显卡与大显存云端集群自动按能力领单与续租，重型训练产物通过 [`SEDGSAdapter`](src/engines/adapters/se_dgs.py) 等适配器回流至平台统一展陈；
- **严格数据血缘（Provenance Lineage）**：每一帧素材、不可变冻结批次（`Revision`）、模型配方快照与评测报告均通过 SHA-256 哈希与 **19 张 ORM 数据表** 全链路可追溯。

---

## 🏛️ 系统架构与工程收敛

<div align="center">
  <img src="docs/assets/pipeline-overview.svg" alt="行视棱境端到端闭环系统架构图" width="100%" />
</div>

<details>
<summary><b>📐 展开查看软件分层架构图（前端 4 层关注点分离 × 后端 5 层 DDD × 独立引擎层 × Pull Worker）</b></summary>

```mermaid
flowchart TB
    subgraph WEB["前端 4 层关注点分离 · React 19 + TS + Three.js + SuperSplat"]
        UI["5 大收敛视图 (/ · /studio · /lab · /showcase · /applications)<br/>内置模型配方抽屉与 8 帧实拍一键导入"]
        STATE["TanStack Query v5 + Zustand + Typed API Client"]
        E3D["独立懒加载 3D 渲染引擎 (engine3d/)<br/>VirtualCameraCanvas · PointCloudViewer · SuperSplatFrame"]
    end

    subgraph API["统一 v2 后端 5 层 DDD · FastAPI + Alembic (SQLite / PostgreSQL)"]
        HTTP["interfaces/http/v1<br/>统一 Envelope 契约 + Origin/Cookie 安全防护"]
        APP["application Services<br/>Auth · Scene · Revision · SimNBV · Job · Benchmark · Showcase · ApplicationHub"]
        INFRA["infrastructure<br/>SQLite / PostgreSQL 双兼容仓储 (19 ORM 表) + LocalFS 对象存储"]
    end

    subgraph COMPUTE["显存解耦算力平面 · Engines & Pull-Mode Worker"]
        REG["src/engines<br/>ModelRegistry (9 套配方) · SEDGSAdapter · VRAM 能力路由"]
        WAG["src/worker_agent<br/>心跳 · 租约续期 · SHA-256 产物上传"]
        WRK["src/workers 核心算法引擎<br/>Embodied-NBV · DA3-BASE + B1 SE-Gate · B2+C DMOS · PyCOLMAP · Brush/PyTorch CUDA · SOG"]
    end

    UI --> STATE --> HTTP --> APP --> INFRA
    UI --> E3D
    APP -.->|任务队列与状态机| WAG
    WAG --> REG --> WRK
```

</details>

### 工程分层职责与收敛架构

| 代码层级 | 目录路径 | 核心职责与收敛说明 |
| :--- | :--- | :--- |
| **前端交互与 3D 引擎** | [`src/web/src/`](src/web/src/) | **4 层关注点分离**：`app/`+`atelier/`（5 路由外壳）、`pages/`+`features/`+`shared/`（业务视图）、`services/api/`+`stores/`（接口与状态）、`engine3d/`（隔离全部 Three.js / SuperSplat 懒加载模块） |
| **统一双模后端平台** | [`src/backend/`](src/backend/) | **5 层 DDD**：`interfaces/http/v1` → `schemas` → `application` → `domain` → `infrastructure`（19 张 ORM 表、4 轮 Alembic 迁移、鉴权与全业务 API） |
| **模型抽象与能力路由** | [`src/engines/`](src/engines/) | 零 Web 依赖引擎注册表（9 套 `RecipeSpec`）、`SEDGSAdapter` / `MockEngineAdapter` 适配器与 `min_vram_gb` 分级调度 |
| **核心视觉算法 Worker** | [`src/workers/`](src/workers/) | SE-DGS v1.5（`da3_support_maps` / `da3_geometry_losses` / `se_dgs_pipeline` / `se_dgs_torch_engine`）、Embodied-NBV、PyCOLMAP、SOG 打包与留出评测 |
| **Pull-Mode 算力代理** | [`src/worker_agent/`](src/worker_agent/) | 异构算力节点注册、心跳续租、断点幂等领单、SHA-256 校验与日志流上传守护进程 |
| **自动化测试门禁套件** | [`tests/`](tests/) + `src/web` | Vitest 前端组件单测、Vite/Three.js 懒加载分包守卫、Mypy 后端引擎静态检查、Pytest（单测/集成/E2E）与算法 `unittest` |
| **架构与实验文档** | [`docs/`](docs/) | PRD / ADR / HLD / DB / API / M0–M4 验收 / SE-DGS PRO 6000+T4 消融报告与 H200 基准实测 |

---

## 📊 系统定量消融与实测基准

### 1. NVIDIA H200 第一轮系统实验矩阵（91/91 独立作业 · 295 评测切片）

在 **10 个 MuSHRoom 真实室内房间** 与 **2 个双高度仿真布景**（`sim_r7`、`sim_corner`）上完成 7 个阶段共 **91 项独立正式作业**（横向对比 `3DGS 2023`、`Splatfacto`、`DN-Splatter` 及深度/法向/位姿扰动消融），确立四项指导具身视觉系统的核心定量规律：

| 研究维度 | 核心定量实测发现 | 对系统架构的直接指导 |
| :--- | :--- | :--- |
| **1. 视角覆盖杠杆**<br>（Coverage · 4 开发房） | 同样 **16 帧**预算，将连续帧 `contiguous16` 优化为分散帧 `spread16` 即可带来 **+2.57 ~ +2.58 dB** PSNR 与 **+23.9 ~ 27.3 pp** 深度覆盖提升，是单纯更换重建算法收益的 **2.9×** | 证明 **Embodied-NBV 主动视角规划** 是有限采集预算下的最高收益杠杆 |
| **2. 双高度具身协同**<br>（Height · `sim_corner`） | 全低姿 `low16` 下抬头测试集仅 **15.90 dB**（zMAE 0.513 m）；切换双高度交替 `mixed16`（同 16 帧）后整体飙升 **+6.29 dB → 29.34 dB**，抬头测试集跃升 **+12.59 dB**，深度 MAE 骤降 **-79%**（`0.294 → 0.062 m`） | 证实**双高度/俯仰具身规划与几何正则化**存在显著超加性协同效应 |
| **3. 跨房间稀疏泛化**<br>（Confirmation · 10 房 `spread16`） | 含 6 个独立盲测确认房间的 10 房实测中，DN-Splatter 在 **9/10 房 PSNR 胜出**（均值 **+0.94 ± 0.68 dB**）、**10/10 房 SSIM 提升（+0.059）**、**10/10 房深度误差下降（-0.333 m）** | 锁定几何先验正则化作为稀疏具身重建主力，并支持与 `Splatfacto`（162 MB vs 3DGS 1,051 MB）按需切换 |
| **4. 位姿误差敏感性**<br>（Pose · `0.8° / 8 mm` 扰动） | 关闭位姿精修时，微小 `0.8°` 旋转或 `8 mm` 平移噪声即可导致 3DGS 与 DN 双双暴跌 **-4.6 ~ -8.6 dB** | 强制锁定 **30%–60% SfM 共视安全窗 + `SO3xR3` 位姿联合优化** 为标准管线约束 |

### 2. 公开展厅 6 套真实训练 3DGS / 点云藏品总览（均已内嵌可实时交互）

| 编号 | 真实资产名称 | 算力与算法管线 | 高斯数 | PLY → SOG 体积（压缩比） | 留出 PSNR / SSIM | 核心几何指标 |
| :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| **EX-01** | MuSHRoom · Coffee Room | H200 · DN-Splatter (30K) | 216,000 | 226.1 MB → **2.7 MB (83.7×)** | 22.24 dB / 0.7982 | Z-MAE **4.57 cm**（5cm 命中 77.9%） |
| **EX-02** | MuSHRoom · Coffee Room | H200 · Splatfacto (30K) | 156,000 | 154.6 MB → **2.0 MB (77.3×)** | **22.60 dB / 0.7997** | 强边缘 MAE **0.0584**（纹理锐度最优） |
| **EX-03** | MuSHRoom · Koivu | H200 · DN-RGB (`spread16`) | 779,000 | 235.3 MB → **9.6 MB (24.5×)** | 20.53 dB / 0.7385 | 16 稀疏大空间跨高度泛化基准 |
| **EX-04** | DL3DV-32 公开真实室内 | RTX 4060 · DA3-Sim3-Brush (8K) | 141,300 | 31.8 MB → **2.56 MB (12.4×)** | **26.80 dB / 0.8850** | COLMAP **32/32** 全注册 · 首帧 **2.58 s** |
| **EX-05** | 团队自建实拍物（25 帧） | RTX 4060 · 模糊门控+DA3+Brush | 33,019 | 7.6 MB → **440.7 KB (17.6×)** | 22.30 dB / **0.9195** | Sim3 内点率 **91.95%**（误差 **0.64%**） |
| **EX-06** | R7 具身主动环拍样件 | Embodied-NBV + RGB-D + 3DGS | 17,534 | 2.5 MB → **256 KB (10.0×)** | **30.43 dB / 0.9420** | 相对前视背面增益 **+17.19 dB** |

<details>
<summary><b>⚡ 展开查看消费级本机 RTX 4060 Laptop (8 GB) 推理与端到端实测耗时</b></summary>

- **DA3-BASE 多视角点云推理导出 GLB**：1 图 **0.16 s** / 4 图 **0.45 s** / 8 图 **0.81 s** / 16 图 **1.65 s**（中位耗时）；
- **公开 DL3DV-32 全链路重建与流式加载**：32/32 全部注册，24.55 MiB PLY → 1.89 MiB SOG，10 Mb/s 限速 gzip 首帧中位 **2.58 s**；
- **仿真多布局闭环联调**：24 机位布局 A 的 DA3 融合端到端 **15.63 s**（20 万点 GLB），Brush 8,000 步重建端到端 **243.66 s**（44,885 高斯、**779 KB SOG**），支持多布局隔离回看。详见 [公开样例实测](docs/experiments/public-sample-benchmark.md) 与 [仿真联调记录](docs/experiments/sim-scan-demo.md)。

</details>

---

## 🖥️ 五大收敛协同平台视图

清理旧版冗余壳层与前端 Mock 后，工作台统一收敛为 `AtelierLayout` 下的 **5 大核心协同视图**（原 `/platform`、`/benchmarks`、`/models` 已收敛并在路由层保留重定向兼容）：

| 路由 | 视图名称 | 核心交互与实跑闭环能力 |
| :---: | :--- | :--- |
| `/` | **首页 · SE-DGS 与光场总览** | 基于真实点云驱动的粒子舞台，串联 **SE-DGS v1.5 + Embodied-NBV** 核心指标与 5 大协同视图入口 |
| `/studio` | **空间仿真与重建工作台** | 4 步引导式建图（支持 **8 帧实拍一键导入**、不可变批次冻结、**9 套显存感知模型配方抽屉**、`se-dgs-gsplat-v1` GPU 实跑、SE-Gate 三态比例与诊断面板检视、`SuperSplat` `.sog` 漫游）、双载体 3D 仿真与 NBV 体素评估 |
| `/lab` | **SE-DGS v1.5 × H200 实证实验台** | 展示 **56 PRO 6000 + 6 T4** SE-DGS 消融图谱并联动后端实测基准接口（卷帘对比图版、对比矩阵与 **LaTeX / CSV / JSON** 一键导出） |
| `/showcase` | **多维视觉与 SE-Gate 公开展厅** | 免登录访问，内置 `se-dgs-v15` 前沿展项、**SE-Gate 诊断面板与真实 `.glb` 稀疏点云交互展台**、以及 `.sog` 场景展馆与工作台一键克隆 |
| `/applications` | **行业应用与成本估算中心** | 覆盖校园巡检、文博数字孪生、机房运维等落地场景，内置硬件 BOM 清单、传统方案成本对比与可交互部署估算器 |

---

## 🤖 具身硬件载体与低成本落地

依托团队已获**中国机器人及人工智能大赛国家级奖项**的实体底盘工程基础，构建**“低成本实体小车 + 高保真 6-DoF 机械臂仿真”**双载体协同路线：

| 硬件部署档位 | 核心配置组成 | 预估硬件 BOM | 对比传统测绘方案（¥180K） | 适用场景 |
| :--- | :--- | :---: | :---: | :--- |
| **教学/科研入门档** | STM32F103C8T6 载板 + 双无刷直驱电机 + MPU-6050 + SJCAM C100+ 相机 | **¥688** | **降本 99.62%** | 校园走廊巡检、实验室桌面/房间重建 |
| **标准巡检档** | 升级 3D 打印减震云台 + 大容量 3S 锂电 + 无线图传回传 | **¥988** | **降本 99.45%** | 智慧楼宇巡检、小型文博展柜建档 |
| **全景高速采集档** | 搭载独立 360° 全景运动相机 + 多停位轨迹记录 | **¥1,380** | **降本 99.23%** | 大尺度室内展厅、机房管廊三维数字孪生 |
| **纯视觉仿真工位** | 6-DoF 眼在手协作机械臂解析逆解 + URDF/GLB 加载 | **¥0（纯软件）** | **零硬件门槛** | NBV 算法验证、遮挡压测与稀疏视角消融 |

---

## 🚀 快速开始

### 环境要求
- **Python 3.12+** · **Node.js 22.12+** · **FFmpeg**（用于 MP4 抽帧导入）

### 1. 一键启动行视棱境全栈工作台（推荐 · 开箱即用）

Windows PowerShell 下执行一键脚本，自动初始化本地 SQLite、Mock/GPU Worker 并拉起 `http://127.0.0.1:8000/`（内置一键演示登录，免配置数据库）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1 -WithMockWorker
```

如需手动安装依赖与编译前端：

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r src/backend/requirements.txt
npm --prefix src/web ci
npm --prefix src/web run build
.\.venv\Scripts\python.exe -m uvicorn src.backend.main:create_app --factory --host 127.0.0.1 --port 8000
```

### 2. 独立复现保边 DA3 净化与 Sim3 注入管线

```powershell
# 将 DA3 raw.npz 经深度梯度断层剔除与 RANSAC Sim3 对齐无损注入 COLMAP sparse/0
.\.venv\Scripts\python.exe -m src.workers.da3_to_colmap_init `
  --base-registration-dir .\data\registered `
  --raw-npz .\data\point-multi\raw.npz `
  --train-images-list .\data\train_images.txt `
  --holdout-list .\data\holdout.txt `
  --output-registration-dir .\data\registered-purified `
  --mode edge-preserving --target-points 25000
```

### 3. 运行全栈质量门禁与自动化测试

```powershell
# 前端 Vitest 单元测试 + TypeScript 检查 + 生产打包 + Three.js 懒加载体积校验
npm --prefix src/web run test
npm --prefix src/web run build

# 后端类型检查 + 全套单元 / 集成 / 功能 / E2E 测试 + 核心算法 unittest
.\.venv\Scripts\python.exe -m mypy src/backend src/engines src/worker_agent
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\python.exe -m unittest tests/test_embodied_nbv.py tests/test_da3_to_colmap_init.py tests/test_splat_registration.py tests/test_worker_reporting.py tests/test_workflow.py -v
```

### 匿名源码导出

在仓库根目录用 PowerShell 7 导出已提交的版本。校验通过后，命令会输出可用于 RAR 打包的源码目录。

```powershell
pwsh -NoProfile -File scripts/export-anonymous-submission.ps1
```

---

## 🗺️ 演进路线图（Roadmap）

- [x] **M0–M4 核心平台收敛**：统一双模 FastAPI 5 层 DDD 后端、`ModelRegistry` 9 套配方路由、Pull-Mode GPU Worker、`AtelierLayout` 五大收敛前端视图（零前端 Mock）
- [x] **SE-DGS v1.5 模型创新与消融闭环**：B1 SE-Gate 三态路由 + Opt A 自适应归一化 + B2 在线退火 + C DMOS 几何约束，完成 **56 PRO 6000 + 6 T4** 共 62 项消融并在本地 RTX 4060 实跑导出 `.sog` / `.glb` / `se_gate_*.png`
- [x] **Round 1 H200 系统消融矩阵**：完成 12 个场景 91/91 独立作业（295 评测切片）并沉淀为在线实验台与论文三线表生成器
- [x] **DA3 保边净化与双载体 Embodied-NBV 验证**：完成自建实拍物 25 帧 +3.70 dB 实测与 R7 样件 +17.19 dB 主动补盲验证
- [ ] **实体小车全景实采闭环**：完成独立全景相机云台联调与大尺度校园实景自动成图交付
- [ ] **下一代 4DGS & 流形网格拓展**：面向具身操作记录的动态 4D 高斯与可碰撞物理网格（2DGS/TSDF）Sim2Real 导出

---

## 📚 引用与文档导航

### 文档索引

| 分类 | 核心文档 |
| :--- | :--- |
| **架构与工程契约** | [架构中心](docs/architecture/README.md) · [业务需求 PRD](docs/architecture/00-PRD-业务需求与边界说明书.md) · [技术决策 ADR](docs/architecture/01-ADR-技术选型决策记录.md) · [分层架构 HLD](docs/architecture/02-HLD-系统分层架构设计.md) · [数据模型与状态机](docs/architecture/03-DB-数据模型与状态机设计.md) · [API 规范](docs/architecture/04-API-接口与响应规范.md) · [引擎协议](docs/architecture/05-MODEL-模型引擎与Worker协议.md) |
| **顶层设计与运维** | [项目总览](docs/design/project-overview.md) · [执行方案](docs/design/execution-plan.md) · [视觉模块规范](docs/design/visual-module-spec.md) · [云端试跑手册](docs/design/cloud-pilot.md) · [版本变更记录](CHANGELOG.md) · [贡献指南](CONTRIBUTING.md) |
| **实验与实证报告** | [SE-DGS 对外演示与参数总览](docs/SE-DGS_对外演示与模型参数总览.md) · [SE-DGS PRO 6000/T4 消融分析](docs/experiments/se-dgs-pro6000-ablation.md) · [PRO 6000 训练资产总览](docs/experiments/se-dgs-pro6000-assets-summary.md) · [冻结参数 JSON](docs/experiments/se_dgs_pro6000_params.json) · [公开样例实测](docs/experiments/public-sample-benchmark.md) · [仿真扫描验收](docs/experiments/sim-scan-demo.md) · [本机 GPU 联调](docs/experiments/workbench-gpu-smoke.md) |
| **源码与竞赛参考** | [源码布局说明](src/README.md) · [数据目录约定](data/README.md) · [具身双载体视觉调研](docs/research/spatial-vision-research.md) · [4C 国奖作品调研](docs/research/4c-award-review.md) · [参赛与交付清单](docs/competition/submission-checklist.md) |

### 学术引用（BibTeX）

如果本项目的设计思想、实验基准或代码对您的研究或工程有所帮助，欢迎点击仓库右侧 **Cite this repository** 或按如下方式引用：

```bibtex
@software{xingshi_lingjing_embodiedsplat_2026,
  title   = {行视棱境 (EmbodiedSplat): Active Viewpoint Planning and Edge-Preserving 3DGS Reconstruction System for Embodied Agents},
  author  = {EmbodiedSplat Contributors},
  year    = {2026},
  version = {2.0.0},
  url     = {https://github.com/Azure-d-source/EmbodiedSplat}
}
```

---

## 🤝 开源许可与致谢

本项目基于 [MIT License](LICENSE) 开源。特别致谢 [3D Gaussian Splatting](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/)、[Depth Anything V3](https://huggingface.co/depth-anything/DA3-BASE)、[DN-Splatter](https://github.com/maturk/dn-splatter)、[Nerfstudio / Splatfacto](https://docs.nerf.studio/)、[COLMAP / PyCOLMAP](https://colmap.github.io/)、[Brush](https://github.com/ArthurBrussee/brush) 以及 [PlayCanvas SuperSplat & SplatTransform](https://developer.playcanvas.com/user-manual/supersplat/viewer/) 等开源社区先驱工作。
