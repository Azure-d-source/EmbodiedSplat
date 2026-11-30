# EmbodiedSplat · 具身视界 跨对话开发记忆与当前状态交接（Handoff）

**最后更新**：2026-11-30  
**当前分支**：`main`（直接在主干进行安全渐进重构，已跟踪旧文件均保持干净，尚未统一 commit 本轮新增/重构内容）  
**文档用途**：供后续新对话快速恢复全部业务边界、技术选型决策、目录规范、验证命令与待优化清单，避免重复盘问或破坏分层结构。

---

## 1. 已锁定的顶层决策与产品边界（不可擅自破坏）

1. **核心定位与多元空间平台**：
   - 项目名 **EmbodiedSplat · 具身视界**，面向**双载体具身智能主动空间感知与高保真 3DGS 重建**，服务多场景多元空间（不局限于单一固定桌面），兼容公开 3DGS/点云资产与用户自传素材（JPG / PNG / WebP / MP4）。
   - 四大一级视图：**公开展厅（`/showcase`，免登录可读）**、**空间工作台（`/studio`，需登录）**、**学术评测台（`/benchmarks`，公开概览 + 登录后深度消融对比）**、**模型与算力中心（`/models`，需登录）**。
2. **双载体纯视觉定位**：
   - 仅关注主动视觉与视角规划（**6-DoF 机械臂不涉及物理抓取**），保留标准 `URDF / GLTF / GLB` 模型加载口与内置多关节兜底渲染。
3. **一码双模与双里程碑约束**：
   - **Track A · 本地可运行版（2026-12-02 前）**：`APP_PROFILE=local-demo`，SQLite + LocalFS + 一键演示登录，**M0–M4 骨架已开发完成并全部验收通过**。
   - **Track B · 云端生产上线版（2026-12-08 前）**：`APP_PROFILE=team-prod`，云服务器（CPU 托管 Web/API/PostgreSQL + HTTPS 正式域名）+ Pull 模式 GPU Worker（本地 4060 / 云端 H200）。
4. **显存解耦与 Round 2 模型演进**：
   - 浏览端统一消费轻量 SOG（1–5 MB）；计算端通过 `ModelRegistry` + `min_vram_gb` 能力路由匹配节点；超出本地 4060 8 GB 显存的重型 Round 2 训练可通过云端 GPU Worker 接单或 `POST /api/v1/scenes/{id}/imports/prebuilt` 直导进入平台。
5. **前后端分离与响应契约铁律**：
   - 后端五层：`interfaces/http/v1` → `schemas` → `application` → `domain` → `infrastructure`；路由层禁写 SQL/模型推理；`src/engines/` 零 Web/DB 依赖。
   - 所有 `/api/v1/*` JSON 响应统一 `{ code, message, data, meta, request_id }`，OpenAPI 3.1 驱动前端 `schema.d.ts`。
   - 前端六层：`app` → `pages` → `features` → `services/api` → `stores` → `engine3d`；`Three.js` 严格仅由 `engine3d/PointCloudViewer.tsx` 与 `engine3d/VirtualCameraCanvas.tsx` 动态懒加载（受 `check-viewer-chunks.mjs` 强制校验）。

---

## 2. 当前项目结构与已完成里程碑（M0–M4 Done）

