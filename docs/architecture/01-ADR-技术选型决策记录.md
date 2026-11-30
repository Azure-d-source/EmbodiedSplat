# 01 · 技术选型决策记录（ADR）

**文档状态**：Draft for Review  
**关联文档**：[架构中心](README.md) · [业务需求与边界](00-PRD-业务需求与边界说明书.md)

本文件以架构决策记录（Architecture Decision Record）形式固化核心技术选型及取舍依据。

---

## ADR-001：统一单内核双模式架构（消除 SQLite / PostgreSQL 双后端分裂）

- **背景**：旧仓库存在 `src/api/main.py`（SQLite 原型）与 `src/api/platform/`（PostgreSQL 团队版）两套独立代码，接口路径、模型字段、鉴权行为不一致，导致前端与测试维护成本翻倍。
- **可选方案**：
  - 方案 A：单一统一分层后端，通过 `APP_PROFILE`（`local-demo` / `team-prod`）与 `DATABASE_URL` 切换 SQLite（12.2 本地版）或 PostgreSQL（12.8 云端版）。
  - 方案 B：强制全部本地开发也必须安装 PostgreSQL。
- **最终决策**：选择 **方案 A**。
- **约束与影响**：所有 ORM 模型与 Alembic 迁移脚本必须严格使用 SQLAlchemy 2.0 可移植类型（禁用 PostgreSQL 专属字段类型或方言专属语法），并用双引擎自动化测试保证迁移与查询在 SQLite 与 PostgreSQL 上行为一致。

---

## ADR-002：后端核心技术栈选型

- **最终决策**：**Python 3.12 + FastAPI + SQLAlchemy 2.0 (Declarative Mapped) + Alembic + Pydantic v2 + Pydantic Settings + Argon2/Passlib + Uvicorn**。
- **理由**：
  1. 与现有视觉/三维核心算法栈（PyTorch / DA3 / PyCOLMAP / Open3D / NumPy）处于同一 Python 生态，模型引擎可直接同进程或子进程调用，避免跨语言序列化摩擦。
  2. Pydantic v2 配合 FastAPI 原生提供强类型校验与标准 OpenAPI 3.1 Schema，可直接驱动前端 TypeScript 类型生成。
  3. SQLAlchemy 2.0 + Alembic 为从本地 SQLite 平滑演进到云端 PostgreSQL 提供企业级迁移底座。

---

## ADR-003：前端工作台与 3D 渲染栈选型

- **最终决策**：**React 19 + TypeScript (Strict) + Vite 7 + Tailwind CSS + TanStack Query v5 + Zustand + 独立 `engine3d/` 层（Three.js 0.187 + SuperSplat Viewer 1.43.3 同源构建 + 标准 URDF/GLTF 加载器）**。
- **理由**：
  1. **状态与请求解耦**：`TanStack Query` 接管全部服务端缓存、Job 轮询与失效刷新；`Zustand` 管理本地 3D 视口状态、仿真载体姿态与对比滑杆状态，彻底消除 `App.tsx` 600+ 行巨型组件耦合。
  2. **多视图平台化与样式工程化**：`Tailwind CSS` 配合浅色 3D Studio Design Tokens，快速构建公开展厅、采集工作台、学术评测实验室与模型中心四大视图。
  3. **3D 引擎隔离**：将 WebGL / Three.js / SuperSplat / URDF 模型加载全部隔离在 `src/web/src/engine3d/`，UI 组件只通过受控接口与命令通信，延续已有“Three.js 仅随 3D 模块按需分包、WASM 全同源无外部 CDN”的优秀实践。

---

## ADR-004：独立模型抽象层（ModelRegistry + ModelAdapter + 能力路由 + MockEngine）

- **背景**：项目需集成 DA3、DA3 保边净化 Sim3 注入、COLMAP、Brush 3DGS、SplatTransform(SOG)、Embodied-NBV 与评测器，同时第二轮（Round 2）H200 新模型即将产出，且本地 RTX 4060（8 GB）显存不一定能承载所有重型训练配方。
- **最终决策**：建立独立 `src/engines/` 模型引擎层，包含：
  1. **`ModelAdapter` 统一接口**：标准化 `validate_inputs()`、`capability_requirements()`、`execute()` 契约。
  2. **`Recipe` 参数化配置体系**：将算法类型、超参、权重路径、最低显存需求声明化、版本化。
  3. **`Capability Routing` 能力路由**：调度作业时匹配 `Recipe.min_vram_gb` 与 `WorkerNode.vram_gb`；超限任务自动路由至云端 GPU Worker 或标记为预计算导入。
  4. **`MockEngine` 确定性测试引擎**：在无 GPU 的开发机/CI 环境中产出合法的微缩 GLB、PLY、SOG 与评测 JSON，保障端到端测试随时全绿。

---

## ADR-005：API 版本化与统一响应信封规范

- **最终决策**：所有新接口统一挂载在 `/api/v1/*`，采用统一响应信封 `{ code, message, data, meta, request_id }`，并由 OpenAPI 契约自动生成前端 API 类型定义。
- **例外约定**：二进制文件下载与媒体流接口（原图、视频流、GLB/PLY/SOG 产物下载，支持 `Range` 请求）直接返回带正确 `Content-Type`、`Cache-Control` 与 `X-Request-ID` 响应头的二进制流，不包裹 JSON 信封。

---

## ADR-006：云端 CPU 宿主 + 弹性 GPU Worker Pull 协同架构与存储抽象

- **背景**：目标于 **12 月 2 日**交付本地可运行版，**12 月 8 日**部署至云服务器与正式域名；本地 4060 与云端 H200 需要灵活接入，且云服务器本身可能无独立 GPU。
- **最终决策**：
  1. 定义 `StoragePort` 抽象端口：v1.0 提供 `LocalFileStorage`（本地盘 / 云盘挂载目录），后期可无痛扩展 `S3Storage` / `OSSStorage` 而无需改动 Service 层。
  2. 采用 **Pull 拉取模式 GPU Worker**：Worker 主动通过 HTTPS + `X-Worker-Token` 向 API 心跳注册并按自身硬件能力领单（`claim`），彻底规避“云服务器反向穿透调用无公网 IP 的本地 4060”的运维难题。

---

## ADR-007：`main` 分支安全渐进重构策略（绞杀者模式）

- **背景**：团队选择直接在 `main` 分支推进重构，且面临 12.2 与 12.8 双节点压力。
- **最终决策**：采用 **并行演进 → 测试接管 → 切流退役** 三步法：
  1. 新后端建于 `src/backend/`，新模型引擎层建于 `src/engines/`，新 Worker 守护进程建于 `src/worker_agent/`。
  2. 已有经过实测验证的核心视觉算法脚本（`src/workers/*.py`）先保持原地可调用，通过 Adapter 逐步封装迁入 `src/engines/` 并保留兼容入口。
  3. 在完成前端切流至 `/api/v1` 且全部新测试全绿后，再清理废弃的 `src/api/main.py` 与 `src/api/platform/`，保证主干任意提交都可运行、可演示。
