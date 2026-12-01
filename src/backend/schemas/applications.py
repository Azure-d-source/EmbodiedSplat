"""Pydantic v2 DTOs for the Embodied Application Hub (/api/v1/applications)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

CarrierMode = Literal["rover_physical", "arm_virtual", "hybrid_coop"]
HardwareTier = Literal["edu_budget", "standard_rover", "pro_panoramic", "virtual_sim_only"]
ComputeMode = Literal["local_4060", "cloud_h200"]
PlanStatus = Literal["draft", "validated", "field_ready", "deployed", "archived"]


class BomItemData(BaseModel):
    """Bill-of-materials entry for physical rover deployment or virtual simulation stack."""

    component: str
    spec: str
    quantity: int = Field(ge=1)
    unit_cost_cny: int = Field(ge=0)
    category: str
    note: str = ""


class WorkflowStepData(BaseModel):
    """Operational step connecting field capture, NBV planning, and 3DGS delivery."""

    step: int = Field(ge=1)
    title: str
    detail: str
    output_artifact: str


class ScenarioMetricData(BaseModel):
    """Verified quantitative indicator backed by platform local/H200 benchmarks."""

    label: str
    value: str
    evidence_source: str


class ApplicationScenarioData(BaseModel):
    """Structured real-world or virtual-simulation application scenario."""

    scenario_id: str
    code: str
    title: str
    subtitle: str
    domain: str
    domain_label: str
    competition_track: str
    carrier_mode: CarrierMode
    carrier_label: str
    feasibility_badge: str
    physical_ready: bool
    summary: str
    pain_points: list[str]
    solution_highlights: list[str]
    hardware_cost_cny: int = Field(ge=0)
    traditional_cost_cny: int = Field(ge=0)
    cost_reduction_pct: float = Field(ge=0.0, le=100.0)
    recommended_views: int = Field(ge=4)
    recommended_area_sqm: float = Field(gt=0.0)
    recommended_tier: HardwareTier
    recommended_compute: ComputeMode
    bom_items: list[BomItemData]
    workflow_steps: list[WorkflowStepData]
    verified_metrics: list[ScenarioMetricData]
    related_paper_ids: list[str]
    preview_sog_url: str | None = None
    preview_glb_url: str | None = None
    preview_source_images: list[str] = Field(default_factory=list)
    source_dataset_name: str = ""
    source_dataset_paper: str = ""
    source_dataset_url: str | None = None
    reconstruction_summary: str = ""
    studio_preset: str = "dl3dv"
    studio_carrier: Literal["rover", "arm"] = "rover"


class ApplicationScenarioListData(BaseModel):
    """List wrapper for application scenarios and filter metadata."""

    items: list[ApplicationScenarioData]
    domains: list[dict[str, str]]
    total_physical_ready: int
    total_virtual_sim: int


class AcademicPaperData(BaseModel):
    """Curated, verifiable academic paper linked to mobile robots, 3DGS/DA3/SfM, or arm NBV."""

    paper_id: str
    short_name: str
    title: str
    authors: str
    venue: str
    year: int
    arxiv_id: str
    paper_url: str
    pdf_url: str | None = None
    code_url: str | None = None
    pipeline_stage: str = "高斯重建"
    citation_gb: str = ""
    category: Literal["rover_slam", "core_3dgs", "arm_extension"]
    category_label: str
    carrier_tags: list[str]
    domain_tags: list[str]
    core_method: str
    practical_value: str
    platform_alignment: str
    key_metric: str


class AcademicPaperListData(BaseModel):
    """List wrapper for curated academic literature."""

    items: list[AcademicPaperData]
    total: int
    categories: list[dict[str, str]]


class TeamAchievementData(BaseModel):
    """Verified team hardware or research achievement supporting project credibility."""

    achievement_id: str
    badge: str
    title: str
    metric_highlight: str
    summary: str
    evidence_tag: str


class RoadmapMilestoneData(BaseModel):
    """Structured R&D, Round-2 training, hardware, cloud, or domain deployment milestone."""

    milestone_id: str
    phase: str
    title: str
    status: Literal["completed", "in_progress", "planned"]
    status_label: str
    progress_pct: int = Field(ge=0, le=100)
    target_window: str
    category: Literal["hardware", "round2_training", "cloud_deploy", "domain_ops"]
    category_label: str
    summary: str
    deliverables: list[str]
    workload_note: str


class ApplicationRoadmapData(BaseModel):
    """Aggregated official team achievements, Round-2 paradigm plan, and cloud/domain roadmap."""

    repo_url: str
    achievements: list[TeamAchievementData]
    milestones: list[RoadmapMilestoneData]


class DeploymentEstimateRequest(BaseModel):
    """Input parameters for engineering cost, time, and quality estimation."""

    scenario_id: str = Field(min_length=1, max_length=64)
    carrier_mode: CarrierMode
    hardware_tier: HardwareTier
    compute_mode: ComputeMode = "local_4060"
    area_sqm: float = Field(default=25.0, ge=1.0, le=500.0)
    target_views: int = Field(default=32, ge=8, le=240)
    has_panoramic_camera: bool = True


class CostComparisonItemData(BaseModel):
    """Single bar item for traditional vs EmbodiedSplat cost comparison."""

    label: str
    cost_cny: int = Field(ge=0)
    kind: Literal["ours", "baseline"]


class DeploymentEstimateData(BaseModel):
    """Computed engineering ROI, timing, bandwidth, and quality forecast."""

    scenario_id: str
    scenario_title: str
    carrier_mode: CarrierMode
    hardware_tier: HardwareTier
    compute_mode: ComputeMode
    hardware_cost_cny: int
    traditional_baseline_cny: int
    savings_cny: int
    savings_pct: float
    capture_minutes: float
    da3_seconds: float
    recon_minutes: float
    total_turnaround_minutes: float
    estimated_sog_mb: float
    first_frame_load_sec_10mbps: float
    recommended_nbv_budget: int
    sfm_overlap_window: str
    expected_psnr_db: float
    expected_ssim: float
    expected_coverage_pct: float
    feasibility_level: Literal["ready_now", "sim_first", "cloud_recommended"]
    feasibility_label: str
    recommendations: list[str]
    warnings: list[str]
    cost_comparison: list[CostComparisonItemData]


class ApplicationPlanCreateRequest(BaseModel):
    """Request payload to save a team deployment or simulation evaluation plan."""

    scenario_id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=2, max_length=160)
    carrier_mode: CarrierMode
    hardware_tier: HardwareTier
    compute_mode: ComputeMode = "local_4060"
    area_sqm: float = Field(default=25.0, ge=1.0, le=500.0)
    target_views: int = Field(default=32, ge=8, le=240)
    has_panoramic_camera: bool = True
    notes: str = Field(default="", max_length=2000)


class ApplicationPlanUpdateStatusRequest(BaseModel):
    """Request payload to advance or update a deployment plan lifecycle status."""

    status: PlanStatus
    notes: str | None = Field(default=None, max_length=2000)


class ApplicationPlanData(BaseModel):
    """Persisted team application deployment plan."""

    plan_id: str
    team_id: str
    creator_id: str
    scenario_id: str
    scenario_title: str
    title: str
    carrier_mode: CarrierMode
    hardware_tier: HardwareTier
    compute_mode: ComputeMode
    area_sqm: float
    target_views: int
    has_panoramic_camera: bool
    status: PlanStatus
    notes: str
    estimate: dict[str, Any]
    launched_scene_id: str | None = None
    created_at: datetime
    updated_at: datetime


class ApplicationPlanListData(BaseModel):
    """List wrapper for team application deployment plans."""

    items: list[ApplicationPlanData]


class LaunchPlanSceneResponseData(BaseModel):
    """Result of one-click launching a Studio scene from a saved application plan."""

    plan: ApplicationPlanData
    scene_id: str
    scene_title: str
    recommended_carrier: Literal["rover", "arm"]
    studio_url: str
