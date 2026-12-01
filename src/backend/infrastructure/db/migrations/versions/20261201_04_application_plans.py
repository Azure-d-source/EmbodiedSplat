"""Application Hub deployment plans table.

Revision ID: 20261201_04
Revises: 20261130_03
Create Date: 2026-12-01 12:20:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from src.backend.infrastructure.db.types import UTCDateTime

revision: str = "20261201_04"
down_revision: str | Sequence[str] | None = "20261130_03"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "application_plans",
        sa.Column("plan_id", sa.String(length=32), nullable=False),
        sa.Column("team_id", sa.String(length=32), nullable=False),
        sa.Column("creator_id", sa.String(length=32), nullable=False),
        sa.Column("scenario_id", sa.String(length=64), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("carrier_mode", sa.String(length=32), nullable=False),
        sa.Column("hardware_tier", sa.String(length=32), nullable=False),
        sa.Column("compute_mode", sa.String(length=32), nullable=False),
        sa.Column("area_sqm", sa.Float(), nullable=False),
        sa.Column("target_views", sa.Integer(), nullable=False),
        sa.Column("has_panoramic_camera", sa.Boolean(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("estimate_snapshot_json", sa.JSON(), nullable=False),
        sa.Column("launched_scene_id", sa.String(length=32), nullable=True),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("updated_at", UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(["creator_id"], ["users.user_id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["launched_scene_id"], ["scenes.scene_id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["team_id"], ["teams.team_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("plan_id"),
    )
    op.create_index(
        op.f("ix_application_plans_scenario_id"),
        "application_plans",
        ["scenario_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_application_plans_team_id"),
        "application_plans",
        ["team_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_application_plans_team_id"), table_name="application_plans")
    op.drop_index(op.f("ix_application_plans_scenario_id"), table_name="application_plans")
    op.drop_table("application_plans")
