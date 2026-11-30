"""Pydantic v2 DTOs for Dual-Carrier Pure-Vision Simulation & Embodied-NBV."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class CarrierInfoData(BaseModel):
    carrier_id: str
    display_name: str
    description: str
    pure_vision_only: bool
    supports_grasping: bool
    supported_model_formats: list[str]
    default_model_ref: str
    postures: list[dict[str, Any]]
    candidate_count: int
    sample_candidates: list[dict[str, Any]]


class CarrierListData(BaseModel):
    items: list[CarrierInfoData]


class NBVPlanRequest(BaseModel):
    carrier: Literal["arm", "snake"] = "snake"
    seed_pose_ids: list[str] | None = Field(default=None, max_length=36)
    total_budget: int = Field(default=6, ge=1, le=36)
    voxel_m: float = Field(default=0.01, gt=0.002, le=0.1)
    plan_stride: int = Field(default=4, ge=1, le=12)


class NBVPlanData(BaseModel):
    schema_version: int
    carrier: str
    total_budget: int
    voxel_m: float
    gt_surface_voxels: int
    gt_badge_voxels: int
    gt_top_voxels: int
    final_surface_recall: float
    final_badge_recall: float
    final_top_recall: float
    total_motion_cost: float
    selected_poses: list[dict[str, Any]]
    steps: list[dict[str, Any]]
