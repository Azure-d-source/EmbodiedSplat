# Contributing to EmbodiedSplat (行视棱境)

<p>
  <strong>🌐 Language:</strong> English (Default) · See <a href="README_zh.md">README_zh.md</a> for Chinese project overview.
</p>

Thank you for contributing to **EmbodiedSplat**—whether you are advancing active viewpoint planning, `SE-DGS` geometry regularization, full-stack platform reliability, or embodied hardware integration. Please review the architectural boundaries and quality gates below before opening a pull request.

---

## 1. Architectural Boundaries (Strict)

1. **5-Layer Backend DDD Isolation (`src/backend/`)**:
   `interfaces/http/v1/` route handlers must never issue raw SQL queries or invoke ML workers directly. All orchestration flows through `application/` services and `infrastructure/db/repositories/`.
2. **Web/DB-Free Vision & Engine Layers (`src/engines/` & `src/workers/`)**:
   Core algorithms and `ModelAdapter` implementations must never import FastAPI, SQLAlchemy, or frontend code—preserving standalone CLI reproducibility and distributed Pull-Mode GPU worker portability.
3. **OpenAPI-First Schema Sync**:
   Whenever Pydantic contracts in `src/backend/schemas/` change, regenerate both the OpenAPI spec and TypeScript client types:
   ```bash
   python -m src.backend.tools.export_openapi --output docs/architecture/openapi.v1.json
   npm --prefix src/web run gen:api
   ```
4. **Lazy-Loaded 3D Bundles (`src/web/`)**:
   `Three.js` and `SuperSplat` wrappers are restricted to `src/web/src/engine3d/` and must remain dynamically imported so the main bundle stays lightweight (enforced by `scripts/check-viewer-chunks.mjs`).
5. **Immutable Provenance & Lineage**:
   Never mix distinct physical layouts into a single frozen `Revision`, and never overwrite historical benchmark runs or SHA-256 provenance manifests.

---

## 2. Local Verification Gate (Run Before Every PR)

```bash
# 1. Frontend unit tests, TypeScript check, production build & Three.js lazy-chunk guard
npm --prefix src/web run test
npm --prefix src/web run build

# 2. Backend lint, static typing, full test suite & core algorithm tests
ruff check src/backend src/engines src/worker_agent tests/unit tests/integration tests/e2e
mypy src/backend src/engines src/worker_agent
pytest -v
python -m unittest discover -s tests -q
```

---

## 3. Commit Message Convention

We follow [Conventional Commits](https://www.conventionalcommits.org/):
- `feat(scope): ...` — New algorithm module, model recipe, hardware integration, or platform view
- `fix(scope): ...` — Bug fix or numerical boundary correction
- `perf(scope): ...` — GPU VRAM optimization, rasterization speedup, or bundle size reduction
- `docs(scope): ...` — Technical preprint, benchmark reports, architecture docs, or README updates
- `refactor(scope): ...` — Structural cleanup without behavior changes
- `test(scope): ...` — Unit, integration, or end-to-end test additions
