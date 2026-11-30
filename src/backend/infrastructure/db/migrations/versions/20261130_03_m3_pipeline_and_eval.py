"""M3 recipes, worker nodes, job runs, artifacts, and evaluation reports tables.

Revision ID: 20261130_03
Revises: 20261130_02
Create Date: 2026-11-30 10:25:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from src.backend.infrastructure.db.types import UTCDateTime

revision: str = "20261130_03"
down_revision: str | Sequence[str] | None = "20261130_02"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "model_recipes",
        sa.Column("recipe_id", sa.String(length=64), nullable=False),
        sa.Column("job_kind", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("version", sa.String(length=64), nullable=False),
        sa.Column("engine_key", sa.String(length=64), nullable=False),
        sa.Column("min_vram_gb", sa.Integer(), nullable=False),
        sa.Column("default_params_json", sa.JSON(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.PrimaryKeyConstraint("recipe_id"),
    )
    op.create_index(op.f("ix_model_recipes_job_kind"), "model_recipes", ["job_kind"], unique=False)

    op.create_table(
        "worker_nodes",
        sa.Column("worker_id", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("hardware_profile", sa.String(length=64), nullable=False),
        sa.Column("vram_gb", sa.Integer(), nullable=False),
        sa.Column("has_gpu", sa.Boolean(), nullable=False),
        sa.Column("is_mock", sa.Boolean(), nullable=False),
        sa.Column("supported_engines_json", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("last_heartbeat_at", UTCDateTime(), nullable=False),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.PrimaryKeyConstraint("worker_id"),
    )
    op.create_index(op.f("ix_worker_nodes_name"), "worker_nodes", ["name"], unique=True)

    op.create_table(
        "job_runs",
        sa.Column("job_id", sa.String(length=32), nullable=False),
        sa.Column("scene_id", sa.String(length=32), nullable=False),
        sa.Column("revision_id", sa.String(length=32), nullable=True),
        sa.Column("recipe_id", sa.String(length=64), nullable=False),
        sa.Column("worker_id", sa.String(length=32), nullable=True),
        sa.Column("submitter_id", sa.String(length=32), nullable=False),
        sa.Column("job_kind", sa.String(length=32), nullable=False),
        sa.Column("run_number", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.Column("params_snapshot_json", sa.JSON(), nullable=False),
        sa.Column("progress_pct", sa.Integer(), nullable=False),
        sa.Column("progress_stage", sa.String(length=120), nullable=False),
        sa.Column("metrics_json", sa.JSON(), nullable=False),
        sa.Column("error_code", sa.String(length=64), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("retry_count", sa.Integer(), nullable=False),
        sa.Column("lease_expires_at", UTCDateTime(), nullable=True),
        sa.Column("started_at", UTCDateTime(), nullable=True),
        sa.Column("finished_at", UTCDateTime(), nullable=True),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(["recipe_id"], ["model_recipes.recipe_id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["revision_id"], ["revisions.revision_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scene_id"], ["scenes.scene_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["submitter_id"], ["users.user_id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["worker_id"], ["worker_nodes.worker_id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("job_id"),
    )
    op.create_index(
        op.f("ix_job_runs_idempotency_key"), "job_runs", ["idempotency_key"], unique=False
    )
    op.create_index(op.f("ix_job_runs_job_kind"), "job_runs", ["job_kind"], unique=False)
    op.create_index(op.f("ix_job_runs_revision_id"), "job_runs", ["revision_id"], unique=False)
    op.create_index(op.f("ix_job_runs_scene_id"), "job_runs", ["scene_id"], unique=False)
    op.create_index(op.f("ix_job_runs_status"), "job_runs", ["status"], unique=False)

    op.create_table(
        "artifacts",
        sa.Column("artifact_id", sa.String(length=32), nullable=False),
        sa.Column("job_id", sa.String(length=32), nullable=False),
        sa.Column("scene_id", sa.String(length=32), nullable=False),
        sa.Column("kind", sa.String(length=64), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("media_type", sa.String(length=128), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("metadata_json", sa.JSON(), nullable=False),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(["job_id"], ["job_runs.job_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scene_id"], ["scenes.scene_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("artifact_id"),
    )
    op.create_index(op.f("ix_artifacts_job_id"), "artifacts", ["job_id"], unique=False)
    op.create_index(op.f("ix_artifacts_scene_id"), "artifacts", ["scene_id"], unique=False)

    op.create_table(
        "evaluation_reports",
        sa.Column("eval_id", sa.String(length=32), nullable=False),
        sa.Column("job_id", sa.String(length=32), nullable=False),
        sa.Column("scene_id", sa.String(length=32), nullable=False),
        sa.Column("baseline_job_id", sa.String(length=32), nullable=True),
        sa.Column("method_name", sa.String(length=120), nullable=False),
        sa.Column("recipe_version", sa.String(length=64), nullable=False),
        sa.Column("carrier_type", sa.String(length=32), nullable=False),
        sa.Column("psnr_mean", sa.Float(), nullable=False),
        sa.Column("ssim_mean", sa.Float(), nullable=False),
        sa.Column("edge_mae_mean", sa.Float(), nullable=False),
        sa.Column("holdout_count", sa.Integer(), nullable=False),
        sa.Column("per_view_metrics_json", sa.JSON(), nullable=False),
        sa.Column("is_public", sa.Boolean(), nullable=False),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(["job_id"], ["job_runs.job_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scene_id"], ["scenes.scene_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("eval_id"),
        sa.UniqueConstraint("job_id"),
    )
    op.create_index(
        op.f("ix_evaluation_reports_scene_id"), "evaluation_reports", ["scene_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_evaluation_reports_scene_id"), table_name="evaluation_reports")
    op.drop_table("evaluation_reports")
    op.drop_index(op.f("ix_artifacts_scene_id"), table_name="artifacts")
    op.drop_index(op.f("ix_artifacts_job_id"), table_name="artifacts")
    op.drop_table("artifacts")
    op.drop_index(op.f("ix_job_runs_status"), table_name="job_runs")
    op.drop_index(op.f("ix_job_runs_scene_id"), table_name="job_runs")
    op.drop_index(op.f("ix_job_runs_revision_id"), table_name="job_runs")
    op.drop_index(op.f("ix_job_runs_job_kind"), table_name="job_runs")
    op.drop_index(op.f("ix_job_runs_idempotency_key"), table_name="job_runs")
    op.drop_table("job_runs")
    op.drop_index(op.f("ix_worker_nodes_name"), table_name="worker_nodes")
    op.drop_table("worker_nodes")
    op.drop_index(op.f("ix_model_recipes_job_kind"), table_name="model_recipes")
    op.drop_table("model_recipes")
