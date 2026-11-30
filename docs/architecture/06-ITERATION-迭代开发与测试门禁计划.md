# 06 · 迭代开发计划、质量门禁与迁移规范

**文档状态**：Draft for Review  
**关联文档**：[架构中心](README.md) · [系统分层架构](02-HLD-系统分层架构设计.md) · [模型引擎与 Worker 协议](05-MODEL-模型引擎与Worker协议.md)

---

## 1. 双轨时间线规划

考虑到 **2026-12-02 本地可运行交付** 与 **2026-12-08 云端正式部署上线** 两个明确截止节点，且全程在 `main` 分支采用安全绞杀者模式推进，制定以下 7 个严格门禁里程碑（M0–M6）：

```mermaid
flowchart LR
    M0["M0 (11.29晚)\n工程骨架与测试基线"] --> M1["M1 (11.30上午)\n认证权限与公开展厅接口"]
    M1 --> M2["M2 (11.30下午)\n采集视频批次与模型抽象层"]
    M2 --> M3["M3 (12.01上午)\nPull Worker 与 Mock/4060 流水线"]
    M3 --> M4["M4 (12.01下午-12.02)\n前端多视图重构与本地版交付"]
    M4 --> M5["M5 (12.03-12.05)\nPostgreSQL迁移与云端容器编排"]
    M5 --> M6["M6 (12.06-12.08)\n域名HTTPS与远程GPU压测上线"]
```

---

## 2. Track A：本地可运行版（2026-11-29 → 2026-12-02，M0–M4）

### M0：工程骨架、配置中心与测试基线（11 月 29 日晚）
- **开发范围**：建立 `src/backend/`、`src/engines/`、`src/worker_agent/` 目录骨架；实现 `Settings`（`local-demo` / `team-prod`）、全链路 `X-Request-ID` 中间件、统一 `ApiResponse` 信封、结构化错误码与全局异常处理、`/api/v1/health/live` & `/ready`；配置 `pytest`、`ruff`、`mypy`。
- **退出门禁**：`pytest` 健康探针与响应信封契约测试全绿；`ruff` 与 `mypy` 零报错；旧工作台仍可正常启动不受影响。

### M1：数据库基建、用户认证（含注册）与公开展厅后端（11 月 30 日上午）
- **开发范围**：完成 SQLAlchemy 2.0 全部核心 ORM 表定义与首批 SQLite/PostgreSQL 双兼容 Alembic 迁移；实现注册/登录/登出/`demo-login`/会话校验；实现免登录公开展厅读取与管理员发布接口。
- **退出门禁**：集成测试验证未登录访客仅能访问 Showcase，登录后解锁工作台，跨团队隔离严格返回 404/403。

### M2：场景多源采集、MP4 抽帧、批次冻结与 `ModelRegistry` 封装（11 月 30 日下午）
- **开发范围**：实现场景 CRUD/归档、照片上传去重撤下、`origin_kind` 血缘追踪、MP4 抽帧导入、布局隔离批次冻结；建立 `src/engines/`，落地 `ModelAdapter` 协议、`MockEngine` 及对现有 6 个已验证视觉脚本（`embodied_nbv`、`da3_to_colmap_init`、`point_cloud`、`reconstruct_gaussians`、`evaluate_renderings`、`extract_frames`）的标准适配器封装。
- **退出门禁**：覆盖所有业务异常码的 API 集成测试通过；NBV 规划接口实时返回 6-DoF 机械臂与仿生蛇形推荐机位；现有 `tests/` 全部核心算法测试继续保持 100% 通过。

### M3：异步作业调度、Worker Agent 与全链路闭环（12 月 1 日上午）
- **开发范围**：实现配方管理（`Recipe`）、作业提交/幂等重跑/租约超时回收（Lease Reaper）、Worker 注册/心跳/能力过滤领单/产物分片上传；完成 `src/worker_agent/` 守护进程，打通 `MockEngine` 全链路与本机 4060（DA3 + Brush）实测对接。
- **退出门禁**：纯 CPU 环境下跑通「上传/仿真采集 → 冻结批次 → 提交点云/净化/3DGS/评测作业 → Worker 领单完成 → 下载资产与查询评测报告」端到端自动化测试。

