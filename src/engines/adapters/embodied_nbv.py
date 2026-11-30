"""Embodied-NBV dual-carrier adapter wrapping verified arm & snake kinematics."""

from __future__ import annotations

import hashlib
import json
import time
from dataclasses import asdict, dataclass
from typing import Any

from src.workers import embodied_nbv as _nbv

from ..contracts import (
    ArtifactSpec,
    EngineCapabilitySpec,
    EngineExecutionInput,
    EngineExecutionResult,
    JobKind,
    ProgressCallback,
)
from ..errors import EngineValidationError


@dataclass(frozen=True)
class CarrierTemplateSpec:
    """Declarative metadata describing a pure-vision embodied simulation carrier."""

    carrier_id: str
    display_name: str
    description: str
    pure_vision_only: bool
    supports_grasping: bool
    supported_model_formats: tuple[str, ...]
    default_model_ref: str
    postures: tuple[dict[str, Any], ...]


CARRIER_CATALOG: dict[str, CarrierTemplateSpec] = {
    "arm": CarrierTemplateSpec(
        carrier_id="arm",
        display_name="6-DoF 眼在手机械臂 (纯视觉主动感知)",
        description=(
            "六轴眼在手机械臂解析逆运动学载体，覆盖 low(0.18m)/mid(0.36m)/overhead(0.56m) "
            "三档工作姿态，聚焦主动视点规划，不涉物理抓取。"
        ),
        pure_vision_only=True,
        supports_grasping=False,
        supported_model_formats=("urdf", "gltf", "glb"),
        default_model_ref="ur5e_eye_in_hand_visual",
        postures=(
            {"name": "low", "height_m": 0.18, "radius_m": 0.79},
            {"name": "mid", "height_m": 0.36, "radius_m": 0.79},
            {"name": "overhead", "height_m": 0.56, "radius_m": 0.62},
        ),
    ),
    "snake": CarrierTemplateSpec(
        carrier_id="snake",
        display_name="仿生蛇形双高度载体 (0.18m ↔ 0.36m)",
        description=(
            "支持 0.18m 贴地低姿穿行与 0.36m 原地抬头切换的仿生蛇形空间视觉载体，"
            "兼具窄缝切入与俯仰互补能力。"
        ),
        pure_vision_only=True,
        supports_grasping=False,
        supported_model_formats=("urdf", "gltf", "glb"),
        default_model_ref="bionic_snake_dual_height",
        postures=(
            {"name": "low", "height_m": 0.18, "radius_m": 0.79},
            {"name": "raised", "height_m": 0.36, "radius_m": 0.79},
        ),
    ),
}


def _build_kinematics(carrier: str) -> Any:
    if carrier == "arm":
        return _nbv.ArmKinematics()
    if carrier == "snake":
        return _nbv.SnakeKinematics()
    raise EngineValidationError(f"Unsupported carrier '{carrier}'; expected 'arm' or 'snake'")


