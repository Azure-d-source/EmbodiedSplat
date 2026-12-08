"""Application service for scenes, multi-source ingestion, MP4 extraction, and revisions."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path, PureWindowsPath
from tempfile import TemporaryDirectory
from typing import Any
from uuid import uuid4

from sqlalchemy.orm import Session, sessionmaker

from ..core.errors import DomainError, ErrorCode
from ..domain.ports import StoragePort
from ..infrastructure.db.base import utc_now
from ..infrastructure.db.models import (
    MediaAssetModel,
    RevisionModel,
    SceneModel,
    VideoCandidateModel,
    VideoImportModel,
)
from ..infrastructure.db.repositories.scene_repo import SceneRepository
from ..infrastructure.media.image_validator import validate_and_decode_image
from ..infrastructure.media.video_extractor import MAX_VIDEO_BYTES, VideoExtractorPort
from ..schemas.auth import AuthUserData
from ..schemas.envelope import PaginationMeta
from ..schemas.scenes import (
    AssetData,
    AssetListData,
    AssetUploadListData,
    AssetUploadRecordData,
    ImportVideoCandidatesRequest,
    RevisionCreateRequest,
    RevisionData,
    RevisionListData,
    SceneCreateRequest,
    SceneData,
    SceneListData,
    SceneUpdateRequest,
    VideoCandidateData,
    VideoImportData,
    VideoImportListData,
)


def _to_scene_data(scene: SceneModel) -> SceneData:
    return SceneData(
        scene_id=scene.scene_id,
        team_id=scene.team_id,
        creator_id=scene.creator_id,
        title=scene.title,
        description=scene.description,
        source_kind=scene.source_kind,
        visibility=scene.visibility,
        status=scene.status,
        cover_asset_id=scene.cover_asset_id,
        archived_at=scene.archived_at,
        created_at=scene.created_at,
    )


def _to_asset_data(asset: MediaAssetModel, *, in_revision: bool) -> AssetData:
    return AssetData(
        asset_id=asset.asset_id,
        scene_id=asset.scene_id,
        uploader_id=asset.uploader_id,
        capture_id=asset.capture_id,
        filename=asset.filename,
        origin_kind=asset.origin_kind,
        layout_key=asset.layout_key,
        view_label=asset.view_label,
        sha256=asset.sha256,
        media_type=asset.media_type,
        size_bytes=asset.size_bytes,
        width=asset.width,
        height=asset.height,
        sim_pose=asset.sim_pose_json,
        file_url=f"/api/v1/assets/{asset.asset_id}/file",
        in_revision=in_revision,
        created_at=asset.created_at,
    )


def _to_video_data(
    video: VideoImportModel,
    candidates: list[VideoCandidateModel],
) -> VideoImportData:
    return VideoImportData(
        video_id=video.video_id,
        scene_id=video.scene_id,
        filename=video.filename,
        sha256=video.sha256,
        size_bytes=video.size_bytes,
        start_seconds=video.start_seconds,
        duration_seconds=video.duration_seconds,
        fps=video.fps,
        max_frames=video.max_frames,
        ffmpeg_version=video.ffmpeg_version,
        created_at=video.created_at,
        candidates=[
            VideoCandidateData(
                candidate_id=c.candidate_id,
                frame_index=c.frame_index,
                filename=c.filename,
                sha256=c.sha256,
                width=c.width,
                height=c.height,
                size_bytes=c.size_bytes,
                imported_asset_id=c.imported_asset_id,
            )
            for c in candidates
        ],
    )


def _to_revision_data(rev: RevisionModel, asset_ids: list[str]) -> RevisionData:
    return RevisionData(
        revision_id=rev.revision_id,
        scene_id=rev.scene_id,
        creator_id=rev.creator_id,
        version=rev.version,
        layout_key=rev.layout_key,
        manifest_sha256=rev.manifest_sha256,
        asset_ids=asset_ids,
        created_at=rev.created_at,
    )


class SceneService:
    """Orchestrates scenes, multi-source asset ingestion, MP4 extraction, and revisions."""

    def __init__(
        self,
        session_factory: sessionmaker[Session],
        storage: StoragePort,
        video_extractor: VideoExtractorPort,
    ) -> None:
        self._session_factory = session_factory
        self._storage = storage
        self._video_extractor = video_extractor

    @staticmethod
    def _require_team_scene(
        repo: SceneRepository,
        scene_id: str,
        actor: AuthUserData,
        *,
        require_active: bool = False,
        require_manager: bool = False,
    ) -> SceneModel:
        scene = repo.get_scene_for_team(scene_id, actor.team_id)
        if scene is None:
            raise DomainError(
                ErrorCode.SCENE_NOT_FOUND,
                "未找到该场景或无团队访问权限。",
                http_status=404,
            )
        if require_manager and actor.role != "admin" and scene.creator_id != actor.user_id:
            raise DomainError(
                ErrorCode.PERM_FORBIDDEN,
                "仅场景创建者或团队管理员可执行此操作。",
                http_status=403,
            )
        if require_active and scene.status == "archived":
            raise DomainError(
                ErrorCode.SCENE_ARCHIVED,
                "场景已归档，当前仅支持只读查看。",
                http_status=409,
            )
        return scene

    def create_scene(self, actor: AuthUserData, payload: SceneCreateRequest) -> SceneData:
        title = payload.title.strip()
        if not title:
            raise DomainError(ErrorCode.INVALID_REQUEST, "场景名称不能为空。", http_status=422)
        with self._session_factory() as db:
            repo = SceneRepository(db)
            scene = repo.create_scene(
                team_id=actor.team_id,
                creator_id=actor.user_id,
                title=title,
                description=payload.description.strip(),
                source_kind=payload.source_kind.strip(),
            )
            db.commit()
            return _to_scene_data(scene)

    def list_scenes(
        self,
        actor: AuthUserData,
        *,
        status: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[SceneListData, PaginationMeta]:
        offset = (page - 1) * page_size
        with self._session_factory() as db:
            repo = SceneRepository(db)
            rows, total = repo.list_scenes(
                team_id=actor.team_id,
                status=status,
                offset=offset,
                limit=page_size,
            )
            items = [_to_scene_data(row) for row in rows]
            pagination = PaginationMeta(
                page=page,
                page_size=page_size,
                total=total,
                has_more=(offset + len(items)) < total,
            )
            return SceneListData(items=items), pagination

    def get_scene(self, actor: AuthUserData, scene_id: str) -> SceneData:
        with self._session_factory() as db:
            repo = SceneRepository(db)
            scene = self._require_team_scene(repo, scene_id, actor)
            return _to_scene_data(scene)

    def update_scene(
        self,
        actor: AuthUserData,
        scene_id: str,
        payload: SceneUpdateRequest,
    ) -> SceneData:
        title = payload.title.strip()
        if not title:
            raise DomainError(ErrorCode.INVALID_REQUEST, "场景名称不能为空。", http_status=422)
        with self._session_factory() as db:
            repo = SceneRepository(db)
            scene = self._require_team_scene(
                repo, scene_id, actor, require_active=True, require_manager=True
            )
            scene.title = title
            if payload.description is not None:
                scene.description = payload.description.strip()
            db.commit()
            return _to_scene_data(scene)

    def archive_scene(self, actor: AuthUserData, scene_id: str) -> SceneData:
        with self._session_factory() as db:
            repo = SceneRepository(db)
            scene = self._require_team_scene(repo, scene_id, actor, require_manager=True)
            repo.mark_scene_archived(scene)
            db.commit()
            return _to_scene_data(scene)

    def restore_scene(self, actor: AuthUserData, scene_id: str) -> SceneData:
        with self._session_factory() as db:
            repo = SceneRepository(db)
            scene = self._require_team_scene(repo, scene_id, actor, require_manager=True)
            repo.mark_scene_active(scene)
            db.commit()
            return _to_scene_data(scene)

    def import_public_showcase(
        self,
        actor: AuthUserData,
        *,
        showcase_id: str,
        title_override: str | None = None,
    ) -> SceneData:
        with self._session_factory() as db:
            repo = SceneRepository(db)
            pair = repo.get_published_showcase_scene(showcase_id)
            if pair is None:
                raise DomainError(
                    ErrorCode.SCENE_NOT_FOUND,
                    "未找到该公开展示样例。",
                    http_status=404,
                )
            entry, public_scene = pair
            source_assets = repo.list_active_assets(public_scene.scene_id)
            copied_count = len(source_assets)
            lineage_note = (
                f"[克隆自公开样例 {entry.showcase_id} · 已复制 {copied_count} 帧原素材]"
                if copied_count > 0
                else (
                    f"[克隆自公开样例 {entry.showcase_id}"
                    " · 仅克隆场景壳（公开样例未附带原图，请导入新照片/MP4）]"
                )
            )
            cloned_title = (title_override or f"{public_scene.title}（工作台克隆）").strip()
            cloned = repo.create_scene(
                team_id=actor.team_id,
                creator_id=actor.user_id,
                title=cloned_title[:160],
                description=f"{lineage_note} {public_scene.description}".strip(),
                source_kind=public_scene.source_kind,
            )
            for idx, src in enumerate(source_assets, start=1):
                cloned_asset = repo.create_asset(
                    scene_id=cloned.scene_id,
                    uploader_id=actor.user_id,
                    capture_id=f"clone-{src.asset_id}-{idx}",
                    filename=src.filename,
                    origin_kind=src.origin_kind,
                    layout_key=src.layout_key,
                    view_label=src.view_label,
                    sha256=src.sha256,
                    storage_key=src.storage_key,
                    media_type=src.media_type,
                    size_bytes=src.size_bytes,
                    width=src.width,
                    height=src.height,
                    sim_pose_json=src.sim_pose_json,
                )
                repo.create_asset_upload(
                    scene_id=cloned.scene_id,
                    asset_id=cloned_asset.asset_id,
                    uploader_id=actor.user_id,
                    capture_id=cloned_asset.capture_id,
                    view_label=cloned_asset.view_label,
                )
            db.commit()
            return _to_scene_data(cloned)

    def upload_asset(
        self,
        actor: AuthUserData,
        *,
        scene_id: str,
        raw_bytes: bytes,
        filename: str,
        view_label: str,
        capture_id: str | None,
        origin_kind: str,
        layout_key: str | None,
        sim_pose: dict[str, Any] | None = None,
    ) -> tuple[AssetData, bool]:
        clean_view = view_label.strip()
        if not clean_view:
            raise DomainError(ErrorCode.INVALID_REQUEST, "机位名称不能为空。", http_status=422)
        if capture_id is not None and not capture_id.strip():
            raise DomainError(ErrorCode.INVALID_REQUEST, "采集编号不可为空白。", http_status=422)
        clean_capture = capture_id.strip() if capture_id else uuid4().hex
        clean_layout = layout_key.strip() if layout_key and layout_key.strip() else None
        safe_name = PureWindowsPath(filename or "").name[:255] or "photo.png"

        validated = validate_and_decode_image(raw_bytes)
        storage_key = f"photos/{validated.sha256}{validated.extension}"

        with self._session_factory() as db:
            repo = SceneRepository(db)
            self._require_team_scene(repo, scene_id, actor, require_active=True)

            prior = repo.get_upload_by_capture(
                scene_id=scene_id,
                uploader_id=actor.user_id,
                capture_id=clean_capture,
            )
            if prior is not None:
                _, prior_asset = prior
                if prior_asset.sha256 != validated.sha256:
                    raise DomainError(
                        ErrorCode.CAPTURE_CONFLICT,
                        "该采集编号已关联另一张不同内容の写真。",
                        http_status=409,
                    )
                in_rev = repo.is_asset_in_revision(prior_asset.asset_id)
                return _to_asset_data(prior_asset, in_revision=in_rev), False

            existing = repo.get_active_asset_by_sha256(
                scene_id=scene_id,
                sha256=validated.sha256,
            )
            if existing is not None:
                repo.create_asset_upload(
                    scene_id=scene_id,
                    asset_id=existing.asset_id,
                    uploader_id=actor.user_id,
                    capture_id=clean_capture,
                    view_label=clean_view,
                )
                db.commit()
                in_rev = repo.is_asset_in_revision(existing.asset_id)
                return _to_asset_data(existing, in_revision=in_rev), False

            if not self._storage.exists(storage_key):
                self._storage.write_bytes(storage_key, validated.data)

            asset = repo.create_asset(
                scene_id=scene_id,
                uploader_id=actor.user_id,
                capture_id=clean_capture,
                filename=safe_name,
                origin_kind=origin_kind,
                layout_key=clean_layout,
                view_label=clean_view,
                sha256=validated.sha256,
                storage_key=storage_key,
                media_type=validated.media_type,
                size_bytes=validated.size_bytes,
                width=validated.width,
                height=validated.height,
                sim_pose_json=sim_pose,
            )
            repo.create_asset_upload(
                scene_id=scene_id,
                asset_id=asset.asset_id,
                uploader_id=actor.user_id,
                capture_id=clean_capture,
                view_label=clean_view,
            )
            db.commit()
            return _to_asset_data(asset, in_revision=False), True

    def list_assets(self, actor: AuthUserData, scene_id: str) -> AssetListData:
        with self._session_factory() as db:
            repo = SceneRepository(db)
            self._require_team_scene(repo, scene_id, actor)
            assets = repo.list_active_assets(scene_id)
            in_rev_ids = repo.list_asset_ids_in_revisions(scene_id)
            return AssetListData(
                items=[
                    _to_asset_data(item, in_revision=item.asset_id in in_rev_ids)
                    for item in assets
                ]
            )

    def get_asset_uploads(
        self,
        actor: AuthUserData,
        scene_id: str,
        asset_id: str,
    ) -> AssetUploadListData:
        with self._session_factory() as db:
            repo = SceneRepository(db)
            self._require_team_scene(repo, scene_id, actor)
            asset = repo.get_asset_in_scene(scene_id, asset_id)
            if asset is None:
                raise DomainError(ErrorCode.SCENE_NOT_FOUND, "未找到该采集照片。", http_status=404)
            rows = repo.list_asset_uploads(asset_id)
            return AssetUploadListData(
                items=[
                    AssetUploadRecordData(
                        upload_id=u.upload_id,
                        asset_id=u.asset_id,
                        uploader_id=u.uploader_id,
                        uploader_email=email,
                        capture_id=u.capture_id,
                        view_label=u.view_label,
                        source_video_id=u.source_video_id,
                        created_at=u.created_at,
                    )
                    for u, email in rows
                ]
            )

    def withdraw_asset(
        self,
        actor: AuthUserData,
        scene_id: str,
        asset_id: str,
        *,
        force: bool = False,
    ) -> None:
        with self._session_factory() as db:
            repo = SceneRepository(db)
            scene = self._require_team_scene(repo, scene_id, actor, require_active=True)
            asset = repo.get_asset_in_scene(scene_id, asset_id)
            if asset is None:
                raise DomainError(ErrorCode.SCENE_NOT_FOUND, "未找到该照片。", http_status=404)
            if asset.withdrawn_at is not None:
                return
            if (
                actor.role != "admin"
                and scene.creator_id != actor.user_id
                and asset.uploader_id != actor.user_id
            ):
                raise DomainError(
                    ErrorCode.PERM_FORBIDDEN,
                    "仅首次上传者、场景创建者或管理员可撤下照片。",
                    http_status=403,
                )
            if not force and repo.is_asset_in_revision(asset.asset_id):
                raise DomainError(
                    ErrorCode.ASSET_IN_USE,
                    "该照片已被冻结批次引用，无法撤下。",
                    http_status=409,
                )
            asset.withdrawn_at = utc_now()
            asset.withdrawn_by_id = actor.user_id
            db.commit()

    def replace_asset(
        self,
        actor: AuthUserData,
        *,
        scene_id: str,
        asset_id: str,
        raw_bytes: bytes,
        filename: str,
        view_label: str | None = None,
        origin_kind: str | None = None,
        layout_key: str | None = None,
        sim_pose: dict[str, Any] | None = None,
    ) -> AssetData:
        """Atomically replace an unsatisfactory photo with a newly captured or uploaded image."""
        validated = validate_and_decode_image(raw_bytes)
        storage_key = f"photos/{validated.sha256}{validated.extension}"
        safe_name = PureWindowsPath(filename or "").name[:255] or "photo.png"

        with self._session_factory() as db:
            repo = SceneRepository(db)
            scene = self._require_team_scene(repo, scene_id, actor, require_active=True)
            old_asset = repo.get_asset_in_scene(scene_id, asset_id)
            if old_asset is None or old_asset.withdrawn_at is not None:
                raise DomainError(
                    ErrorCode.SCENE_NOT_FOUND,
                    "未找到待替换的照片。",
                    http_status=404,
                )
            if (
                actor.role != "admin"
                and scene.creator_id != actor.user_id
                and old_asset.uploader_id != actor.user_id
            ):
                raise DomainError(
                    ErrorCode.PERM_FORBIDDEN,
                    "仅首次上传者、场景创建者或管理员可替换照片。",
                    http_status=403,
                )

            resolved_view = (
                view_label.strip()
                if view_label and view_label.strip()
                else old_asset.view_label
            )
            resolved_origin = origin_kind or old_asset.origin_kind
            resolved_layout = (
                layout_key.strip()
                if layout_key is not None and layout_key.strip()
                else old_asset.layout_key
            )
            resolved_pose = sim_pose if sim_pose is not None else old_asset.sim_pose_json

            if not self._storage.exists(storage_key):
                self._storage.write_bytes(storage_key, validated.data)

            # Soft-withdraw old asset first so historical frozen revisions preserve audit integrity
            old_asset.withdrawn_at = utc_now()
            old_asset.withdrawn_by_id = actor.user_id

            capture_id = uuid4().hex
            new_asset = repo.create_asset(
                scene_id=scene_id,
                uploader_id=actor.user_id,
                capture_id=capture_id,
                filename=safe_name,
                origin_kind=resolved_origin,
                layout_key=resolved_layout,
                view_label=resolved_view,
                sha256=validated.sha256,
                storage_key=storage_key,
                media_type=validated.media_type,
                size_bytes=validated.size_bytes,
                width=validated.width,
                height=validated.height,
                sim_pose_json=resolved_pose,
            )
            repo.create_asset_upload(
                scene_id=scene_id,
                asset_id=new_asset.asset_id,
                uploader_id=actor.user_id,
                capture_id=capture_id,
                view_label=resolved_view,
            )
            db.commit()
            return _to_asset_data(new_asset, in_revision=False)

    def get_asset_file(
        self,
        actor: AuthUserData | None,
        asset_id: str,
    ) -> tuple[Path, str]:
        with self._session_factory() as db:
            repo = SceneRepository(db)
            asset = repo.get_asset_by_id(asset_id)
            if asset is None or asset.withdrawn_at is not None:
                raise DomainError(ErrorCode.SCENE_NOT_FOUND, "未找到该资产文件。", http_status=404)
            scene = repo.get_scene_by_id(asset.scene_id)
            if scene is None:
                raise DomainError(ErrorCode.SCENE_NOT_FOUND, "未找到关联场景。", http_status=404)
            if scene.visibility != "public" and (
                actor is None or actor.team_id != scene.team_id
            ):
                raise DomainError(
                    ErrorCode.SCENE_NOT_FOUND,
                    "无权访问该资产文件。",
                    http_status=404,
                )
            path = self._storage.resolve_path(asset.storage_key)
            if not path.is_file():
                raise DomainError(ErrorCode.SCENE_NOT_FOUND, "存储文件不存在。", http_status=404)
            return path, asset.media_type

    def upload_video_and_extract(
        self,
        actor: AuthUserData,
        *,
        scene_id: str,
        raw_video_bytes: bytes,
        filename: str,
        start_seconds: float,
        duration_seconds: float | None,
        fps: float,
        max_frames: int,
    ) -> VideoImportData:
        if len(raw_video_bytes) > MAX_VIDEO_BYTES:
            raise DomainError(
                ErrorCode.ASSET_LIMIT_EXCEEDED,
                "MP4 文件大小不能超过 200 MiB。",
                http_status=413,
            )
        safe_name = PureWindowsPath(filename or "").name[:255] or "capture.mp4"
        if not safe_name.lower().endswith(".mp4"):
            raise DomainError(
                ErrorCode.VIDEO_INVALID_FORMAT,
                "仅支持 .mp4 格式视频文件。",
                http_status=422,
            )

        with self._session_factory() as db:
            repo = SceneRepository(db)
            self._require_team_scene(repo, scene_id, actor, require_active=True)

        video_sha256 = hashlib.sha256(raw_video_bytes).hexdigest()
        video_storage_key = f"videos/{video_sha256}.mp4"
        if not self._storage.exists(video_storage_key):
            self._storage.write_bytes(video_storage_key, raw_video_bytes)
        video_path = self._storage.resolve_path(video_storage_key)

        with TemporaryDirectory(prefix="embodied-extract-") as tmp_dir:
            extracted = self._video_extractor.extract_candidates(
                video_path=video_path,
                work_dir=Path(tmp_dir),
                start_seconds=start_seconds,
                duration_seconds=duration_seconds,
                fps=fps,
                max_frames=max_frames,
            )
            if not extracted.candidates:
                raise DomainError(
                    ErrorCode.VIDEO_INVALID_FORMAT,
                    "未能从该时间区间抽取到有效视频帧。",
                    http_status=422,
                )

            with self._session_factory() as db:
                repo = SceneRepository(db)
                self._require_team_scene(repo, scene_id, actor, require_active=True)
                video_record = repo.create_video_import(
                    scene_id=scene_id,
                    uploader_id=actor.user_id,
                    filename=safe_name,
                    sha256=extracted.video_sha256 or video_sha256,
                    storage_key=video_storage_key,
                    size_bytes=len(raw_video_bytes),
                    start_seconds=start_seconds,
                    duration_seconds=duration_seconds,
                    fps=fps,
                    max_frames=max_frames,
                    ffmpeg_version=extracted.ffmpeg_version,
                )
                cand_models: list[VideoCandidateModel] = []
                for cand in extracted.candidates:
                    cand_key = f"videos/candidates/{video_record.video_id}/{cand.filename}"
                    self._storage.write_bytes(cand_key, cand.data)
                    cand_models.append(
                        repo.add_video_candidate(
                            video_id=video_record.video_id,
                            frame_index=cand.frame_index,
                            filename=cand.filename,
                            sha256=cand.sha256,
                            storage_key=cand_key,
                            width=cand.width,
                            height=cand.height,
                            size_bytes=cand.size_bytes,
                        )
                    )
                db.commit()
                return _to_video_data(video_record, cand_models)

    def list_videos(self, actor: AuthUserData, scene_id: str) -> VideoImportListData:
        with self._session_factory() as db:
            repo = SceneRepository(db)
            self._require_team_scene(repo, scene_id, actor)
            pairs = repo.list_videos_with_candidates(scene_id)
            return VideoImportListData(items=[_to_video_data(v, cs) for v, cs in pairs])

    def import_video_candidates(
        self,
        actor: AuthUserData,
        *,
        scene_id: str,
        video_id: str,
        payload: ImportVideoCandidatesRequest,
    ) -> AssetListData:
        with self._session_factory() as db:
            repo = SceneRepository(db)
            self._require_team_scene(repo, scene_id, actor, require_active=True)
            video = repo.get_video_in_scene(scene_id, video_id)
            if video is None:
                raise DomainError(ErrorCode.SCENE_NOT_FOUND, "未找到该视频记录。", http_status=404)
            all_cands = repo.get_video_candidates(video_id)
            by_id = {c.candidate_id: c for c in all_cands}

            chosen: list[VideoCandidateModel] = []
            for cid in payload.candidate_ids:
                cand = by_id.get(cid)
                if cand is None:
                    raise DomainError(
                        ErrorCode.VIDEO_EMPTY_SELECTION,
                        f"候选帧 '{cid}' 不属于当前视频。",
                        http_status=422,
                    )
                chosen.append(cand)

            imported_assets: list[MediaAssetModel] = []
            for cand in chosen:
                existing = repo.get_active_asset_by_sha256(scene_id=scene_id, sha256=cand.sha256)
                if existing is not None:
                    cand.imported_asset_id = existing.asset_id
                    imported_assets.append(existing)
                    continue

                photo_key = f"photos/{cand.sha256}.png"
                if not self._storage.exists(photo_key):
                    self._storage.write_bytes(photo_key, self._storage.read_bytes(cand.storage_key))

                asset = repo.create_asset(
                    scene_id=scene_id,
                    uploader_id=actor.user_id,
                    capture_id=f"video-{video_id[:8]}-{cand.frame_index:04d}",
                    filename=cand.filename,
                    origin_kind="video_frame",
                    layout_key=payload.layout_key,
                    view_label=f"{payload.view_label_prefix}-{cand.frame_index:03d}",
                    sha256=cand.sha256,
                    storage_key=photo_key,
                    media_type="image/png",
                    size_bytes=cand.size_bytes,
                    width=cand.width,
                    height=cand.height,
                    sim_pose_json=None,
                )
                repo.create_asset_upload(
                    scene_id=scene_id,
                    asset_id=asset.asset_id,
                    uploader_id=actor.user_id,
                    capture_id=asset.capture_id,
                    view_label=asset.view_label,
                    source_video_id=video_id,
                )
                cand.imported_asset_id = asset.asset_id
                imported_assets.append(asset)

            db.commit()
            in_rev_ids = repo.list_asset_ids_in_revisions(scene_id)
            return AssetListData(
                items=[
                    _to_asset_data(item, in_revision=item.asset_id in in_rev_ids)
                    for item in imported_assets
                ]
            )

    def create_revision(
        self,
        actor: AuthUserData,
        scene_id: str,
        payload: RevisionCreateRequest,
    ) -> tuple[RevisionData, bool]:
        asset_ids = payload.asset_ids
        if not asset_ids:
            raise DomainError(ErrorCode.REVISION_EMPTY, "批次照片列表不能为空。", http_status=422)
        if len(asset_ids) != len(set(asset_ids)):
            raise DomainError(
                ErrorCode.REVISION_DUPLICATE_ASSET,
                "同一批次中不可包含重复照片。",
                http_status=422,
            )

        manifest_bytes = json.dumps(asset_ids, separators=(",", ":")).encode("utf-8")
        manifest_sha = hashlib.sha256(manifest_bytes).hexdigest()

        with self._session_factory() as db:
            repo = SceneRepository(db)
            self._require_team_scene(repo, scene_id, actor, require_active=True)

            existing = repo.get_revision_by_manifest(
                scene_id=scene_id,
                manifest_sha256=manifest_sha,
            )
            if existing is not None:
                existing_ids = repo.list_revision_asset_ids(existing.revision_id)
                return _to_revision_data(existing, existing_ids), False

            layouts: set[str | None] = set()
            for aid in asset_ids:
                asset = repo.get_asset_in_scene(scene_id, aid)
                if asset is None:
                    raise DomainError(
                        ErrorCode.SCENE_NOT_FOUND,
                        "所选照片必须全部属于当前场景。",
                        http_status=422,
                    )
                if asset.withdrawn_at is not None:
                    raise DomainError(
                        ErrorCode.ASSET_WITHDRAWN,
                        "所选照片包含已撤回素材，无法冻结批次。",
                        http_status=409,
                    )
                layouts.add(asset.layout_key)

            if len(layouts) > 1:
                raise DomainError(
                    ErrorCode.REVISION_MIXED_LAYOUT,
                    "同一批次只可包含同一仿真布局的照片，请按布局分别冻结。",
                    http_status=422,
                )

            layout_key = next(iter(layouts))
            version = repo.next_revision_version(scene_id)
            rev = repo.create_revision(
                scene_id=scene_id,
                creator_id=actor.user_id,
                version=version,
                layout_key=layout_key,
                manifest_sha256=manifest_sha,
                asset_ids=asset_ids,
            )
            db.commit()
            return _to_revision_data(rev, asset_ids), True

    def list_revisions(self, actor: AuthUserData, scene_id: str) -> RevisionListData:
        with self._session_factory() as db:
            repo = SceneRepository(db)
            self._require_team_scene(repo, scene_id, actor)
            pairs = repo.list_revisions(scene_id)
            return RevisionListData(items=[_to_revision_data(rev, ids) for rev, ids in pairs])
