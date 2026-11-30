"""Central ModelRegistry, Recipe definitions, and Hardware Capability Router."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from .adapters.embodied_nbv import EmbodiedNBVAdapter
from .adapters.mock_engine import MockPipelineAdapter
from .adapters.vision_cli import (
    Brush3DGSAdapter,
    DA3PointCloudAdapter,
    DA3PurifySim3Adapter,
    RenderEvaluatorAdapter,
)
from .contracts import HardwareProfile, JobKind, ModelAdapter
from .errors import EngineNotFoundError


class RecipeSpec(BaseModel):
    """Versioned model recipe defining engine binding and minimum VRAM requirement."""

    model_config = ConfigDict(frozen=True)

    recipe_id: str
    job_kind: JobKind
    name: str
    version: str
    engine_key: str
    min_vram_gb: int = Field(ge=0)
    default_params: dict[str, Any] = Field(default_factory=dict)
    is_active: bool = True


class CapabilityMatchResult(BaseModel):
    """Outcome of matching a recipe against a worker node's hardware profile."""

    model_config = ConfigDict(frozen=True)

    eligible: bool
    reason: str


class ModelRegistry:
    """In-memory registry for model adapters, recipes, and capability routing."""

    def __init__(self) -> None:
        self._adapters: dict[str, ModelAdapter] = {}
        self._recipes: dict[str, RecipeSpec] = {}

    def register_adapter(self, adapter: ModelAdapter) -> None:
        self._adapters[adapter.engine_key] = adapter

    def get_adapter(self, engine_key: str) -> ModelAdapter:
        adapter = self._adapters.get(engine_key)
        if adapter is None:
            raise EngineNotFoundError(f"Model adapter '{engine_key}' is not registered")
        return adapter

    def list_adapters(self) -> list[ModelAdapter]:
        return [self._adapters[k] for k in sorted(self._adapters)]

    def register_recipe(self, recipe: RecipeSpec) -> None:
        self._recipes[recipe.recipe_id] = recipe

    def get_recipe(self, recipe_id: str) -> RecipeSpec:
        recipe = self._recipes.get(recipe_id)
        if recipe is None:
            raise EngineNotFoundError(f"Recipe '{recipe_id}' is not registered")
        return recipe

    def list_recipes(
        self,
        job_kind: JobKind | None = None,
        active_only: bool = True,
    ) -> list[RecipeSpec]:
        items = list(self._recipes.values())
        if active_only:
            items = [item for item in items if item.is_active]
        if job_kind is not None:
            items = [item for item in items if item.job_kind == job_kind]
        return sorted(items, key=lambda item: (item.job_kind, item.min_vram_gb, item.recipe_id))

    def can_worker_execute(
        self,
        recipe: RecipeSpec,
        hardware: HardwareProfile,
        allow_mock_fallback: bool = False,
    ) -> CapabilityMatchResult:
        if not recipe.is_active:
            return CapabilityMatchResult(eligible=False, reason="recipe_inactive")

        if hardware.is_mock:
            if recipe.engine_key == "mock_pipeline":
                return CapabilityMatchResult(eligible=True, reason="matched_mock_recipe")
            if allow_mock_fallback and "mock_pipeline" in hardware.supported_engines:
                return CapabilityMatchResult(eligible=True, reason="matched_mock_fallback")
            return CapabilityMatchResult(eligible=False, reason="mock_fallback_disabled")

        if recipe.engine_key not in hardware.supported_engines:
            return CapabilityMatchResult(
                eligible=False,
                reason=f"engine_unsupported:{recipe.engine_key}",
            )

        if hardware.vram_gb < recipe.min_vram_gb:
            return CapabilityMatchResult(
                eligible=False,
                reason=f"insufficient_vram:{hardware.vram_gb}GB<{recipe.min_vram_gb}GB",
            )

        return CapabilityMatchResult(eligible=True, reason="matched_hardware")


def create_default_registry() -> ModelRegistry:
    """Create registry populated with built-in adapters and default v2 seed recipes."""
    registry = ModelRegistry()
    registry.register_adapter(MockPipelineAdapter())
    registry.register_adapter(EmbodiedNBVAdapter())
    registry.register_adapter(DA3PointCloudAdapter())
    registry.register_adapter(DA3PurifySim3Adapter())
    registry.register_adapter(Brush3DGSAdapter())
    registry.register_adapter(RenderEvaluatorAdapter())

    seed_recipes = [
        RecipeSpec(
            recipe_id="mock-point-cloud-v1",
            job_kind=JobKind.POINT_CLOUD,
            name="Mock 多视角点云融合",
            version="1.0.0",
            engine_key="mock_pipeline",
            min_vram_gb=0,
            default_params={"target_points": 2048},
        ),
        RecipeSpec(
            recipe_id="mock-splat-v1",
            job_kind=JobKind.SPLAT,
            name="Mock 3DGS 快速闭环验证",
            version="1.0.0",
            engine_key="mock_pipeline",
            min_vram_gb=0,
            default_params={"steps": 200},
        ),
        RecipeSpec(
            recipe_id="da3-point-cloud-v1",
            job_kind=JobKind.POINT_CLOUD,
            name="DA3-BASE 多视角点云融合",
            version="1.0.0",
            engine_key="da3_pointcloud",
            min_vram_gb=4,
            default_params={"with_depth": True, "with_raw": True},
        ),
        RecipeSpec(
            recipe_id="da3-purify-edge-v1",
            job_kind=JobKind.DA3_PURIFY,
            name="保边型 DA3 几何净化 + Sim3 注入",
            version="1.0.0",
            engine_key="da3_purify_sim3",
            min_vram_gb=2,
            default_params={"mode": "edge-preserving", "target_points": 25000, "seed": 42},
        ),
        RecipeSpec(
            recipe_id="brush-3dgs-local-v1",
            job_kind=JobKind.SPLAT,
            name="Brush 3DGS 本地基线 (RTX 4060 8GB)",
            version="0.3.0",
            engine_key="brush_3dgs",
            min_vram_gb=6,
            default_params={"steps": 8000, "ssim_weight": 0.2},
        ),
        RecipeSpec(
            recipe_id="edge-aware-3dgs-r2",
            job_kind=JobKind.SPLAT,
            name="Edge-Aware 3DGS Round 2 (云端 GPU)",
            version="2.0.0",
            engine_key="cloud_round2_3dgs",
            min_vram_gb=24,
            default_params={
                "steps": 15000,
                "ssim_weight": 0.4,
                "da3_purify_mode": "edge-preserving",
                "pose_opt": "SO3xR3",
            },
        ),
        RecipeSpec(
            recipe_id="render-eval-v1",
            job_kind=JobKind.EVALUATE,
            name="留出视角 PSNR / SSIM / 强边缘 MAE 评测",
            version="1.0.0",
            engine_key="render_evaluator",
            min_vram_gb=0,
            default_params={},
        ),
        RecipeSpec(
            recipe_id="embodied-nbv-v1",
            job_kind=JobKind.NBV_PLAN,
            name="双载体 Embodied-NBV 下一最优视角规划",
            version="1.0.0",
            engine_key="embodied_nbv",
            min_vram_gb=0,
            default_params={"carrier": "snake", "total_budget": 12, "plan_stride": 4},
        ),
    ]
    for recipe in seed_recipes:
        registry.register_recipe(recipe)
    return registry