### M4：前端多模块工作台重构、学术评测台与 12.2 本地版总验收（12 月 1 日下午 – 12 月 2 日）
- **开发范围**：
  - 安装 `tailwindcss`、`@tanstack/react-query`、`zustand`、`vitest`、`openapi-typescript`。
  - 重构 `src/web/` 为 6 层结构，上线四大视图：
    1. **公开展厅（Showcase Hub）**：免登录直接浏览预置/公开 3DGS 与点云展品。
    2. **空间工作台（Studio Workbench）**：登录后上传图片/MP4、导入公开样例、双载体（URDF/GLTF 模型加载 + NBV 推荐 + 30–60% 共视窗）仿真采集、批次与多运行管理。
    3. **学术评测实验室（Benchmark Lab）**：独立学术风格页面，展示 PSNR / SSIM / 强边缘 MAE 表格与图表、多配方横向对比、同视角左右滑杆视觉 Diff。
    4. **模型与配方中心（Model Hub）**：展示可用算法配方、显存要求及在线计算节点状态。
  - 完成切流后，清理废弃的双后端遗留文件（`src/api/main.py` 等），提供本机一键启动脚本（`scripts/start-local.ps1`）并验证匿名源码导出脚本。
- **12.2 交付门禁**：`pytest` 全套 + `Vitest` + `tsc --noEmit` + `vite build` 全绿；浏览器实地走通「免登看展厅 → 注册登录 → 上传/仿真采样 → 重建查看 → 学术对比」完整闭环。

---

## 3. Track B：云端生产部署与 Round 2 模型对接（2026-12-03 → 2026-12-08，M5–M6）

### M5：PostgreSQL 全量迁移验证与云端容器化交付包（12 月 3 日 – 12 月 5 日）
- **开发范围**：
  - 在 PostgreSQL 上完整验证全部 Alembic 迁移与集成测试套件。
  - 编写 `deploy/Dockerfile`（后端 + 前端静态资源多阶段构建）、`deploy/docker-compose.yml`（API + PostgreSQL + Caddy/Nginx HTTPS 自动证书与 `/api/v1/internal/` 访问屏蔽规则）。
  - 验证远程 GPU Worker（本机 4060 与云 GPU 实例）通过公网 HTTPS + `X-Worker-Token` 跨网拉取任务与断点/分片上传大产物（PLY/SOG/MP4）。
- **退出门禁**：云主机模拟预演环境（HTTPS + PostgreSQL）全量接口冒烟与远程 Worker 联调通过。

### M6：正式域名上线、Round 2 模型配方接入与终验（12 月 6 日 – 12 月 8 日）
- **开发范围**：
  - 绑定正式域名与 SSL 证书部署上线，预置多组高质量公开 3DGS 展品与基准对比数据。
  - 按第二轮（Round 2）H200 训练产出的最新模型与调优参数，在 `ModelRegistry` 注册正式配方并导入对比评测结果。
  - 完成跨网络并发测试、安全性复核（Cookie 属性、CSRF、越权 404、匿名字段核查）与运维手册定稿。
- **12.8 交付门禁**：正式域名外网可流畅访问，访客浏览公开 3DGS 首帧 < 3 s，注册用户全功能可用，远程算力节点稳态运行。

---

## 4. 四层质量与测试金字塔规范

| 层级 | 执行工具 | 覆盖范围 | 触发时机 |
| --- | --- | --- | --- |
| **L0 静态门禁** | `ruff check` / `mypy` / `tsc --noEmit` / `eslint` | 语法、类型安全、导入分层边界检查 | 每次提交前必跑 |
| **L1 单元测试** | `pytest tests/unit` + `vitest` | 状态机不变量、能力路由、NBV 运动学、DA3 净化数学、前端 Store/工具函数 | 每次提交前必跑 |
| **L2 集成与契约测试** | `pytest tests/integration` (TestClient + SQLite/PG) | 所有 `/api/v1` 响应信封格式、错误码、鉴权隔离、并发幂等、Alembic 升降级 | 每个里程碑合入前必跑 |
| **L3 端到端闭环** | `pytest tests/e2e` + 浏览器实测 | API + Worker Agent + MockEngine 全链路闭环 + 本地 4060 / 浏览器三维渲染验收 | 每个迭代阶段退出门禁 |

---

## 5. 本阶段之后的第一步行动

待您审阅确认 `docs/architecture/00 ~ 06` 这套架构与开发蓝图（或提出修改意见）后，我们将严格按照 **M0** 启动编码：
1. 搭建 `src/backend/`、`src/engines/`、`src/worker_agent/` 标准工程骨架与配置校验；
2. 建立 `ruff` / `mypy` / `pytest` 自动化测试基线并确保旧功能零受损；
3. 随后逐个里程碑稳步推进并同步更新迭代验收记录。