| 目录 / 文件 | 职责与当前状态 |
| --- | --- |
| [docs/architecture/](README.md) | 00~06 全套架构设计文档 + `openapi.v1.json` + [M0](milestones/M0-验收记录.md) / [M1](milestones/M1-验收记录.md) / [M2](milestones/M2-验收记录.md) / [M3](milestones/M3-验收记录.md) / [M4](milestones/M4-验收记录.md) 验收记录 |
| `src/backend/` | 统一双模式 FastAPI 后端（16 张 SQLite/PG 双兼容表、3 轮 Alembic 迁移 `20261130_01~03`、Auth/Showcase/Scenes/Assets/Videos/Revisions/SimNBV/Recipes/Workers/Jobs/PrebuiltImport/Benchmarks 全接口 + SPA 静态托管） |
| `src/engines/` | 独立模型引擎层（`ModelAdapter` / `ModelRegistry` / 能力路由 / `MockPipelineAdapter` + 封装 `src/workers/` 的 `EmbodiedNBVAdapter` / `DA3PointCloudAdapter` / `DA3PurifySim3Adapter` / `Brush3DGSAdapter` / `RenderEvaluatorAdapter`） |
| `src/worker_agent/` | Pull-Mode Worker 守护进程（`WorkerHttpClient` + `WorkerAgent` 注册/心跳/能力领单/进度续租/SHA-256 产物上传/完成失败上报） |
| `src/web/` | React 19 + TypeScript + Tailwind CSS v4 + TanStack Query v5 + Zustand + Recharts + Three.js + 同源 SuperSplat + Vitest 六层前端 |
| `scripts/start-local.ps1` | 本机一键启动脚本（支持 `-WithMockWorker` / `-RebuildWeb`） |
| `src/api/` 与 `src/workers/` | **遗留/过渡保留区**：`src/workers/` 仍被 `src/engines/adapters/` 复用且既有 45 项 `unittest` 保持全绿；`src/api/` 待 M5–M6 彻底切换完成后再退役清理 |

---

## 3. 新对话必用：Windows PowerShell 5.1 标准验证命令

> 注意：本机为 Windows PowerShell 5.1，**不支持 `&&`**，多命令请使用 `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`。`ruff.exe` 位于 `D:\utility_tools\anaconda3\Scripts\ruff.exe`。

```powershell
# 1. 启动本地新版工作台 (http://127.0.0.1:8000/)
powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1 -WithMockWorker

# 2. 后端修改 Schema 后同步前端 TypeScript 类型
.\.venv\Scripts\python.exe -m src.backend.tools.export_openapi --output docs/architecture/openapi.v1.json
npm --prefix src/web run gen:api

# 3. 全栈静态检查与自动化测试（M0-M4 当前全部全绿）
npm --prefix src/web run test
npm --prefix src/web run build
D:\utility_tools\anaconda3\Scripts\ruff.exe check src/backend src/engines src/worker_agent tests/unit tests/integration tests/e2e
.\.venv\Scripts\python.exe -m mypy src/backend src/engines src/worker_agent
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\python.exe -m unittest discover -s tests -q
```

---

## 4. 下一步建议待办（供新对话直接接手）

1. **前端审美与交互细节打磨（Track A 优化）**：
   - 优化 `BenchmarkLabPage` 中 Recharts 柱状图 X 轴长标签显示（旋转或缩写避免自动抽稀隐藏）。
   - 优化 `ShowcasePage` 预置多空间公开 3DGS/GLB 展示资产挂载（把本地 `data/public-exhibit-viewer` / `data/sim-workbench-demo` 等已验证资产接入静态展示或演示初始化）。
   - 为 `StudioPage` 补充照片上传历史弹窗、批次原图顺序查看、NBV 步进播放与自定义 `.glb` 机械臂/蛇形载体模型本地静态目录挂载。
   - 为 `BenchmarkLabPage` 的 `SplitSliderDiff` 接入真实留出视角渲染图对比（从后端产物动态读取 PNG）。
2. **Git 提交基线整理**：
   - 将当前已通过全套门禁的 M0–M4 文档与新架构代码按阶段清晰提交到 `main`。
3. **Track B 云端生产部署（M5–M6，12 月 8 日前）**：
   - 在 PostgreSQL 验证 `alembic -c src/backend/infrastructure/db/alembic.ini upgrade head`。
   - 编写 `deploy/`（`Dockerfile`、`docker-compose.yml`、Caddy/Nginx HTTPS 反代与 `/api/v1/internal/` 公网隔离）。
   - 接入 Round 2 H200 训练新模型配方并退役遗留 `src/api/`。
