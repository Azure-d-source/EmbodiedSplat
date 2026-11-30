"""Pydantic v2 DTOs for Recipes, Workers, Jobs, Artifacts, Prebuilt Imports, and Pull Protocol."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class RecipeCreateRequest(BaseModel):
    recipe_id: str = Field(min_length=2, max_length=64, pattern=r"^[a-z0-9][a-z0-9\-_]*$")
    job_kind: str = Field(min_length=2, max_length=32)
    name: str = Field(min_length=1, max_length=160)
    version: str = Field(min_length=1, max_length=64)
    engine_key: str = Field(min_length=1, max_length=64)
    min_vram_gb: int = Field(default=0, ge=0, le=512)
    default_params: dict[str, Any] = Field(default_factory=dict)
    description: str = Field(default="", max_length=1000)


class RecipeData(BaseModel):
    recipe_id: str
    job_kind: str
    name: str
    version: str
    engine_key: str
    min_vram_gb: int
    default_params: dict[str, Any]
    description: str
    is_active: bool
    created_at: datetime


class RecipeListData(BaseModel):
    items: list[RecipeData]


class WorkerRegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    hardware_profile: str = Field(min_length=1, max_length=64)
    vram_gb: int = Field(default=0, ge=0, le=512)
    has_gpu: bool = False
    is_mock: bool = False
    supported_engines: list[str] = Field(default_factory=list)


class WorkerHeartbeatRequest(BaseModel):
    worker_id: str = Field(min_length=1, max_length=64)
    status: str = Field(default="online", max_length=32)


class WorkerClaimRequest(BaseModel):
    worker_id: str = Field(min_length=1, max_length=64)
    lease_seconds: int = Field(default=120, ge=15, le=3600)


class WorkerNodeData(BaseModel):
    worker_id: str
    name: str
    hardware_profile: str
    vram_gb: int
    has_gpu: bool
    is_mock: bool
    supported_engines: list[str]
    status: str
    last_heartbeat_at: datetime
    created_at: datetime


class WorkerListData(BaseModel):
    items: list[WorkerNodeData]


class JobCreateRequest(BaseModel):
    scene_id: str = Field(min_length=1, max_length=64)
    revision_id: str = Field(min_length=1, max_length=64)
    recipe_id: str = Field(min_length=1, max_length=64)
    params_override: dict[str, Any] = Field(default_factory=dict)


class JobRerunRequest(BaseModel):
    params_override: dict[str, Any] = Field(default_factory=dict)


class ArtifactData(BaseModel):
    artifact_id: str
    job_id: str
    scene_id: str
    kind: str
    filename: str
    media_type: str
    sha256: str
    size_bytes: int
    download_url: str
    created_at: datetime


class JobRunData(BaseModel):
    job_id: str
    scene_id: str
    revision_id: str | None = None
    recipe_id: str
    worker_id: str | None = None
    submitter_id: str
    job_kind: str
    run_number: int
    status: str
    progress_pct: int
    progress_stage: str
    params_snapshot: dict[str, Any]
    metrics: dict[str, Any]
    error_code: str | None = None
    error_message: str | None = None
    retry_count: int
    lease_expires_at: datetime | None = None
    started_at: datetime | None = None
    finished_at: datetime | None = None
    created_at: datetime
    artifacts: list[ArtifactData] = Field(default_factory=list)


class JobListData(BaseModel):
    items: list[JobRunData]


class RevisionKindResult(BaseModel):
    latest_succeeded: JobRunData | None = None
    succeeded_runs: list[JobRunData] = Field(default_factory=list)


class RevisionResultsData(BaseModel):
    revision_id: str
    scene_id: str
    by_kind: dict[str, RevisionKindResult]


class WorkerBundleAssetItem(BaseModel):
    asset_id: str
    filename: str
    view_label: str
    origin_kind: str
    sha256: str
    media_type: str
    download_path: str


class WorkerClaimData(BaseModel):
    job: JobRunData | None = None
    engine_key: str | None = None


class WorkerBundleData(BaseModel):
    job_id: str
    scene_id: str
    revision_id: str | None = None
    recipe_id: str
    engine_key: str
    job_kind: str
    recipe_version: str
    params: dict[str, Any]
    assets: list[WorkerBundleAssetItem]


class JobLeaseRequest(BaseModel):
    worker_id: str = Field(min_length=1, max_length=64)
    lease_seconds: int = Field(default=120, ge=15, le=3600)
    progress_pct: int = Field(default=0, ge=0, le=100)
    progress_stage: str = Field(default="running", max_length=120)


class JobCompleteRequest(BaseModel):
    worker_id: str = Field(min_length=1, max_length=64)
    metrics: dict[str, Any] = Field(default_factory=dict)
    summary: str = Field(default="", max_length=500)


class JobFailRequest(BaseModel):
    worker_id: str = Field(min_length=1, max_length=64)
    error_code: str = Field(default="ENGINE_EXECUTION_FAILED", max_length=64)
    error_message: str = Field(default="Worker execution failed", max_length=2000)


class PrebuiltImportResponseData(BaseModel):
    job: JobRunData
    evaluation_created: bool
    eval_id: str | None = None
