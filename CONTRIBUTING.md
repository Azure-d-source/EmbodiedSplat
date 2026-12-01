# 贡献指南（Contributing to 行视棱境 / EmbodiedSplat）

欢迎参与 **行视棱境（EmbodiedSplat）** 的算法研究、工程架构优化与硬件载体拓展。提交代码前请阅读本指南，确保架构边界与质量门禁保持一致。

---

## 1. 架构分层红线（请务必遵守）

1. **后端五层隔离（`src/backend/`）**：`interfaces/http/v1` 路由层禁止直接编写 SQL 查询或触发模型推理；所有业务逻辑通过 `application/` 服务层与 `infrastructure/db/repositories/` 仓储层协作完成。
2. **算法引擎零 Web 依赖（`src/engines/` & `src/workers/`）**：视觉算法与 `ModelAdapter` 禁止导入 FastAPI、SQLAlchemy 或前端状态模块，确保独立 CLI 复现与 Pull-Mode Worker 复用。
3. **契约优先（OpenAPI-First）**：凡修改 `src/backend/schemas/` 下的 Pydantic 模型，必须重新导出 OpenAPI 契约并同步前端 TypeScript 类型：
   ```powershell
   .\.venv\Scripts\python.exe -m src.backend.tools.export_openapi --output docs/architecture/openapi.v1.json
   npm --prefix src/web run gen:api
   ```
4. **前端 3D 渲染按需懒加载（`src/web/`）**：`Three.js` 仅允许在 `src/web/src/engine3d/` 的点云与虚拟相机组件内动态加载，禁止将其打包进主入口 chunk（由 `scripts/check-viewer-chunks.mjs` 自动拦截）。
5. **数据血缘与批次不可变**：同一场景不同物体布局严禁混入同一个冻结 `Revision`，严禁覆盖历史成功运行产物。

---

## 2. 本地验证门禁（PR 合并前必跑）

```powershell
# 1. 前端单测、类型检查、生产构建与 Three.js chunk 校验
npm --prefix src/web run test
npm --prefix src/web run build

# 2. 后端代码规范、静态类型检查与全套测试
ruff check src/backend src/engines src/worker_agent tests/unit tests/integration tests/e2e
.\.venv\Scripts\python.exe -m mypy src/backend src/engines src/worker_agent
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\python.exe -m unittest discover -s tests -q
```

---

## 3. 提交信息规范（Conventional Commits）

请使用简洁、语义化的提交前缀：
- `feat(scope): ...` — 新功能、新算法模块或新平台视图
- `fix(scope): ...` — 缺陷修复或数值边界修正
- `perf(scope): ...` — 推理/渲染性能或显存优化
- `docs(scope): ...` — 架构文档、实验报告与 README 更新
- `refactor(scope): ...` — 不改变外部行为的代码结构重构
- `test(scope): ...` — 单元、集成或 E2E 测试补充
