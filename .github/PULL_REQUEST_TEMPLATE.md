## 变更摘要

<!-- 简要说明本次 PR 解决的问题、涉及的业务域或算法模块 -->

## 关联议题

Closes #

## 变更类型

- [ ] 新特性 / 新算法模块 (`feat`)
- [ ] 缺陷修复 (`fix`)
- [ ] 性能 / 显存优化 (`perf`)
- [ ] 架构重构 (`refactor`)
- [ ] 文档 / 基准实验补充 (`docs`)

## 架构与质量门禁自检

- [ ] 后端改动严格遵守五层 DDD 隔离（路由层无 SQL/推理，`src/engines/` 零 Web/DB 依赖）
- [ ] 若修改后端 Schema，已同步更新 `docs/architecture/openapi.v1.json` 与 `src/web/src/services/api/schema.d.ts`
- [ ] 前端测试与构建通过：`npm --prefix src/web run test && npm --prefix src/web run build`（含 `check-viewer-chunks.mjs`）
- [ ] 后端静态检查与测试通过：`ruff`、`mypy`、`pytest`、`unittest`
- [ ] 未提交本机绝对路径、`.env` 密钥或超大型临时训练产物
