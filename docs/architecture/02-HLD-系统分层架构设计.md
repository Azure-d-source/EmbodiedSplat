# 02 · 系统分层架构设计（HLD）

**文档状态**：Draft for Review  
**关联文档**：[架构中心](README.md) · [技术选型决策](01-ADR-技术选型决策记录.md) · [API 契约](04-API-接口与响应规范.md)

---

## 1. 全系统六层架构全景图

```mermaid
flowchart TB
    subgraph FE["前端表现与三维交互层 · 4 层关注点分离 (React 19 + TS + Tailwind)"]
        APP["Atelier Shell & 5-Route Router\n(首页 / 仿真与重建工作台 / 实证实验台 / 公开展厅 / 行业应用)"]
        FEAT["Pages & Feature Modules\n(TanStack Query v5 + Zustand)"]
        APICLI["Typed API Client\n(services/api)"]
        E3D["Independent 3D Engine Layer (engine3d/)\n(Three.js + SuperSplat + VirtualCameraCanvas)"]
        APP --> FEAT --> APICLI
        FEAT --> E3D
    end

    subgraph BE["统一后端分层服务 (src/backend - FastAPI)"]
        HTTP["1. Interface / HTTP Layer\n(Routers + Middleware + RequestID + Envelope)"]
        SCHEMA["2. Schema / Contract Layer\n(Pydantic v2 DTOs & ApiResponse)"]
        SVC["3. Application Service Layer\n(UseCase Orchestration + Transactions)"]
        DOM["4. Domain Layer\n(Entities + State Machines + Capability Rules + Ports)"]
        INFRA["5. Infrastructure Layer\n(SQLAlchemy 2.0 Repos + LocalFS Storage + FFmpeg)"]
        HTTP --> SCHEMA --> SVC --> DOM
        SVC --> INFRA
        INFRA -.implements.-> DOM
    end

    subgraph WORKER["算力调度与模型引擎层"]
        WA["Worker Agent Daemon\n(Pull Loop + Heartbeat + Lease + Upload)"]
        REG["ModelRegistry & Capability Router\n(Recipe Specs + VRAM Matching)"]
        ADP["Model Adapters\n(SE-DGS v1.5 / DA3-Purify / COLMAP / Brush-3DGS / SOG / NBV / Eval / Mock)"]
        WA --> REG --> ADP
    end

    APICLI -->|"HTTPS /api/v1 + Cookie"| HTTP
    WA -->|"HTTPS /api/v1/internal/workers + X-Worker-Token"| HTTP
```

---

## 2. 严格依赖方向规则（Architecture Rules）

为防止再次出现“路由写 SQL、模型耦合数据库、前端单组件 600 行”的退化，全仓库强制执行以下依赖铁律：

### 后端依赖规则
1. **`interfaces/http`（接口响应层）**：只负责 HTTP 参数绑定、鉴权依赖注入、调用 `Service`、包装统一 `ApiResponse`。**严禁**出现 `Session`、`select()`、文件读写或算法调用。
2. **`schemas`（契约模型层）**：纯 Pydantic v2 DTO 定义（`Request` / `Response` / `Envelope`），**严禁**依赖 ORM 模型或 Service。
3. **`application`（应用编排层）**：负责用例流程编排、事务边界控制（`uow` / `Session` commit/rollback）、调用 `Domain` 校验与 `Repository`/`StoragePort` 接口。**严禁**导入 `fastapi.Request`、`HTTPException`（统一抛出领域异常 `DomainError`，由全局异常处理器映射为标准错误码）。
4. **`domain`（领域模型层）**：定义核心实体、枚举、状态流转规则、能力匹配规则、`Repository` 与 `StoragePort` 抽象协议（`Protocol`）。**零外部框架依赖**（不依赖 FastAPI、SQLAlchemy、OS 文件系统）。
5. **`infrastructure`（基础设施层）**：实现 ORM 映射（SQLAlchemy 2.0）、仓储实现、Alembic 迁移、`LocalFileStorage`、FFmpeg 适配器、密码哈希工具。

### 模型引擎层依赖规则（`src/engines/`）
- **完全独立于 Web 与数据库**：`src/engines/` 只接收结构化的强类型输入（`EngineExecutionInput`：输入路径、配方参数字典、输出目录、进度回调），返回结构化的输出（`EngineExecutionResult`：产物清单、指标、耗时、硬件信息）。
- **既可被 `worker_agent` 异步调用，也可在单元测试与离线 CLI 中直接运行**。

### 前端依赖规则（`src/web/src/`）
- **`app/` → `pages/` → `features/` → `services/` & `stores/` & `engine3d/`** 单向依赖。
- **UI 组件严禁直接 `import * as THREE` 或操作 WebGL 上下文**：所有 Three.js 场景、双载体 URDF/GLTF 模型加载、SuperSplat iframe 通信均封装于 `engine3d/`。
- **组件内严禁裸写 `fetch()`**：全部走 `services/api/` 客户端与 `TanStack Query` hooks，保证统一的 `ApiResponse` 解包与错误码提示。

---

## 3. 目标目录树规划

