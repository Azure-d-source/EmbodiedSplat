# EmbodiedSplat · 具身视界 企业级架构与工程文档中心

**版本**：v2.0.0-arch-draft  
**日期**：2026-11-29  
**分支策略**：`main` 分支安全渐进重构（严禁半成品破坏主干可运行状态）  
**双里程碑硬约束**：
- **Track A · 本地可运行交付版**：**2026-12-02 24:00 前**（零外部数据库运维依赖，支持本地开箱运行、模拟/本机 4060 流水线、公开与自传资产浏览、学术评测对比及匿名竞赛打包）
- **Track B · 云端生产上线版**：**2026-12-08 24:00 前**（云主机域名 HTTPS 部署、PostgreSQL 持久化、注册/登录权限隔离、远程 GPU Worker Pull 协同）

---

> **[新对话接续必读：当前项目状态与跨对话交接上下文 (HANDOFF)](HANDOFF-当前项目状态与开发上下文.md)** — 汇集所有已锁定架构决策、M0–M4 目录清单、全栈验证命令与后续优化/上线待办。

## 1. 文档索引（Phase 0 – Phase 2 完整基线）

| 序号 | 文档 | 所属阶段 | 核心内容与评审要点 |
| --- | --- | --- | --- |
| 00 | [00-PRD-业务需求与边界说明书.md](00-PRD-业务需求与边界说明书.md) | Phase 0 需求冻结 | 四大业务域、四大前端顶层视图、访客/登录权限边界、双载体纯视觉仿真范围、Round 2 模型热插拔诉求、明确 Out-of-Scope |
| 01 | [01-ADR-技术选型决策记录.md](01-ADR-技术选型决策记录.md) | Phase 1 技术决策 | 7 项架构决策记录（ADR-001 ~ ADR-007）：双模式单内核、前后端栈、ModelRegistry 抽象、API 响应信封、Pull Worker + StoragePort、主干安全演进 |
| 02 | [02-HLD-系统分层架构设计.md](02-HLD-系统分层架构设计.md) | Phase 1 概要设计 | 端到端六层架构蓝图、严格单向依赖规则、后端/模型/Worker/前端目标目录树、与旧目录 `src/api` / `src/workers` 渐进映射 |
| 03 | [03-DB-数据模型与状态机设计.md](03-DB-数据模型与状态机设计.md) | Phase 2 数据设计 | SQLite/PostgreSQL 双兼容规范、16 张核心表 ER 图与字段定义、Scene / JobRun / Asset 三大核心状态机 |
| 04 | [04-API-接口与响应规范.md](04-API-接口与响应规范.md) | Phase 2 接口契约 | `/api/v1` 统一响应信封 `{ code, message, data, meta, request_id }`、错误码字典、安全请求头、完整接口矩阵与 OpenAPI 类型生成 |
| 05 | [05-MODEL-模型引擎与Worker协议.md](05-MODEL-模型引擎与Worker协议.md) | Phase 2 模型与算力 | `ModelAdapter` 协议、`Recipe` 参数版本化、能力路由（解决 4060 8 GB 与 H200 显存差异）、`MockEngine` 契约、Pull Worker 时序协议 |
| 06 | [06-ITERATION-迭代开发与测试门禁计划.md](06-ITERATION-迭代开发与测试门禁计划.md) | Phase 3–5 执行计划 | M0–M6 分日里程碑（12.2 本地版 / 12.8 云端版）、四层测试金字塔、`Ruff/Mypy/ESLint/tsc` 静态门禁、主干迁移替换策略 |

---

## 2. 工程治理与门禁铁律

1. **文档先于代码**：未完成本套文档的边界确认与评审签字前，不向业务层写入新功能代码。
2. **主干常绿原则（Always-Green Main）**：由于直接在 `main` 分支重构，每个迭代切片必须通过全部静态检查与自动化测试后才允许提交，保证 `main` 在任意时刻可构建、可测试、可演示。
3. **绞杀者模式平滑切换（Strangler Fig Pattern）**：新分层代码落地于独立清晰包路径（`src/backend/`、`src/engines/`、`src/worker_agent/`），待所有契约测试与前端切流验收通过后，再统一退役旧版 `src/api/main.py` 与 `src/api/platform/`，绝不在切换中途破坏旧有已验证视觉算法。
4. **分层隔离铁律**：HTTP 路由层禁止出现 SQL 与模型推理调用；领域/应用服务层禁止直接依赖 FastAPI `Request/Response`；模型层禁止反向导入数据库 Session。

---

## 3. 架构评审与里程碑签字表

| 评审项 | 确认状态 | 备注 |
| --- | --- | --- |
| Phase 0 业务域边界与权限模式（公开展示 + 登录后完整工作台） | 已确认 | 已纳入多源输入、多空间展示、纯视觉双载体与独立学术评测台 |
| Phase 1 前后端与模型层技术栈（FastAPI + SQLAlchemy2 + React19 + Three/SuperSplat） | 已确认 | 已锁定双模式单内核（SQLite 本地 / PostgreSQL 云端） |
| Phase 2 数据模型、`/api/v1` 响应信封与 `ModelRegistry` 能力路由 | 已确认 | 兼容本地 RTX 4060 8 GB 与后续 Round 2 云端模型扩展 |
| Phase 3 · M0 工程骨架、统一响应层与自动化测试基线 | 已通过验收 | 详见 [M0 验收记录](milestones/M0-验收记录.md)（`ruff` / `mypy` / `pytest` 全绿） |
| Phase 3 · M1 数据库迁移、认证鉴权与公开展厅接口 | 已通过验收 | 详见 [M1 验收记录](milestones/M1-验收记录.md)（Alembic 升降级 + RBAC/隔离全绿） |
| Phase 3 · M2 多源采集、MP4抽帧、批次冻结与 NBV/视觉模型适配 | 已通过验收 | 详见 [M2 验收记录](milestones/M2-验收记录.md)（6 大引擎注册 + 18 项 Pytest 全绿） |
| Phase 3 · M3 配方调度、Pull Worker、云端直导与学术评测后端 | 已通过验收 | 详见 [M3 验收记录](milestones/M3-验收记录.md)（77 文件 Mypy 零错 + 23 项含 E2E 全绿） |
| Phase 3 · M4 前端六层架构重构与本地可运行版总验收 | 已通过验收 | 详见 [M4 验收记录](milestones/M4-验收记录.md)（Vitest + Vite 分包 + 24 项 Pytest + 实机浏览器四视图全通） |
| Phase 4 · M5–M6 云端部署上线（2026-12-08 前） | 待推进 | 下一步：待本地版细节优化确认后，进入 Docker/PostgreSQL/HTTPS 云端上线与旧后端退役清理 |
