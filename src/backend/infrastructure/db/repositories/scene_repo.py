"""Repository for scenes, deduplicated assets, video imports, and immutable revisions."""

from __future__ import annotations

from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..base import utc_now
from ..models import (
    AssetUploadModel,
    MediaAssetModel,
    RevisionAssetModel,
    RevisionModel,
    SceneModel,
    ShowcaseEntryModel,
    UserModel,
    VideoCandidateModel,
    VideoImportModel,
)


class SceneRepository:
    """Data-access operations for scenes, ingestion assets, videos, and revisions."""

    def __init__(self, session: Session) -> None:
        self._db = session

    def create_scene(
        self,
        *,
        team_id: str,
        creator_id: str,
        title: str,
        description: str,
        source_kind: str,
    ) -> SceneModel:
        scene = SceneModel(
            team_id=team_id,
            creator_id=creator_id,
            title=title,
            description=description,
            source_kind=source_kind,
            visibility="private",
            status="active",
        )
        self._db.add(scene)
        self._db.flush()
        return scene

    def get_scene_for_team(self, scene_id: str, team_id: str) -> SceneModel | None:
        return self._db.scalar(
            select(SceneModel).where(
                SceneModel.scene_id == scene_id,
                SceneModel.team_id == team_id,
            )
        )

    def get_scene_by_id(self, scene_id: str) -> SceneModel | None:
        return self._db.get(SceneModel, scene_id)

    def list_scenes(
        self,
        *,
        team_id: str,
        status: str | None,
        offset: int,
        limit: int,
    ) -> tuple[list[SceneModel], int]:
        filters = [SceneModel.team_id == team_id]
        if status in {"active", "archived"}:
            filters.append(SceneModel.status == status)

        total = int(
            self._db.scalar(select(func.count(SceneModel.scene_id)).where(*filters)) or 0
        )
        stmt = (
            select(SceneModel)
            .where(*filters)
            .order_by(SceneModel.created_at.desc(), SceneModel.scene_id.desc())
            .offset(offset)
            .limit(limit)
        )
        return list(self._db.scalars(stmt).all()), total

    def get_published_showcase_scene(
        self,
        showcase_id: str,
    ) -> tuple[ShowcaseEntryModel, SceneModel] | None:
        stmt = (
            select(ShowcaseEntryModel, SceneModel)
            .join(SceneModel, ShowcaseEntryModel.scene_id == SceneModel.scene_id)
            .where(
                ShowcaseEntryModel.showcase_id == showcase_id,
                ShowcaseEntryModel.is_published.is_(True),
                SceneModel.visibility == "public",
                SceneModel.status == "active",
            )
        )
        row = self._db.execute(stmt).first()
        return (row[0], row[1]) if row is not None else None

    def get_upload_by_capture(
        self,
        *,
        scene_id: str,
        uploader_id: str,
        capture_id: str,
    ) -> tuple[AssetUploadModel, MediaAssetModel] | None:
        stmt = (
            select(AssetUploadModel, MediaAssetModel)
            .join(MediaAssetModel, AssetUploadModel.asset_id == MediaAssetModel.asset_id)
            .where(
                AssetUploadModel.scene_id == scene_id,
                AssetUploadModel.uploader_id == uploader_id,
                AssetUploadModel.capture_id == capture_id,
            )
        )
        row = self._db.execute(stmt).first()
        return (row[0], row[1]) if row is not None else None

    def get_active_asset_by_sha256(
        self,
        *,
        scene_id: str,
        sha256: str,
    ) -> MediaAssetModel | None:
        return self._db.scalar(
            select(MediaAssetModel).where(
                MediaAssetModel.scene_id == scene_id,
                MediaAssetModel.sha256 == sha256,
                MediaAssetModel.withdrawn_at.is_(None),
            )
        )

    def create_asset(
        self,
        *,
        scene_id: str,
        uploader_id: str,
        capture_id: str,
        filename: str,
        origin_kind: str,
        layout_key: str | None,
        view_label: str,
        sha256: str,
        storage_key: str,
        media_type: str,
        size_bytes: int,
        width: int,
        height: int,
        sim_pose_json: dict[str, Any] | None,
    ) -> MediaAssetModel:
        asset = MediaAssetModel(
            scene_id=scene_id,
            uploader_id=uploader_id,
            capture_id=capture_id,
            filename=filename,
            origin_kind=origin_kind,
            layout_key=layout_key,
            view_label=view_label,
            sha256=sha256,
            storage_key=storage_key,
            media_type=media_type,
            size_bytes=size_bytes,
            width=width,
            height=height,
            sim_pose_json=sim_pose_json,
        )
        self._db.add(asset)
        self._db.flush()
        return asset

    def create_asset_upload(
        self,
        *,
        scene_id: str,
        asset_id: str,
        uploader_id: str,
        capture_id: str,
        view_label: str,
        source_video_id: str | None = None,
    ) -> AssetUploadModel:
        upload = AssetUploadModel(
            scene_id=scene_id,
            asset_id=asset_id,
            uploader_id=uploader_id,
            capture_id=capture_id,
            view_label=view_label,
            source_video_id=source_video_id,
        )
        self._db.add(upload)
        self._db.flush()
        return upload

    def list_active_assets(self, scene_id: str) -> list[MediaAssetModel]:
        stmt = (
            select(MediaAssetModel)
            .where(
                MediaAssetModel.scene_id == scene_id,
                MediaAssetModel.withdrawn_at.is_(None),
            )
            .order_by(MediaAssetModel.created_at.asc(), MediaAssetModel.asset_id.asc())
        )
        return list(self._db.scalars(stmt).all())

    def get_asset_in_scene(self, scene_id: str, asset_id: str) -> MediaAssetModel | None:
        return self._db.scalar(
            select(MediaAssetModel).where(
                MediaAssetModel.scene_id == scene_id,
                MediaAssetModel.asset_id == asset_id,
            )
        )

    def get_asset_by_id(self, asset_id: str) -> MediaAssetModel | None:
        return self._db.get(MediaAssetModel, asset_id)

    def list_asset_ids_in_revisions(self, scene_id: str) -> set[str]:
        stmt = (
            select(RevisionAssetModel.asset_id)
            .join(RevisionModel, RevisionAssetModel.revision_id == RevisionModel.revision_id)
            .where(RevisionModel.scene_id == scene_id)
        )
        return set(self._db.scalars(stmt).all())

    def is_asset_in_revision(self, asset_id: str) -> bool:
        hit = self._db.scalar(
            select(RevisionAssetModel.asset_id)
            .where(RevisionAssetModel.asset_id == asset_id)
            .limit(1)
        )
        return hit is not None

    def list_asset_uploads(self, asset_id: str) -> list[tuple[AssetUploadModel, str]]:
        stmt = (
            select(AssetUploadModel, UserModel.email)
            .join(UserModel, AssetUploadModel.uploader_id == UserModel.user_id)
            .where(AssetUploadModel.asset_id == asset_id)
            .order_by(AssetUploadModel.created_at.asc())
        )
        return [(row[0], row[1]) for row in self._db.execute(stmt).all()]

    def create_video_import(
        self,
        *,
        scene_id: str,
        uploader_id: str,
        filename: str,
        sha256: str,
        storage_key: str,
        size_bytes: int,
        start_seconds: float,
        duration_seconds: float | None,
        fps: float,
        max_frames: int,
        ffmpeg_version: str,
    ) -> VideoImportModel:
        video = VideoImportModel(
            scene_id=scene_id,
            uploader_id=uploader_id,
            filename=filename,
            sha256=sha256,
            storage_key=storage_key,
            size_bytes=size_bytes,
            start_seconds=start_seconds,
            duration_seconds=duration_seconds,
            fps=fps,
            max_frames=max_frames,
            ffmpeg_version=ffmpeg_version,
        )
        self._db.add(video)
        self._db.flush()
        return video

    def add_video_candidate(
        self,
        *,
        video_id: str,
        frame_index: int,
        filename: str,
        sha256: str,
        storage_key: str,
        width: int,
        height: int,
        size_bytes: int,
    ) -> VideoCandidateModel:
        cand = VideoCandidateModel(
            video_id=video_id,
            frame_index=frame_index,
            filename=filename,
            sha256=sha256,
            storage_key=storage_key,
            width=width,
            height=height,
            size_bytes=size_bytes,
        )
        self._db.add(cand)
        self._db.flush()
        return cand

    def list_videos_with_candidates(
        self,
        scene_id: str,
    ) -> list[tuple[VideoImportModel, list[VideoCandidateModel]]]:
        videos = list(
            self._db.scalars(
                select(VideoImportModel)
                .where(VideoImportModel.scene_id == scene_id)
                .order_by(VideoImportModel.created_at.desc())
            ).all()
        )
        out: list[tuple[VideoImportModel, list[VideoCandidateModel]]] = []
        for video in videos:
            cands = list(
                self._db.scalars(
                    select(VideoCandidateModel)
                    .where(VideoCandidateModel.video_id == video.video_id)
                    .order_by(VideoCandidateModel.frame_index.asc())
                ).all()
            )
            out.append((video, cands))
        return out

    def get_video_in_scene(self, scene_id: str, video_id: str) -> VideoImportModel | None:
        return self._db.scalar(
            select(VideoImportModel).where(
                VideoImportModel.scene_id == scene_id,
                VideoImportModel.video_id == video_id,
            )
        )

    def get_video_candidates(self, video_id: str) -> list[VideoCandidateModel]:
        return list(
            self._db.scalars(
                select(VideoCandidateModel)
                .where(VideoCandidateModel.video_id == video_id)
                .order_by(VideoCandidateModel.frame_index.asc())
            ).all()
        )

    def get_revision_by_manifest(
        self,
        *,
        scene_id: str,
        manifest_sha256: str,
    ) -> RevisionModel | None:
        return self._db.scalar(
            select(RevisionModel).where(
                RevisionModel.scene_id == scene_id,
                RevisionModel.manifest_sha256 == manifest_sha256,
            )
        )

    def next_revision_version(self, scene_id: str) -> int:
        current = self._db.scalar(
            select(func.max(RevisionModel.version)).where(RevisionModel.scene_id == scene_id)
        )
        return int(current or 0) + 1

    def create_revision(
        self,
        *,
        scene_id: str,
        creator_id: str,
        version: int,
        layout_key: str | None,
        manifest_sha256: str,
        asset_ids: list[str],
    ) -> RevisionModel:
        rev = RevisionModel(
            scene_id=scene_id,
            creator_id=creator_id,
            version=version,
            layout_key=layout_key,
            manifest_sha256=manifest_sha256,
        )
        self._db.add(rev)
        self._db.flush()
        for idx, asset_id in enumerate(asset_ids):
            self._db.add(
                RevisionAssetModel(
                    revision_id=rev.revision_id,
                    asset_id=asset_id,
                    order_index=idx,
                )
            )
        self._db.flush()
        return rev

    def list_revision_asset_ids(self, revision_id: str) -> list[str]:
        stmt = (
            select(RevisionAssetModel.asset_id)
            .where(RevisionAssetModel.revision_id == revision_id)
            .order_by(RevisionAssetModel.order_index.asc())
        )
        return list(self._db.scalars(stmt).all())

    def list_revisions(self, scene_id: str) -> list[tuple[RevisionModel, list[str]]]:
        revs = list(
            self._db.scalars(
                select(RevisionModel)
                .where(RevisionModel.scene_id == scene_id)
                .order_by(RevisionModel.version.desc())
            ).all()
        )
        return [(rev, self.list_revision_asset_ids(rev.revision_id)) for rev in revs]

    def mark_scene_archived(self, scene: SceneModel) -> SceneModel:
        if scene.status != "archived":
            scene.status = "archived"
            scene.visibility = "private"
            scene.archived_at = utc_now()
            entry = self._db.scalar(
                select(ShowcaseEntryModel).where(ShowcaseEntryModel.scene_id == scene.scene_id)
            )
            if entry is not None:
                entry.is_published = False
                entry.updated_at = utc_now()
            self._db.flush()
        return scene

    def mark_scene_active(self, scene: SceneModel) -> SceneModel:
        if scene.status != "active":
            scene.status = "active"
            scene.archived_at = None
            self._db.flush()
        return scene
