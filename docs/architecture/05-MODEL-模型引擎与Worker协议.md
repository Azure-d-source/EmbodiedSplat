# 05 · 模型引擎层与 Worker 调度协议

**文档状态**：Draft for Review  
**关联文档**：[架构中心](README.md) · [技术选型决策](01-ADR-技术选型决策记录.md) · [API 契约](04-API-接口与响应规范.md)

---

## 1. 解决的核心痛点

1. **算法与 Web/OS 彻底解耦**：模型推理与几何算法不再散落在脚本与路由之间，而是收敛于独立的 `src/engines/` 包。
2. **本地 4060（8 GB）与云端 H200 显存鸿沟管理**：不同重建模型显存门槛不同（如 Round 2 重型 3DGS/DN 训练配方可能无法直接跑在本地 4060 8 GB 上）。通过**配方能力声明 + Worker 硬件能力路由**，让 4060 跑得动的任务本地算、跑不动的自动交由云端 GPU Worker 或导入预计算产物，**浏览端统一消费轻量 SOG（1–5 MB），任何机器流畅交互**。
3. **无 GPU 可测试性**：提供内置确定性 `MockEngine`，CI 或纯 CPU 开发机也能 100% 跑通所有任务类型全流程。

---

## 2. 统一 `ModelAdapter` 抽象契约

```python
# 概念接口契约（位于 src/engines/contracts.py）
class ModelAdapter(Protocol):
    engine_key: str

    def capability_spec(self) -> EngineCapabilitySpec:
        """声明所需最低显存、是否必需 GPU、支持的任务类型与可调参数 Schema。"""

    def validate_inputs(self, job_input: EngineExecutionInput) -> None:
        """执行前输入完整性与格式校验，失败抛出明确 EngineValidationError。"""

    def execute(
        self,
        job_input: EngineExecutionInput,
        on_progress: Callable[[int, str], None] | None = None,
    ) -> EngineExecutionResult:
        """同步执行核心算法并输出标准产物清单、指标摘要与运行时遥测。"""
```

### 已内置核心引擎清单

| `engine_key` | 对应现有核心资产 | 默认最低显存 | 职责与核心输出 |
| --- | --- | --- | --- |
| `mock_pipeline` | 新建确定性引擎 | 0 GB (CPU) | 为 `point_cloud` / `purify` / `splat_3dgs` / `eval` 生成合法有效但极轻量的 GLB / PLY / SOG / Eval JSON（耗时 < 1 s） |
| `da3_pointcloud` | `src/workers/point_cloud.py` | 4 GB (可用 Mock 降级) | DA3-BASE 多视角点云融合、深度可视化图与可选 `raw.npz` |
| `da3_purify_sim3` | `src/workers/da3_to_colmap_init.py` | 2 GB (CPU/GPU) | 深度断层剔除 + 多视重投影一致性 + 确定性体素采样 + RANSAC Sim3 注入 COLMAP `sparse/0` |
| `brush_3dgs` | `src/workers/reconstruct_gaussians.py` | 6 GB (本地 4060 可运行) | PyCOLMAP 增量配准 + Brush v0.3.0 3DGS 训练 + SplatTransform SOG 压缩 |
| `cloud_round2_3dgs` | 第二轮 H200 训练产物适配预留 | 24+ GB (仅云端 GPU Worker 领单) | 支持 Round 2 Edge-Aware 3DGS / Splatfacto / DN-Splatter 新配方热插拔 |
| `embodied_nbv` | `src/workers/embodied_nbv.py` | 0 GB (CPU 毫秒级) | 六轴机械臂 IK + 仿生蛇形双高度运动学 + 体素盲区与 30%–60% SfM 共视窗规划 |
| `render_evaluator` | `src/workers/evaluate_renderings.py` | 0 GB (CPU) | 固定留出视角 PSNR / SSIM / 强边缘 MAE 计算与对比报表输出 |

---

## 3. 参数化配方（`Recipe`）与 Round 2 热插拔机制

