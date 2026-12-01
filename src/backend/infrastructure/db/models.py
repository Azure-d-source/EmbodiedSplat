"""SQLite and PostgreSQL portable ORM models for M1 (Auth, Scenes, Showcase, Benchmarks)."""

from __future__ import annotations

from typing import Any

from sqlalchemy import JSON, Boolean, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base, new_id, utc_now
from .types import UTCDateTime


class TeamModel(Base):
    """Collaborative workspace team."""

    __tablename__ = "teams"

    team_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    slug: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class UserModel(Base):
    """Registered user account."""

    __tablename__ = "users"

    user_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class TeamMemberModel(Base):
    """Team membership and role binding ('member' or 'admin')."""

    __tablename__ = "team_members"

    team_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("teams.team_id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="CASCADE"),
        primary_key=True,
    )
    role: Mapped[str] = mapped_column(String(32), default="member", nullable=False)
    joined_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class SessionModel(Base):
    """Server-side opaque session token store (SHA-256 hashed)."""

    __tablename__ = "sessions"

    session_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    team_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("teams.team_id", ondelete="CASCADE"),
        nullable=False,
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    expires_at: Mapped[Any] = mapped_column(UTCDateTime(), nullable=False)
    revoked_at: Mapped[Any] = mapped_column(UTCDateTime(), nullable=True)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class SceneModel(Base):
    """Spatial reconstruction scene owned by a team."""

    __tablename__ = "scenes"

    scene_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    team_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("teams.team_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    creator_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="RESTRICT"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    source_kind: Mapped[str] = mapped_column(String(32), default="multi_source", nullable=False)
    visibility: Mapped[str] = mapped_column(String(16), default="private", nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="active", nullable=False)
    cover_asset_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    archived_at: Mapped[Any] = mapped_column(UTCDateTime(), nullable=True)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class ShowcaseEntryModel(Base):
    """Curated public showcase exhibit linked 1:1 to a scene."""

    __tablename__ = "showcase_entries"

    showcase_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    scene_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("scenes.scene_id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    category: Mapped[str] = mapped_column(String(64), default="indoor", nullable=False)
    summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    preview_glb_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    preview_sog_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    metrics_summary_json: Mapped[dict[str, Any]] = mapped_column(
        JSON,
        default=dict,
        nullable=False,
    )
    sort_order: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    is_published: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)
    updated_at: Mapped[Any] = mapped_column(
        UTCDateTime(),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )


class BenchmarkSummaryModel(Base):
    """Structured academic benchmark metric record for public overview & lab tables."""

    __tablename__ = "benchmark_summaries"

    benchmark_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    scene_name: Mapped[str] = mapped_column(String(120), nullable=False)
    method_name: Mapped[str] = mapped_column(String(120), nullable=False)
    recipe_version: Mapped[str] = mapped_column(String(64), nullable=False)
    carrier_type: Mapped[str] = mapped_column(String(32), default="mixed", nullable=False)
    psnr_mean: Mapped[float] = mapped_column(Float, nullable=False)
    ssim_mean: Mapped[float] = mapped_column(Float, nullable=False)
    edge_mae_mean: Mapped[float] = mapped_column(Float, nullable=False)
    is_public: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class MediaAssetModel(Base):
    """Deduplicated image/render asset belonging to a scene with provenance lineage."""

    __tablename__ = "media_assets"

    asset_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    scene_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("scenes.scene_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    uploader_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="RESTRICT"),
        nullable=False,
    )
    capture_id: Mapped[str] = mapped_column(String(128), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    origin_kind: Mapped[str] = mapped_column(String(32), default="user_photo", nullable=False)
    layout_key: Mapped[str | None] = mapped_column(String(64), nullable=True)
    view_label: Mapped[str] = mapped_column(String(120), nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    storage_key: Mapped[str] = mapped_column(String(255), nullable=False)
    media_type: Mapped[str] = mapped_column(String(64), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    width: Mapped[int] = mapped_column(Integer, nullable=False)
    height: Mapped[int] = mapped_column(Integer, nullable=False)
    sim_pose_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    withdrawn_at: Mapped[Any] = mapped_column(UTCDateTime(), nullable=True)
    withdrawn_by_id: Mapped[str | None] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class AssetUploadModel(Base):
    """Per-member upload audit log supporting idempotent capture_id retries."""

    __tablename__ = "asset_uploads"
    __table_args__ = (
        UniqueConstraint("scene_id", "uploader_id", "capture_id", name="uq_asset_uploads_capture"),
    )

    upload_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    scene_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("scenes.scene_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    asset_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("media_assets.asset_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    uploader_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="RESTRICT"),
        nullable=False,
    )
    capture_id: Mapped[str] = mapped_column(String(128), nullable=False)
    view_label: Mapped[str] = mapped_column(String(120), nullable=False)
    source_video_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class VideoImportModel(Base):
    """Uploaded MP4 source and FFmpeg sampling parameters."""

    __tablename__ = "video_imports"

    video_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    scene_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("scenes.scene_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    uploader_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="RESTRICT"),
        nullable=False,
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(255), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    start_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    fps: Mapped[float] = mapped_column(Float, nullable=False)
    max_frames: Mapped[int] = mapped_column(Integer, nullable=False)
    ffmpeg_version: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class VideoCandidateModel(Base):
    """Ordered candidate frame extracted from an uploaded MP4."""

    __tablename__ = "video_candidates"

    candidate_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    video_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("video_imports.video_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    frame_index: Mapped[int] = mapped_column(Integer, nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(255), nullable=False)
    width: Mapped[int] = mapped_column(Integer, nullable=False)
    height: Mapped[int] = mapped_column(Integer, nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    imported_asset_id: Mapped[str | None] = mapped_column(
        String(32),
        ForeignKey("media_assets.asset_id", ondelete="SET NULL"),
        nullable=True,
    )


class RevisionModel(Base):
    """Immutable ordered batch of scene assets."""

    __tablename__ = "revisions"
    __table_args__ = (
        UniqueConstraint("scene_id", "version", name="uq_revisions_scene_version"),
        UniqueConstraint("scene_id", "manifest_sha256", name="uq_revisions_scene_manifest"),
    )

    revision_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    scene_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("scenes.scene_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    creator_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="RESTRICT"),
        nullable=False,
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    layout_key: Mapped[str | None] = mapped_column(String(64), nullable=True)
    manifest_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class RevisionAssetModel(Base):
    """Ordered asset membership inside a frozen revision."""

    __tablename__ = "revision_assets"

    revision_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("revisions.revision_id", ondelete="CASCADE"),
        primary_key=True,
    )
    asset_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("media_assets.asset_id", ondelete="RESTRICT"),
        primary_key=True,
    )
    order_index: Mapped[int] = mapped_column(Integer, nullable=False)


class ModelRecipeModel(Base):
    """Registered algorithm recipe (supports hot-plugging Round 2 models/params)."""

    __tablename__ = "model_recipes"

    recipe_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    job_kind: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    version: Mapped[str] = mapped_column(String(64), nullable=False)
    engine_key: Mapped[str] = mapped_column(String(64), nullable=False)
    min_vram_gb: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    default_params_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class WorkerNodeModel(Base):
    """Registered compute node advertising hardware capabilities."""

    __tablename__ = "worker_nodes"

    worker_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False, index=True)
    hardware_profile: Mapped[str] = mapped_column(String(64), nullable=False)
    vram_gb: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    has_gpu: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_mock: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    supported_engines_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="online", nullable=False)
    last_heartbeat_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class JobRunModel(Base):
    """Execution run for point cloud, DA3 purify, 3DGS, eval, or prebuilt import."""

    __tablename__ = "job_runs"

    job_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    scene_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("scenes.scene_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    revision_id: Mapped[str | None] = mapped_column(
        String(32),
        ForeignKey("revisions.revision_id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    recipe_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("model_recipes.recipe_id", ondelete="RESTRICT"),
        nullable=False,
    )
    worker_id: Mapped[str | None] = mapped_column(
        String(32),
        ForeignKey("worker_nodes.worker_id", ondelete="SET NULL"),
        nullable=True,
    )
    submitter_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="RESTRICT"),
        nullable=False,
    )
    job_kind: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    run_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="queued", nullable=False, index=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    params_snapshot_json: Mapped[dict[str, Any]] = mapped_column(
        JSON, default=dict, nullable=False
    )
    progress_pct: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    progress_stage: Mapped[str] = mapped_column(String(120), default="queued", nullable=False)
    metrics_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    retry_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    lease_expires_at: Mapped[Any] = mapped_column(UTCDateTime(), nullable=True)
    started_at: Mapped[Any] = mapped_column(UTCDateTime(), nullable=True)
    finished_at: Mapped[Any] = mapped_column(UTCDateTime(), nullable=True)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class ArtifactModel(Base):
    """Generated or imported output artifact linked to a JobRun."""

    __tablename__ = "artifacts"

    artifact_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    job_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("job_runs.job_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    scene_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("scenes.scene_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    kind: Mapped[str] = mapped_column(String(64), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(255), nullable=False)
    media_type: Mapped[str] = mapped_column(String(128), nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class EvaluationReportModel(Base):
    """Structured academic benchmark report produced by render evaluation or cloud import."""

    __tablename__ = "evaluation_reports"

    eval_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    job_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("job_runs.job_id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    scene_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("scenes.scene_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    baseline_job_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    method_name: Mapped[str] = mapped_column(String(120), nullable=False)
    recipe_version: Mapped[str] = mapped_column(String(64), nullable=False)
    carrier_type: Mapped[str] = mapped_column(String(32), default="multi_view", nullable=False)
    psnr_mean: Mapped[float] = mapped_column(Float, nullable=False)
    ssim_mean: Mapped[float] = mapped_column(Float, nullable=False)
    edge_mae_mean: Mapped[float] = mapped_column(Float, nullable=False)
    holdout_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    per_view_metrics_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON, default=list, nullable=False
    )
    is_public: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)


class ApplicationPlanModel(Base):
    """Persisted deployment or virtual-simulation evaluation plan for a team."""

    __tablename__ = "application_plans"

    plan_id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    team_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("teams.team_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    creator_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="RESTRICT"),
        nullable=False,
    )
    scenario_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    carrier_mode: Mapped[str] = mapped_column(String(32), nullable=False)
    hardware_tier: Mapped[str] = mapped_column(String(32), nullable=False)
    compute_mode: Mapped[str] = mapped_column(String(32), default="local_4060", nullable=False)
    area_sqm: Mapped[float] = mapped_column(Float, default=25.0, nullable=False)
    target_views: Mapped[int] = mapped_column(Integer, default=32, nullable=False)
    has_panoramic_camera: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    estimate_snapshot_json: Mapped[dict[str, Any]] = mapped_column(
        JSON, default=dict, nullable=False
    )
    launched_scene_id: Mapped[str | None] = mapped_column(
        String(32),
        ForeignKey("scenes.scene_id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[Any] = mapped_column(UTCDateTime(), default=utc_now, nullable=False)
    updated_at: Mapped[Any] = mapped_column(
        UTCDateTime(),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )
