"""M2 ingestion, video imports, and immutable revision tables.

Revision ID: 20261130_02
Revises: 20261130_01
Create Date: 2026-11-30 10:10:00
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from src.backend.infrastructure.db.types import UTCDateTime

revision: str = "20261130_02"
down_revision: str | Sequence[str] | None = "20261130_01"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "media_assets",
        sa.Column("asset_id", sa.String(length=32), nullable=False),
        sa.Column("scene_id", sa.String(length=32), nullable=False),
        sa.Column("uploader_id", sa.String(length=32), nullable=False),
        sa.Column("capture_id", sa.String(length=128), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("origin_kind", sa.String(length=32), nullable=False),
        sa.Column("layout_key", sa.String(length=64), nullable=True),
        sa.Column("view_label", sa.String(length=120), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("media_type", sa.String(length=64), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("sim_pose_json", sa.JSON(), nullable=True),
        sa.Column("withdrawn_at", UTCDateTime(), nullable=True),
        sa.Column("withdrawn_by_id", sa.String(length=32), nullable=True),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(["scene_id"], ["scenes.scene_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["uploader_id"], ["users.user_id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["withdrawn_by_id"], ["users.user_id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("asset_id"),
    )
    op.create_index(op.f("ix_media_assets_scene_id"), "media_assets", ["scene_id"], unique=False)
    op.create_index(op.f("ix_media_assets_sha256"), "media_assets", ["sha256"], unique=False)

    op.create_table(
        "asset_uploads",
        sa.Column("upload_id", sa.String(length=32), nullable=False),
        sa.Column("scene_id", sa.String(length=32), nullable=False),
        sa.Column("asset_id", sa.String(length=32), nullable=False),
        sa.Column("uploader_id", sa.String(length=32), nullable=False),
        sa.Column("capture_id", sa.String(length=128), nullable=False),
        sa.Column("view_label", sa.String(length=120), nullable=False),
        sa.Column("source_video_id", sa.String(length=32), nullable=True),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(["asset_id"], ["media_assets.asset_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["scene_id"], ["scenes.scene_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["uploader_id"], ["users.user_id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("upload_id"),
        sa.UniqueConstraint(
            "scene_id",
            "uploader_id",
            "capture_id",
            name="uq_asset_uploads_capture",
        ),
    )
    op.create_index(op.f("ix_asset_uploads_asset_id"), "asset_uploads", ["asset_id"], unique=False)
    op.create_index(op.f("ix_asset_uploads_scene_id"), "asset_uploads", ["scene_id"], unique=False)

    op.create_table(
        "video_imports",
        sa.Column("video_id", sa.String(length=32), nullable=False),
        sa.Column("scene_id", sa.String(length=32), nullable=False),
        sa.Column("uploader_id", sa.String(length=32), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("start_seconds", sa.Float(), nullable=False),
        sa.Column("duration_seconds", sa.Float(), nullable=True),
        sa.Column("fps", sa.Float(), nullable=False),
        sa.Column("max_frames", sa.Integer(), nullable=False),
        sa.Column("ffmpeg_version", sa.String(length=255), nullable=False),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(["scene_id"], ["scenes.scene_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["uploader_id"], ["users.user_id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("video_id"),
    )
    op.create_index(op.f("ix_video_imports_scene_id"), "video_imports", ["scene_id"], unique=False)

    op.create_table(
        "video_candidates",
        sa.Column("candidate_id", sa.String(length=32), nullable=False),
        sa.Column("video_id", sa.String(length=32), nullable=False),
        sa.Column("frame_index", sa.Integer(), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("imported_asset_id", sa.String(length=32), nullable=True),
        sa.ForeignKeyConstraint(
            ["imported_asset_id"],
            ["media_assets.asset_id"],
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(["video_id"], ["video_imports.video_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("candidate_id"),
    )
    op.create_index(
        op.f("ix_video_candidates_video_id"), "video_candidates", ["video_id"], unique=False
    )

    op.create_table(
        "revisions",
        sa.Column("revision_id", sa.String(length=32), nullable=False),
        sa.Column("scene_id", sa.String(length=32), nullable=False),
        sa.Column("creator_id", sa.String(length=32), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("layout_key", sa.String(length=64), nullable=True),
        sa.Column("manifest_sha256", sa.String(length=64), nullable=False),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(["creator_id"], ["users.user_id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["scene_id"], ["scenes.scene_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("revision_id"),
        sa.UniqueConstraint("scene_id", "manifest_sha256", name="uq_revisions_scene_manifest"),
        sa.UniqueConstraint("scene_id", "version", name="uq_revisions_scene_version"),
    )
    op.create_index(op.f("ix_revisions_scene_id"), "revisions", ["scene_id"], unique=False)

    op.create_table(
        "revision_assets",
        sa.Column("revision_id", sa.String(length=32), nullable=False),
        sa.Column("asset_id", sa.String(length=32), nullable=False),
        sa.Column("order_index", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["asset_id"], ["media_assets.asset_id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["revision_id"], ["revisions.revision_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("revision_id", "asset_id"),
    )


def downgrade() -> None:
    op.drop_table("revision_assets")
    op.drop_index(op.f("ix_revisions_scene_id"), table_name="revisions")
    op.drop_table("revisions")
    op.drop_index(op.f("ix_video_candidates_video_id"), table_name="video_candidates")
    op.drop_table("video_candidates")
    op.drop_index(op.f("ix_video_imports_scene_id"), table_name="video_imports")
    op.drop_table("video_imports")
    op.drop_index(op.f("ix_asset_uploads_scene_id"), table_name="asset_uploads")
    op.drop_index(op.f("ix_asset_uploads_asset_id"), table_name="asset_uploads")
    op.drop_table("asset_uploads")
    op.drop_index(op.f("ix_media_assets_sha256"), table_name="media_assets")
    op.drop_index(op.f("ix_media_assets_scene_id"), table_name="media_assets")
    op.drop_table("media_assets")