每个配方在数据库 `model_recipes` 中注册，包含以下关键属性（示例）：
```json
{
  "recipe_id": "rec_edge_aware_r2_v1",
  "job_kind": "splat",
  "name": "Edge-Aware 3DGS (Round 2)",
  "version": "r2.1.0",
  "engine_key": "cloud_round2_3dgs",
  "min_vram_gb": 24,
  "default_params": {
    "steps": 15000,
    "ssim_weight": 0.40,
    "da3_purify_mode": "edge-preserving",
    "target_init_points": 25000,
    "pose_opt": "SO3xR3"
  }
}
```
- **如何接入后续 Round 2 新模型**：无需修改 API 路由、数据库结构或前端页面，只需：① 在 `src/engines/adapters/` 新增或扩展 Adapter（读取新权重与超参）；② 在 `ModelRegistry` / 数据库注册一条新 `Recipe`；③ 工作台下拉菜单、Worker 领单路由与学术对比实验台立即原生识别该新模型版本。

---

## 4. 算力能力路由矩阵（Capability Routing）

| `WorkerNode` 配置模式 | 硬件画像 `vram_gb` | 可领取配方范围 | 典型应用场景 |
| --- | --- | --- | --- |
| `mock-worker` | `0`（标记 `is_mock=true`） | 仅允许显式选择测试/Mock 配方，或环境变量 `ALLOW_MOCK_FALLBACK=true` 时的全量流程 | 12.2 前无 GPU 演示验证、CI 自动化回归测试 |
| `local-rtx4060` | `8` GB | `da3_pointcloud`、`da3_purify_sim3`、`brush_3dgs`（`min_vram_gb <= 8`）、`render_evaluator` | 12.2 本地实机联调、现场答辩可控演示 |
| `cloud-gpu-node`（4090 / H200） | `24`–`141` GB | 全量配方，含 Round 2 高显存重型模型 | 12.8 云端部署后按需挂载算力节点完成高精重建 |

---

## 5. Worker Pull 模式全生命周期时序图

```mermaid
sequenceDiagram
    participant API as 后端服务 (/api/v1/internal/workers)
    participant DB as SQLite / PostgreSQL
    participant WA as Worker Agent (本地4060 / 云GPU / Mock)
    participant ENG as ModelRegistry & Adapter

    WA->>API: POST /register (worker_name, vram_gb, supported_engines)
    API->>DB: 记录或更新 WorkerNode 状态
    loop 每 5 秒轮询
        WA->>API: POST /claim (worker_id, vram_gb, engines)
        API->>DB: 筛选 Queued 且 min_vram_gb <= worker.vram_gb 的最早作业并加锁更新为 Running
        API-->>WA: 返回 job_id, recipe_params, lease_expires_at (无任务返回 null)
    end
    WA->>API: GET /jobs/{job_id}/bundle (下载输入照片清单与文件)
    WA->>ENG: 调用 ModelRegistry.execute(engine_key, params)
    loop 执行期间定期心跳
        WA->>API: POST /jobs/{job_id}/lease (续租 + 进度百分比)
    end
    alt 执行成功
        WA->>API: POST /jobs/{job_id}/artifacts (上传 GLB/PLY/SOG/Eval 并校验 SHA-256)
        WA->>API: POST /jobs/{job_id}/complete (写入指标摘要与耗时)
        API->>DB: 标记 Succeeded，若含评测报告则同步写入 evaluation_reports
    else 执行失败
        WA->>API: POST /jobs/{job_id}/fail (error_code, traceback 摘要)
        API->>DB: 标记 Failed，保留排队/失败前旧版成功产物不受影响
    end
```

> **孤儿任务自动回收（Lease Reaper）**：API 后台定期扫描 `status == 'running'` 且 `lease_expires_at < now()` 的僵尸任务，自动释放租约重回 `queued`（超过最大重试次数则标记 `failed` 并发出明确错误码 `WORKER_LEASE_EXPIRED`），防止计算节点意外断电导致界面永久卡死在“运行中”。
