# EmbodiedSplat · 具身视界

**双载体具身智能主动空间感知与高保真 3DGS 重建平台（六轴眼在手机械臂 / 仿生蛇形仿真）**

*Active Embodied Spatial Vision & Edge-Aware 3DGS Platform for Dual-Carrier Robotics (6-DoF Eye-in-Hand Arm & Bionic Snake)*

![Embodied Vision](https://img.shields.io/badge/Task-Embodied_Active_Spatial_Vision-0f766e)
![3DGS](https://img.shields.io/badge/3D_Representation-Edge--Aware_3DGS_%26_SOG-1d4ed8)
![Dual Carrier](https://img.shields.io/badge/Sim_Carriers-6--DoF_Arm_%7C_Bionic_Snake-7c3aed)
![Stack](https://img.shields.io/badge/Stack-Python_3.12_%7C_PyTorch_%7C_React_19_%7C_Three.js-334155)
![Benchmark](https://img.shields.io/badge/Cloud_Benchmark-H200_91%2F91_Completed-b45309)

**EmbodiedSplat（具身视界）** 面向**具身智能体的空间主动感知与高保真三维重建**，打通 **「载体运动学仿真采集 → Active Embodied-NBV 下一最优视角规划 → 保边几何先验净化与 Sim3 初始化 → Edge-Aware 3DGS 重建 → 浏览器端 SOG 轻量实时漫游」** 闭环链路。

系统在统一工作台内原生支持**双载体具身仿真**（**六轴眼在手机械臂 6-DoF Eye-in-Hand Arm** 与 **0.18 m ↔ 0.36 m 低姿/抬头双高度仿生蛇形载体**），同时兼容**公开真实数据集**与**直接 MP4 视频抽帧 / 多视角照片导入**。展示端通过 **`仿真·具身主动采集`**、**`实拍·赛前预制`**、**`实拍·现场云端重建`** 三类来源标签严格区分野真值与实拍重建，实现可追溯、可量化、可在线交互的具身空间视觉验证。

---

## 闭环系统架构

```mermaid
flowchart LR
    subgraph Dual["1. 具身采集与多源输入"]
        ARM["6-DoF 眼在手机械臂<br/>low / mid / overhead IK"]
        SNAKE["仿生蛇形载体<br/>0.18m 低姿 ↔ 0.36m 抬头"]
        REAL["公开 RGB-D / 自采视频与照片"]
    end

    subgraph NBV["2. 具身主动视觉规划"]
        VOX["3D 体素占据 & 擦边不确定性场"]
        PLAN["Embodied-NBV 决策器<br/>盲区增益 + 薄边增益 + SfM 共视窗 - 运动代价"]
    end

    subgraph GEO["3. 几何净化与三维重建"]
        DA3["DA3-BASE 几何推理<br/>深度断层剔除 + 多视一致性 + Cell-First 采样"]
        SIM3["RANSAC Sim3 对齐注入 sparse/0"]
        GS["本地 Brush v0.3.0 / 云端 H200<br/>3DGS · Splatfacto · Edge-Aware DN"]
    end

    subgraph STUDIO["4. 空间视觉工作台交付"]
        PC["三层分色对比点云 GLB"]
        SOG["PlayCanvas SOG 轻量漫游"]
    end

    ARM --> VOX
    SNAKE --> VOX
    VOX --> PLAN -->|下一步机位与关节轨迹| ARM
    VOX --> PLAN -->|下一步低姿/抬头指令| SNAKE
    ARM --> DA3
    SNAKE --> DA3
    REAL --> DA3
    DA3 --> SIM3 --> GS
    DA3 --> PC
    GS --> SOG
```

---

## 核心具身视觉模块

| 模块 | 核心机制与解决的痛点 | 对应源码 |
| --- | --- | --- |
| **双载体 Embodied-NBV 引擎** | 为 **6-DoF 眼在手机械臂**（解析逆运动学 `solve_6dof_arm_ik`、加权关节运动代价）与 **仿生蛇形载体**（`0.18 m` 贴地穿行 / `0.36 m` 原地抬头）提供统一体素不确定性场与视角规划器，强制约束 **30%–60% SfM 共视安全窗**，防止稀疏补拍导致 COLMAP 断链 | [`src/workers/embodied_nbv.py`](src/workers/embodied_nbv.py) |
| **保边型 DA3 几何净化与 Sim3 注入** | 解决纯 RGB 稀疏点云过稀导致的 3DGS 拉丝与漂浮伪影：结合梯度断层剔除、置信度门控与确定性体素采样，通过 RANSAC Umeyama **Sim3 对齐**直接注入 COLMAP `sparse/0/points3D.bin`，**不改外参、无缝反哺 Brush / 3DGS** | [`src/workers/da3_to_colmap_init.py`](src/workers/da3_to_colmap_init.py) |
| **多视角点云与 3DGS 重建执行器** | 统一编排 DA3-BASE（支持 `--with-raw` 导出原始深度/置信度/外参）、PyCOLMAP 4.2.1 增量配准、Brush v0.3.0 训练与 SplatTransform 3.12.0 SOG 压缩，以及固定留出视角的 PSNR / SSIM / 强边缘 MAE 自动评测 | [`src/workers/point_cloud.py`](src/workers/point_cloud.py)<br>[`src/workers/reconstruct_gaussians.py`](src/workers/reconstruct_gaussians.py)<br>[`src/workers/evaluate_renderings.py`](src/workers/evaluate_renderings.py) |
| **空间视觉工作台与团队平台** | React 19 + Three.js + SuperSplat 同源网页工作台，支持多批次照片去重、有序冻结、仿真多布局回看、点云/3DGS 切换及 Cloudflare Tunnel 安全内测 | [`src/web/`](src/web/) · [`src/api/platform/`](src/api/platform/) · [`src/web/scan-demo/`](src/web/scan-demo/) |

---

## 实测基准与 H200 研究进展

### 1. 本机 RTX 4060 Laptop（8 GB）基线实测

- **DA3-BASE 多视角点云推理**：1 / 4 / 8 / 16 图处理并导出 GLB 的中位耗时分别为 **0.16 s / 0.45 s / 0.81 s / 1.65 s**。
- **公开 DL3DV-32 全链路重建与 SOG 压缩**：32 张照片 **32/32 全部注册**，高斯资产从 **24.55 MiB PLY 压缩至 1.89 MiB SOG**；在 10 Mb/s 限速与 gzip 下三次首帧中位耗时 **2.58 s**；8,000 步展品阶段资产含 **141,300 个高斯**、体积 **2.50 MiB SOG**。
- **仿真多布局闭环联调**：24 机位布局 A 的 DA3 融合端到端 **15.63 s**（20 万点 GLB），Brush 8,000 步重建端到端 **243.66 s**（44,885 个高斯、**779 KB SOG**），切换移动后布局 B 能独立回看各批次原图、点云与 3DGS。 [完整本机基准](docs/experiments/public-sample-benchmark.md) · [仿真联调记录](docs/experiments/sim-scan-demo.md)

### 2. H200 第一轮系统实验矩阵（91/91 作业完成）

第一轮在 10 个 MuSHRoom 真实室内房间与 2 个双高度仿真布景（`sim_r7`、`sim_corner`）上完成 7 个阶段共 **91 项独立正式作业**（`3DGS 2023`、`Splatfacto`、`DN-Splatter` 及深度/法向机制消融），揭示了面向具身视觉的关键定量规律：

| 实验维度 | 核心实测发现 | 对算法与 Round 2 的直接指导 |
| --- | --- | --- |
| **视角覆盖杠杆**<br>（Coverage, 4 开发房） | 同样 **16 张**输入，将连续帧 `contiguous16` 改为分散帧 `spread16` 即可带来 **+2.57~2.58 dB** PSNR 与 **+23.9~27.3 pp** 深度覆盖提升，是单纯更换重建算法收益的 **2.9×** | 论证 **Embodied-NBV 主动选视角** 在有限采集预算下的最高杠杆率 |
| **双高度具身协同**<br>（Height, `sim_corner`） | 全低姿 `low16` 下 DN 在抬头测试集仅 **15.90 dB**（zMAE 0.513 m）；引入双高度交替 `mixed16`（同 16 帧）后，整体暴涨 **+6.29 dB → 29.34 dB**，抬头测试集跃升 **+12.59 dB**，深度 MAE 骤降 **-79%**（`0.294 → 0.062 m`） | 证明**双高度运动规划与几何正则化**存在显著超加性协同 |
| **跨房间稀疏泛化**<br>（Confirmation, 10 房 `spread16`） | 在包括 6 个独立确认房间在内的 10 个真实房间上，DN 在 **9/10 房 PSNR 胜出**（均值 **+0.94 ± 0.68 dB**，验证 6 房 **+0.97 dB**）、**10/10 房 SSIM 提升（+0.059）**、**10/10 房 zMAE 下降（-0.333 m）** | 验证几何监督在稀疏视角下的跨场景稳健性，同时定位到稠密场景下 `Splatfacto` 更紧凑清晰（`162 MB` vs 3DGS `1,051 MB`） |
| **位姿误差敏感性**<br>（Pose, `0.8° / 8 mm` 扰动） | 关闭位姿精修时，微小的 0.8° 旋转或 8 mm 平移噪声即导致 3DGS 与 DN 双双暴跌 **-4.6 ~ -8.6 dB** | 锁定 **SfM 共视安全窗（30%–60%）+ `SO3xR3` 位姿联合优化** 为 Round 2 必选项 |

> 注：第一轮已通过代码级诊断排查出 `koivu/spread16/dn-rgb` 异常传参问题及 `dn_model.py` 训练步内冗余评估耗时瓶颈，第二轮升级方案已在 [视觉精细化训练与验收](docs/experiments/visual-quality-plan.md) 与 [云端试跑手册](docs/design/cloud-pilot.md) 中同步收口。

---

## 仓库目录结构

```text
.
├── README.md                              # 项目总览与基准成果
├── docs/
│   ├── design/                            # 架构、执行方案、视觉模块规范、云端试跑手册
│   ├── experiments/                       # 本机基准、仿真联调、视觉精细化与验收计划
│   ├── research/                          # 具身双载体空间视觉调研、4C 竞赛案例调研
│   └── competition/                       # 赛事交付与合规核对清单
├── src/
│   ├── workers/                           # Embodied-NBV、DA3 保边净化 Sim3 注入、点云、3DGS、评测
│   ├── api/                               # FastAPI 历史原型与 PostgreSQL 团队正式平台（含 MP4 导入）
│   ├── web/                               # React 19 + TypeScript + Three.js + SuperSplat 工作台
│   │   └── scan-demo/                     # 独立可打包的本地仿真扫描演示台
│   └── edge/                              # 具身采集终端接入阶段占位
└── tests/                                 # 后端、Worker、DA3 净化初始化与 Embodied-NBV 单元测试
```

---

## 快速开始

### 1. 启动空间视觉工作台（正式 PostgreSQL 平台 / 历史 SQLite 原型）

开发环境要求 **Python 3.12+**、**Node.js 22.12+** 与 **FFmpeg**（用于直接 MP4 导入）。答辩与团队内测请使用唯一正式入口 `src.api.platform.app:create_app`，建库、迁移、演示账号与 MP4 导入配置见 [团队工作台部署手册](src/api/platform/README.md#启动与数据库迁移)；历史 SQLite 原型及 GPU Worker 环境变量见 [源码运行说明](src/README.md)。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r src/api/requirements.txt
npm --prefix src/web ci
npm --prefix src/web run build
.\.venv\Scripts\python.exe -m uvicorn src.api.main:create_app --factory --host 127.0.0.1 --port 8000
```

### 2. 运行保边 DA3 初始化与测试套件

```powershell
# 运行包含 Embodied-NBV 与 DA3 保边净化在内的全部单元测试
.\.venv\Scripts\python.exe -m pip install -r tests/requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -v

# 将 DA3 raw.npz 净化并 Sim3 对齐注入现有 COLMAP sparse/0 目录
python -m src.workers.da3_to_colmap_init `
  --base-registration-dir .\data\registered `
  --raw-npz .\data\point-multi\raw.npz `
  --train-images-list .\data\train_images.txt `
  --holdout-list .\data\holdout.txt `
  --output-registration-dir .\data\registered-purified `
  --mode edge-preserving --target-points 25000
```

### 匿名源码导出

在仓库根目录用 PowerShell 7 导出已提交的版本。校验通过后，命令会输出可用于 RAR 打包的源码目录。

```powershell
pwsh -NoProfile -File scripts/export-anonymous-submission.ps1
```

---

## 项目文档索引

- **顶层设计与工程文档**：[项目总览](docs/design/project-overview.md) · [系统架构](docs/design/platform-architecture.md) · [执行方案](docs/design/execution-plan.md) · [实施指南](docs/design/implementation-guide.md) · [视觉模块规范](docs/design/visual-module-spec.md) · [云端试跑手册](docs/design/cloud-pilot.md)
- **源码与接口文档**：[源码布局与视觉作业说明](src/README.md) · [PostgreSQL 团队平台说明](src/api/platform/README.md) · [数据目录约定](data/README.md)
- **实验与验证文档**：[公开样例实测](docs/experiments/public-sample-benchmark.md) · [仿真扫描验收](docs/experiments/sim-scan-demo.md) · [P3 本机 GPU 联调](docs/experiments/workbench-gpu-smoke.md) · [视觉精细化训练与验收](docs/experiments/visual-quality-plan.md)
- **调研与竞赛材料**：[具身双载体空间视觉调研](docs/research/spatial-vision-research.md) · [4C 国奖作品调研](docs/research/4c-award-review.md) · [参赛与交付清单](docs/competition/submission-checklist.md)
