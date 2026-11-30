# 04 · API 接口与响应规范（Contract Specification）

**文档状态**：Draft for Review  
**关联文档**：[架构中心](README.md) · [系统分层架构](02-HLD-系统分层架构设计.md) · [数据模型设计](03-DB-数据模型与状态机设计.md)

---

## 1. 统一响应信封与规范

所有 `/api/v1/*` JSON 接口强制使用如下统一结构（文件/模型二进制流下载接口除外）：

### 成功响应示例（HTTP 200 / 201 / 202）
```json
{
  "code": "OK",
  "message": "success",
  "data": {
    "scene_id": "a1b2c3d4...",
    "title": "室内书桌双载体重建",
    "status": "active"
  },
  "meta": {
    "timestamp": "2026-11-29T13:20:00Z"
  },
  "request_id": "req_01JDR9X..."
}
```

### 列表分页约定（`meta.pagination`）
```json
{
  "code": "OK",
  "message": "success",
  "data": {
    "items": []
  },
  "meta": {
    "pagination": {
      "page": 1,
      "page_size": 20,
      "total": 42,
      "has_more": true
    },
    "timestamp": "2026-11-29T13:20:00Z"
  },
  "request_id": "req_01JDR9X..."
}
```

### 错误响应示例（HTTP 4xx / 5xx）
```json
{
  "code": "ASSET_IN_USE",
  "message": "该照片已被冻结批次引用，无法撤下。",
  "data": null,
  "meta": {
    "details": {
      "asset_id": "f98e...",
      "revision_version": 2
    },
    "timestamp": "2026-11-29T13:20:00Z"
  },
  "request_id": "req_01JDR9X..."
}
```

---

## 2. 标准化业务错误码字典

| 域前缀 | 错误码 | HTTP 状态 | 触发场景说明 |
| --- | --- | --- | --- |
| `SYS` | `OK` / `SYS_INTERNAL_ERROR` / `INVALID_REQUEST` | 200 / 500 / 422 | 通用成功、未捕获服务端异常、Pydantic 参数校验失败（`meta.fields` 列出字段） |
| `AUTH` | `AUTH_UNAUTHORIZED` / `AUTH_INVALID_CREDENTIALS` / `AUTH_EMAIL_EXISTS` | 401 / 401 / 409 | 未登录访问受保护资源、账号密码错误、注册邮箱重复 |
| `PERM` | `PERM_FORBIDDEN` / `ORIGIN_FORBIDDEN` | 403 / 403 | 越权操作非本人/非管理资源、跨站 CSRF Origin 校验拦截 |
| `SCENE` | `SCENE_NOT_FOUND` / `SCENE_ARCHIVED` | 404 / 409 | 场景不存在或无团队权限（隔离保护返回 404）、已归档场景禁止写入 |
| `ASSET` | `ASSET_LIMIT_EXCEEDED` / `ASSET_INVALID_IMAGE` / `CAPTURE_CONFLICT` / `ASSET_IN_USE` / `ASSET_WITHDRAWN` | 413 / 422 / 409 / 409 / 409 | 超 12 MiB 或超 2400 万像素、非法图片格式、同编号冲突、已入批次、已撤回 |
| `VIDEO` | `VIDEO_INVALID_FORMAT` / `VIDEO_FFMPEG_UNAVAILABLE` / `VIDEO_EMPTY_SELECTION` | 422 / 503 / 422 | 非 MP4 或超 200 MiB、宿主机缺少 FFmpeg、导入未勾选候选帧 |
| `REVISION` | `REVISION_MIXED_LAYOUT` / `REVISION_EMPTY` / `REVISION_DUPLICATE_ASSET` | 422 / 422 / 422 | 混入不同仿真布局图片、空批次、重复照片 ID |
| `RECIPE` | `RECIPE_NOT_FOUND` / `RECIPE_INACTIVE` / `RECIPE_MIN_FRAMES_UNMET` | 404 / 409 / 422 | 配方不存在、已停用、批次图片数量不满足配方要求 |
| `JOB` | `JOB_NOT_FOUND` / `JOB_NOT_RERUNNABLE` / `JOB_NO_ELIGIBLE_WORKER` | 404 / 409 / 422 | 作业不存在、当前状态不可重跑、无满足显存能力的在线 Worker（警告提示或待机） |
| `WORKER` | `WORKER_INVALID_TOKEN` / `WORKER_LEASE_EXPIRED` | 401 / 409 | 缺少或错误 `X-Worker-Token`、作业租约已超时被回收 |