```text
computer_design_competition/
├── docs/
│   └── architecture/                 # [本阶段交付] 00~06 企业级架构与工程文档
├── src/
│   ├── backend/                      # [新建] 统一双模式分层后端 (SQLite 本地 / PostgreSQL 云端)
│   │   ├── main.py                   # 应用工厂 create_app()、Lifespan、中间件与全局异常映射
│   │   ├── core/                     # 配置 Settings(local-demo/team-prod)、日志、RequestID、错误码字典、安全工具
│   │   ├── interfaces/
│   │   │   └── http/v1/              # /api/v1 路由层 (showcase, auth, scenes, assets, videos, revisions, sim, recipes, jobs, benchmarks, internal_workers, health)
│   │   ├── schemas/                  # Pydantic v2 请求/响应 DTO 与统一信封 ApiResponse[T]
│   │   ├── application/              # UseCase Services (AuthService, SceneService, AssetService, SimNBVService, JobService, BenchmarkService, ShowcaseService)
│   │   ├── domain/                   # 领域异常、状态机校验、能力匹配器、Repository & Storage Ports
│   │   └── infrastructure/
│   │       ├── db/                   # SQLAlchemy Engine/Session、ORM Models、Repositories、Alembic Migrations
│   │       ├── storage/              # StoragePort 实现 (LocalFS, 预留 S3/OSS)
│   │       └── media/                # 图像校验(Pillow)、FFmpeg 视频抽帧封装
│   │
│   ├── engines/                      # [新建] 独立模型与算法抽象层 (零 Web/DB 依赖)
│   │   ├── contracts.py              # EngineInput / EngineResult / HardwareProfile / ModelAdapter Protocol
│   │   ├── registry.py               # ModelRegistry、内置默认 Recipe 配方表与能力匹配
│   │   ├── adapters/                 # 各引擎标准适配器 (调用并逐步整合已验证算法)
│   │   │   ├── mock_engine.py        # 确定性 Mock 引擎 (生成合法 GLB/PLY/SOG/Eval，用于无 GPU 测试与快速演示)
│   │   │   ├── da3_pointcloud.py     # 封装 DA3-BASE 多视角点云与 raw.npz 导出
│   │   │   ├── da3_purify.py         # 封装保边 DA3 几何净化与 RANSAC Sim3 COLMAP 注入
│   │   │   ├── reconstruction_3dgs.py# 封装 COLMAP + Brush 3DGS + SplatTransform SOG 压缩
│   │   │   ├── embodied_nbv.py       # 封装 6-DoF 机械臂 / 小车运动学与 Embodied-NBV 规划
│   │   │   └── evaluator.py          # 封装留出视角 PSNR / SSIM / 强边缘 MAE 评测器
│   │   └── algorithms/               # 逐步沉淀纯算法内核 (从 src/workers/ 迁入已验证数学与视觉核心)
│   │
│   ├── worker_agent/                 # [新建] 独立弹性 GPU Worker 守护进程 (Pull 模式)
│   │   ├── agent.py                  # 主循环：硬件探测 -> 注册心跳 -> 能力过滤领单 -> 执行 -> 上传产物 -> 上报状态
│   │   ├── client.py                 # 带 X-Worker-Token 与重试退避的 HTTP 客户端
│   │   └── process_guard.py          # 跨平台子进程组与超时/强杀控制
│   │
│   ├── web/                          # [渐进重构] React 19 + TS + Tailwind + 独立 3D 引擎
│   │   └── src/
│   │       ├── app/ & atelier/       # 入口、全局 Provider、AtelierLayout 统一 5 路由导航外壳
│   │       ├── pages/                # 五大收敛页面：HomePage, StudioPage, LabPage, ShowcasePage, ApplicationsPage
│   │       ├── features/             # 按域拆分业务组件 (studio, lab, showcase, home, applications, auth)
│   │       ├── services/api/         # OpenAPI 类型定义、统一请求封装、TanStack Query Hooks
│   │       ├── stores/               # Zustand 局部工作区与 3D 联动状态
│   │       ├── engine3d/             # 独立 3D 渲染层 (Three.js 场景、PointCloudViewer、VirtualCameraCanvas、SuperSplatFrame)
│   │       └── shared/               # 通用 UI 基础组件、格式化工具
│   │
│   └── workers/                      # 核心视觉与 SE-DGS 算法执行层 (da3_support_maps, da3_geometry_losses, se_dgs_pipeline 等)
│
├── deploy/                           # [M5-M6 云端交付] Dockerfile, docker-compose.yml, Caddy/Nginx HTTPS 配置, systemd/PowerShell 脚本
└── tests/
    ├── unit/                         # 领域规则、状态机、NBV/DA3 算法、MockEngine 单元测试
    ├── integration/                  # 双数据库(SQLite + PostgreSQL) 仓储与迁移测试、API 契约测试
    └── e2e/                          # 后端 + Worker + MockEngine 全链路闭环测试
```

---

## 4. 旧模块向新架构的渐进迁移映射

| 现有模块 | 处理策略 | 目标归属 | 退役条件 |
| --- | --- | --- | --- |
| `src/workers/se_dgs_pipeline.py` 与 `embodied_nbv.py` 等 | **算法内核沉淀与标准化封装** | `src/engines/adapters/*` (`SEDGSAdapter` 等) | 已纳入 Pull Worker 实跑闭环并保留独立算法单测 |
| `src/api/main.py` 与 `src/api/platform/*` | **已彻底退役删除** | 由 5 层 DDD `src/backend/` 替代 | 已完成切流并清理旧目录 |
| `src/web/src/App.tsx` 等多壳层旧页面 | **已收敛为 4 层关注点分离** | 收敛至 `src/web/src/{atelier,pages,features,services,stores,engine3d,shared}` | 5 大路由联调、Vitest 与 Three.js 分包守卫全部通过 |
