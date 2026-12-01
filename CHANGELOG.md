# 版本变更记录（Changelog）

本文档记录 **行视棱境（EmbodiedSplat）** 从早期算法原型到企业级 v2.0 双模空间视觉平台的完整演进里程碑。

---

## [2.0.0] - 2026-12-01 · 正式定名与全栈平台升级

### ✨ 重大升级与新特性
- **品牌正式定名**：全项目统一升级为 **《行视棱境》——面向具身智能体的主动视角规划与保边三维高斯重构系统**，同步升级 GitHub 仓库首页视觉体系、SVG 架构图、视觉对比画廊、学术引用（`CITATION.cff`）与 CI 自动化门禁。
- **六大旗舰交互视图全面落地**：
  - 首页（`/`）：56,000 粒子真实 DL3DV 点云交互式 WebGL 光场舞台与三形态变形控制。
  - 系统平台（`/platform`）：7 大联控工位（6-DoF 机械臂逆解扫描、STM32 平衡小车全景环拍、三路多机位标定点云、影像 3DGS 重现、卷帘消融精比、NBV 球面热力矩阵、H200 实景展廊）。
  - 科研资产工作台（`/lab`）：接入 91 项 H200 作业与 295 评测切片、视觉暗室对比板及论文标准 LaTeX 三线表 / CSV / JSON 一键导出。
  - 空间仿真工作台（`/studio`）：双载体仿真、体素占据与遮挡压测、4 步引导式重建流水线与 `transforms.json` 导出。
  - 行业应用与成本估算中心（`/applications`）：5 大行业落地场景、STM32 实体小车 BOM 与交互式部署成本估算器。
  - 多维视觉公开展厅（`/showcase`）：6 套真实训练 SOG/GLB 藏品（EX-01 ~ EX-06）、6 种三维视觉模态科普与 11 项顶会前沿技术谱系展墙。
- **行业应用域扩展**：新增 `application_plans` 数据库迁移（`20261201_04`）、行业场景目录与部署规划全套 CRUD API 及 E2E 测试。

---

## [1.5.0] - 2026-11-30 · 统一 v2 架构（M0–M4 里程碑验收）

### 🏗️ 架构重构
- **五层 DDD 统一双模后端（`src/backend/`）**：完整实现 `interfaces/http/v1 → schemas → application → domain → infrastructure` 分层，支持 `local-demo`（SQLite）与 `team-prod`（PostgreSQL）一码双模无缝切换，并由 OpenAPI 3.1 自动生成前端类型契约。
- **显存解耦引擎层（`src/engines/`）与 Pull-Mode Worker（`src/worker_agent/`）**：抽离零 Web/DB 依赖的 `ModelAdapter` / `ModelRegistry`，实现按 `min_vram_gb` 自动路由消费级 RTX 4060 与云端 NVIDIA H200 算力节点。
- **六层前端重构与体积门禁（`src/web/`）**：引入 React 19、TanStack Query v5、Zustand、Recharts 与同源 SuperSplat 查看器，通过 `check-viewer-chunks.mjs` 强制保障 Three.js 仅按需懒加载。

---

## [1.0.0] - 2026-11-28 · H200 第一轮 91/91 消融矩阵与保边 DA3 管线

### 🔬 科研与算法突破
- **H200 第一轮 91/91 正式作业完成**：覆盖 10 个 MuSHRoom 真实室内房间与 2 个双高度仿真布景，量化确立视角覆盖杠杆（+2.58 dB / 2.9×）、双高度协同（+12.59 dB / -79% zMAE）、跨房间稀疏泛化（9/10 PSNR、10/10 SSIM/zMAE 胜出）与位姿敏感性四大规律。
- **DA3-BASE 保边净化与 RANSAC Sim3 外参无损注入**：在团队自建 25 帧实拍物上 400 步收敛即带来 +3.70 dB PSNR 跃升，Sim3 内点率达 91.95%、中位误差 0.64%。
- **Embodied-NBV 双载体主动规划引擎**：在 16 视点预算下将机械臂表面召回提升至 96.21%、标贴召回 99.81% 且运动代价降低 10.3%；R7 样件背面留出视角跃升 +17.19 dB。

---

## [0.5.0] - 2026-11-22 · 本机 RTX 4060 端到端闭环与 SOG 流式交付

- 打通 DA3-BASE 多视角点云推理（16 图 1.65 s）、PyCOLMAP 32/32 注册、Brush v0.3.0 3DGS 训练与 PlayCanvas SplatTransform SOG 压缩（24.55 MiB → 1.89 MiB，弱网首帧 2.58 s）。
- 完成早期仿真扫描演示台（`src/web/scan-demo/`）与多布局批次隔离原型验证。