---

## 3. 安全与传输协议头

- **全链路追踪**：客户端可传入 `X-Request-ID`（未传则服务端生成），所有响应头与响应体均回传同一个 `request_id`。
- **浏览器鉴权**：`HttpOnly`、`SameSite=Strict`（云端 HTTPS 自动开启 `Secure`）Cookie `embodiedsplat_session`；所有 `POST/PATCH/PUT/DELETE` 请求强制校验 `Origin`。
- **幂等控制**：重跑接口 `POST /api/v1/jobs/{job_id}/rerun` 支持可选 `Idempotency-Key` 请求头防止网络抖动重复建单。
- **Worker 内部接口隔离**：`/api/v1/internal/workers/*` 强制校验 `X-Worker-Token`，部署层反向代理对外屏蔽该前缀。
- **二进制媒体流**：原图、视频、GLB、PLY、SOG 下载接口支持 HTTP `Range` 分片请求与 `X-Content-Type-Options: nosniff`，私有资产强制 `Cache-Control: no-store`，公开精选静态资产支持强缓存或 ETag。

---

## 4. `/api/v1` 核心接口矩阵

### 4.1 系统健康探针（System）
- `GET /api/v1/health/live`：进程存活探针（无 DB 依赖）。
- `GET /api/v1/health/ready`：就绪探针（校验数据库连接、存储目录可写、返回运行模式 `profile: local-demo | team-prod` 及已注册引擎列表）。

### 4.2 认证与注册（Auth，支持 5A 混合访问模型）
- `POST /api/v1/auth/register`：新用户注册（创建账号并归入默认或指定团队，立即签发会话 Cookie；云端版可通过配置控制是否开放自由注册或邀请码注册）。
- `POST /api/v1/auth/login`：邮箱密码登录。
- `POST /api/v1/auth/demo-login`：仅当 `APP_PROFILE=local-demo` 且启用免登演示开关时开放，一键登录预置演示账号。
- `POST /api/v1/auth/logout`：注销并吊销服务端 Session。
- `GET /api/v1/auth/me`：获取当前登录账号、角色与团队信息。

### 4.3 免登录公开展厅与公开基准（Public Showcase & Benchmark，Guest 可访问）
- `GET /api/v1/showcase/scenes`：分页列出已公开精选的多空间 3DGS/点云展示条目（含来源标签、缩略图、核心指标摘要）。
- `GET /api/v1/showcase/scenes/{showcase_id}`：获取单个公开场景详情、关联公开资产下载入口（GLB / SOG / PLY）。
- `GET /api/v1/showcase/benchmarks`：获取公开学术基准对比概览（多配方、多场景指标汇总）。

### 4.4 场景、多源采集与视频抽帧（Scenes, Assets & Videos，需登录）
- `GET /api/v1/scenes` / `POST /api/v1/scenes` / `GET /api/v1/scenes/{id}` / `PATCH /api/v1/scenes/{id}`
- `POST /api/v1/scenes/{id}/archive` / `POST /api/v1/scenes/{id}/restore`
- `POST /api/v1/scenes/{id}/publish` / `POST /api/v1/scenes/{id}/unpublish`（Admin 发布/撤下至公开展厅）
- `POST /api/v1/scenes/{id}/import-public/{showcase_id}`（一键将公开数据集/样例克隆导入个人工作台进行二次补拍或对比重建）
- `POST /api/v1/scenes/{id}/assets`（支持图片上传 + 仿真相机 `sim_pose_json` 与 `origin_kind` 元数据）
- `GET /api/v1/scenes/{id}/assets` / `DELETE /api/v1/scenes/{id}/assets/{asset_id}` / `GET /api/v1/scenes/{id}/assets/{asset_id}/uploads`
- `GET /api/v1/assets/{asset_id}/file`（校验公开或团队权限后输出原图）
- `POST /api/v1/scenes/{id}/videos` / `GET /api/v1/scenes/{id}/videos` / `POST /api/v1/scenes/{id}/videos/{video_id}/import`

