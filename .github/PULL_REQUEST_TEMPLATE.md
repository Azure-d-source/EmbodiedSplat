## Summary

<!-- Briefly describe the problem solved, feature added, or research module updated -->

## Related Issue

Closes #

## Type of Change

- [ ] New feature / algorithm module (`feat`)
- [ ] Bug fix or numerical boundary fix (`fix`)
- [ ] Performance / VRAM / bundle optimization (`perf`)
- [ ] Refactoring without behavior change (`refactor`)
- [ ] Documentation / benchmarks / preprint update (`docs`)

## Architecture & Quality Gate Checklist

- [ ] Backend changes preserve strict 5-layer DDD isolation (no SQL/inference in HTTP routes; `src/engines/` & `src/workers/` remain web/DB-free)
- [ ] If backend Pydantic schemas changed, `docs/architecture/openapi.v1.json` and `src/web/src/services/api/schema.d.ts` are synchronized
- [ ] Frontend tests and build pass: `npm --prefix src/web run test && npm --prefix src/web run build` (including Three.js lazy-chunk check)
- [ ] Backend static checks and tests pass: `ruff`, `mypy`, `pytest`, and `unittest`
- [ ] No absolute local paths, `.env` secrets, or oversized raw training artifacts committed
