"""Central ModelRegistry, Recipe definitions, and Hardware Capability Router."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from .adapters.embodied_nbv import EmbodiedNBVAdapter
from .adapters.mock_engine import MockPipelineAdapter
from .adapters.se_dgs import SEDGSAdapter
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
    description: str = ""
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
    registry.register_adapter(SEDGSAdapter())
    registry.register_adapter(RenderEvaluatorAdapter())

    seed_recipes = [
        RecipeSpec(
            recipe_id="mock-point-cloud-v1",
            job_kind=JobKind.POINT_CLOUD,
            name="Mock 多视角点云回放",
            version="1.0.0",
            engine_key="mock_pipeline",
            min_vram_gb=0,
            default_params={"target_points": 2048},
            description="无 GPU 环境下的确定性点云资产回放配方，用于离线流程验证。",
        ),
        RecipeSpec(
            recipe_id="mock-splat-v1",
            job_kind=JobKind.SPLAT,
            name="Mock 3DGS 快速闭环回放",
            version="1.0.0",
            engine_key="mock_pipeline",
            min_vram_gb=0,
            default_params={"steps": 200},
            description="无 GPU 环境下的确定性 3DGS 资产回放配方，用于全栈闭环回归。",
        ),
        RecipeSpec(
            recipe_id="da3-point-cloud-v1",
            job_kind=JobKind.POINT_CLOUD,
            name="DA3-BASE 多视角点云推理",
            version="1.0.0",
            engine_key="da3_pointcloud",
            min_vram_gb=4,
            default_params={"with_depth": True, "with_raw": True},
            description=(
                "冻结上游 DA3-BASE 推理多视角相对深度与原生置信度"
                "并导出 .glb 点云与 raw.npz。"
            ),
        ),
        RecipeSpec(
            recipe_id="da3-purify-edge-v1",
            job_kind=JobKind.DA3_PURIFY,
            name="保边型 DA3 几何净化 + Sim3 注入",
            version="1.0.0",
            engine_key="da3_purify_sim3",
            min_vram_gb=2,
            default_params={"mode": "edge-preserving", "target_points": 25000, "seed": 42},
            description=(
                "深度梯度断层剔除 + 置信度门控 + RANSAC Umeyama Sim3 "
                "无损写入 COLMAP sparse/0。"
            ),
        ),
        RecipeSpec(
            recipe_id="brush-3dgs-local-v1",
            job_kind=JobKind.SPLAT,
            name="Brush 3DGS 本地基线 (RTX 4060 8GB)",
            version="0.3.0",
            engine_key="brush_3dgs",
            min_vram_gb=6,
            default_params={"steps": 8000, "ssim_weight": 0.2},
            description="PyCOLMAP 标定 + Brush v0.3.0 本地基线训练并压缩为 .sog。",
        ),
        RecipeSpec(
            recipe_id="se-dgs-gsplat-v1",
            job_kind=JobKind.SPLAT,
            name="SE-DGS v1.5 有符号多视证据双粒度 3DGS (主力推荐)",
            version="1.5.0",
            engine_key="se_dgs_gsplat",
            min_vram_gb=6,
            default_params={
                "steps": 7000,
                "lambda_metric": 0.20,
                "lambda_ordinal": 0.05,
                "lambda_surface": 0.01,
                "eta_max": 0.70,
                "min_parallax_deg": 12.0,
                "max_good_deg": 75.0,
                "photo_sigma": 0.10,
                "vis_norm_mode": "auto",
                "auto_corr_floor": 0.25,
                "min_visible_score": 0.60,
                "min_vis_agree_ratio": 0.55,
                "surface_alpha_threshold": 0.0,
                "ordinal_strides": [4, 8, 16],
            },
            description=(
                "核心自研模型层：B1 SE-Gate 三态证据路由"
                "（有向残差+视差带通+光度一致性+Opt A 低重叠自适应）"
                " + B2 在线协同退火 + C DMOS 三路解耦几何损失"
                "（Metric Huber / Multi-stride Ordinal / Edge-Normal），"
                "同时产出 .sog/.glb 与 SE-Gate 三态可视化图。"
            ),
        ),
        RecipeSpec(
            recipe_id="edge-aware-3dgs-r2",
            job_kind=JobKind.SPLAT,
            name="SE-DGS Cloud 24GB+ 扩展配方 (云端高显存路由)",
            version="2.0.0",
            engine_key="cloud_round2_3dgs",
            min_vram_gb=24,
            default_params={
                "steps": 15000,
                "ssim_weight": 0.4,
                "da3_purify_mode": "edge-preserving",
                "pose_opt": "SO3xR3",
            },
            description="面向 24GB+ 云端 GPU（H200/A100）能力路由的高步数扩展配方规格。",
        ),
        RecipeSpec(
            recipe_id="render-eval-v1",
            job_kind=JobKind.EVALUATE,
            name="留出视角 PSNR / SSIM / 强边缘 MAE 评测",
            version="1.0.0",
            engine_key="render_evaluator",
            min_vram_gb=0,
            default_params={},
            description="基于留出测试视角计算 PSNR、SSIM 与强边缘深度 MAE 并生成评测报告。",
        ),
        RecipeSpec(
            recipe_id="embodied-nbv-v1",
            job_kind=JobKind.NBV_PLAN,
            name="双载体 Embodied-NBV 下一最优视角规划",
            version="1.0.0",
            engine_key="embodied_nbv",
            min_vram_gb=0,
            default_params={"carrier": "rover", "total_budget": 12, "plan_stride": 4},
            description=(
                "联合未观测体素增益、入射角不确定性、25%-70% SfM 共视窗"
                "与机械臂/小车运动学代价的贪心视角规划。"
            ),
        ),
    ]
    for recipe in seed_recipes:
        registry.register_recipe(recipe)
    return registry