### 4.5 批次冻结与双载体 NBV 仿真（Revisions & Embodied Sim，需登录）
- `POST /api/v1/scenes/{id}/revisions` / `GET /api/v1/scenes/{id}/revisions`
- `GET /api/v1/sim/carriers`：返回可用仿真载体模板清单（6-DoF 机械臂 / 仿生蛇形及其 URDF/GLTF 模型元数据与运动学参数范围）。
- `POST /api/v1/sim/nbv/plan`：提交当前已采位姿序列、载体类型（`arm` / `snake`）、当前状态与候选预算，实时调用 `EmbodiedNBVEngine` 返回推荐下一最优机位、关节角/高度指令、预期信息增益与 30%–60% 共视窗得分。

### 4.6 模型配方、作业调度与学术评测实验室（Recipes, Jobs & Benchmarks，需登录）
- `GET /api/v1/recipes` / `POST /api/v1/recipes`（查询可用模型配方、最低显存要求、可调超参 Schema；管理员可注册 Round 2 新配方）。
- `GET /api/v1/workers`：查看当前在线计算节点列表及硬件能力（`mock` / `local-4060-8gb` / `cloud-h200`）。
- `POST /api/v1/jobs` / `POST /api/v1/jobs/{job_id}/rerun` / `POST /api/v1/jobs/{job_id}/cancel`
- `GET /api/v1/scenes/{id}/jobs` / `GET /api/v1/jobs/{job_id}`
- `GET /api/v1/scenes/{id}/revisions/{revision_id}/results`（按作业类型返回当前默认成功结果及历史运行列表）
- `GET /api/v1/artifacts/{artifact_id}/download`（支持 `Range` 分片下载 GLB/PLY/SOG/日志/评测文件）
- `GET /api/v1/benchmarks/reports` / `POST /api/v1/benchmarks/compare`（查询多作业、多配方的 PSNR/SSIM/强边缘 MAE 评测报告，生成同视角对比数据集与 CSV/JSON/MD 导出）。

### 4.7 内部算力节点协议（Internal Worker Pull API，仅限 `X-Worker-Token`）
- `POST /api/v1/internal/workers/register`
- `POST /api/v1/internal/workers/heartbeat`
- `POST /api/v1/internal/workers/claim`（携带节点能力画像匹配可执行的队列任务）
- `GET /api/v1/internal/workers/jobs/{job_id}/bundle`（拉取输入清单与输入原图/关联参考产物）
- `POST /api/v1/internal/workers/jobs/{job_id}/lease`（续租与进度上报）
- `POST /api/v1/internal/workers/jobs/{job_id}/artifacts`（分件上传产出文件并校验 SHA-256）
- `POST /api/v1/internal/workers/jobs/{job_id}/complete` / `POST /api/v1/internal/workers/jobs/{job_id}/fail`

---

## 5. OpenAPI 契约驱动前端类型工作流

1. 后端通过 `python -m src.backend.tools.export_openapi` 导出标准 `openapi.json`。
2. 前端通过 `openapi-typescript` 生成只读类型文件 `src/web/src/services/api/schema.d.ts`。
3. 每次修改后端 Schema 后必须同步重新生成前端类型并运行 `tsc --noEmit`，在编译期拦截前后端字段漂移。