class EmbodiedNBVAdapter:
    """Adapter exposing Embodied-NBV trajectory planning for dual carriers."""

    engine_key: str = "embodied_nbv"

    def __init__(self) -> None:
        self._planner_cache: dict[tuple[str, float, int], Any] = {}

    def capability_spec(self) -> EngineCapabilitySpec:
        return EngineCapabilitySpec(
            engine_key=self.engine_key,
            display_name="Dual-Carrier Embodied-NBV Planner",
            supported_kinds=(JobKind.NBV_PLAN,),
            min_vram_gb=0,
            requires_gpu=False,
            is_mock=False,
            param_schema={
                "type": "object",
                "properties": {
                    "carrier": {"type": "string", "enum": ["arm", "snake"], "default": "snake"},
                    "total_budget": {"type": "integer", "minimum": 1, "maximum": 36, "default": 12},
                    "voxel_m": {"type": "number", "default": 0.008},
                    "plan_stride": {"type": "integer", "minimum": 1, "maximum": 12, "default": 4},
                },
            },
        )

    def _get_planner(self, carrier: str, voxel_m: float, plan_stride: int) -> Any:
        key = (carrier, round(voxel_m, 5), plan_stride)
        cached = self._planner_cache.get(key)
        if cached is not None:
            return cached
        kinematics = _build_kinematics(carrier)
        planner = _nbv.EmbodiedNBVPlanner(
            kinematics,
            voxel_m=voxel_m,
            plan_stride=plan_stride,
        )
        self._planner_cache[key] = planner
        return planner

    def list_carriers(self) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        for spec in CARRIER_CATALOG.values():
            kinematics = _build_kinematics(spec.carrier_id)
            candidates = [asdict(c) for c in kinematics.candidates()]
            results.append(
                {
                    "carrier_id": spec.carrier_id,
                    "display_name": spec.display_name,
                    "description": spec.description,
                    "pure_vision_only": spec.pure_vision_only,
                    "supports_grasping": spec.supports_grasping,
                    "supported_model_formats": list(spec.supported_model_formats),
                    "default_model_ref": spec.default_model_ref,
                    "postures": list(spec.postures),
                    "candidate_count": len(candidates),
                    "sample_candidates": candidates[:6],
                }
            )
        return results

    def plan_trajectory(
        self,
        *,
        carrier: str,
        seed_pose_ids: list[str] | None = None,
        total_budget: int = 8,
        voxel_m: float = 0.01,
        plan_stride: int = 4,
    ) -> dict[str, Any]:
        if carrier not in CARRIER_CATALOG:
            raise EngineValidationError(f"Unsupported carrier '{carrier}'")
        if total_budget < 1 or total_budget > 36:
            raise EngineValidationError("total_budget must be between 1 and 36")

        planner = self._get_planner(carrier, voxel_m, plan_stride)
        all_candidates = list(planner.all_candidates)
        by_id = {cand.pose_id: cand for cand in all_candidates}

        if seed_pose_ids:
            seeds = []
            for pid in seed_pose_ids:
                cand = by_id.get(pid)
                if cand is None:
                    raise EngineValidationError(
                        f"Unknown seed_pose_id '{pid}' for carrier '{carrier}'"
                    )
                seeds.append(cand)
        else:
            seeds = [all_candidates[0]]

        if len(seeds) > total_budget:
            raise EngineValidationError("seed_pose_ids count cannot exceed total_budget")

        plan_result: dict[str, Any] = planner.plan_sequence(seeds, total_budget=total_budget)
        return plan_result

    def validate_inputs(self, job_input: EngineExecutionInput) -> None:
        if job_input.job_kind != JobKind.NBV_PLAN:
            raise EngineValidationError("EmbodiedNBVAdapter only supports nbv_plan jobs")
        carrier = str(job_input.params.get("carrier", "snake"))
        if carrier not in CARRIER_CATALOG:
            raise EngineValidationError(f"Unsupported carrier '{carrier}'")

    def execute(
        self,
        job_input: EngineExecutionInput,
        on_progress: ProgressCallback | None = None,
    ) -> EngineExecutionResult:
        started = time.perf_counter()
        self.validate_inputs(job_input)
        if on_progress is not None:
            on_progress(15, "nbv:init")

        carrier = str(job_input.params.get("carrier", "snake"))
        raw_seeds = job_input.params.get("seed_pose_ids")
        seed_ids = [str(item) for item in raw_seeds] if isinstance(raw_seeds, list) else None
        total_budget = int(job_input.params.get("total_budget", 8))
        voxel_m = float(job_input.params.get("voxel_m", 0.01))
        plan_stride = int(job_input.params.get("plan_stride", 4))

        plan = self.plan_trajectory(
            carrier=carrier,
            seed_pose_ids=seed_ids,
            total_budget=total_budget,
            voxel_m=voxel_m,
            plan_stride=plan_stride,
        )

        out_dir = job_input.output_dir
        out_dir.mkdir(parents=True, exist_ok=True)
        plan_bytes = json.dumps(plan, indent=2, ensure_ascii=False).encode("utf-8")
        plan_path = out_dir / "nbv_plan.json"
        plan_path.write_bytes(plan_bytes)

        manifest_bytes = json.dumps(
            {
                "job_id": job_input.job_id,
                "engine": self.engine_key,
                "carrier": carrier,
                "total_budget": total_budget,
                "final_surface_recall": plan["final_surface_recall"],
            },
            indent=2,
            ensure_ascii=False,
        ).encode("utf-8")
        manifest_path = out_dir / "manifest.json"
        manifest_path.write_bytes(manifest_bytes)

        if on_progress is not None:
            on_progress(100, "nbv:done")

        elapsed_ms = max(1, int((time.perf_counter() - started) * 1000))
        return EngineExecutionResult(
            artifacts=[
                ArtifactSpec(
                    kind="nbv_plan_json",
                    filename="nbv_plan.json",
                    path=plan_path,
                    sha256=hashlib.sha256(plan_bytes).hexdigest(),
                    size_bytes=len(plan_bytes),
                    media_type="application/json",
                ),
                ArtifactSpec(
                    kind="manifest",
                    filename="manifest.json",
                    path=manifest_path,
                    sha256=hashlib.sha256(manifest_bytes).hexdigest(),
                    size_bytes=len(manifest_bytes),
                    media_type="application/json",
                ),
            ],
            metrics={
                "surface_recall": float(plan["final_surface_recall"]),
                "badge_recall": float(plan["final_badge_recall"]),
                "top_recall": float(plan["final_top_recall"]),
                "total_motion_cost": float(plan["total_motion_cost"]),
            },
            duration_ms=elapsed_ms,
            summary=f"Embodied-NBV planned {total_budget} poses for {carrier}",
        )
