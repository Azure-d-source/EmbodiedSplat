"""Pydantic v2 DTOs for Scene CRUD, Multi-Source Assets, MP4 Imports, and Revisions."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

OriginKind = Literal["public_dataset", "user_photo", "video_frame", "sim_arm", "sim_snake"]


class SceneCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=2000)
    source_kind: str = Field(default="multi_source", min_length=1, max_length=32)


class SceneUpdateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=2000)


class SceneData(BaseModel):
    scene_id: str
    team_id: str
    creator_id: str
    title: str
    description: str
    source_kind: str
    visibility: str
    status: str
    cover_asset_id: str | None = None
    archived_at: datetime | None = None
    created_at: datetime


class SceneListData(BaseModel):
    items: list[SceneData]


class AssetData(BaseModel):
    asset_id: str
    scene_id: str
    uploader_id: str
    capture_id: str
    filename: str
    origin_kind: str
    layout_key: str | None = None
    view_label: str
    sha256: str
    media_type: str
    size_bytes: int
    width: int
    height: int
    sim_pose: dict[str, Any] | None = None
    file_url: str
    in_revision: bool = False
    created_at: datetime


class AssetListData(BaseModel):
    items: list[AssetData]


class AssetUploadRecordData(BaseModel):
    upload_id: str
    asset_id: str
    uploader_id: str
    uploader_email: str
    capture_id: str
    view_label: str
    source_video_id: str | None = None
    created_at: datetime


class AssetUploadListData(BaseModel):
    items: list[AssetUploadRecordData]


class VideoCandidateData(BaseModel):
    candidate_id: str
    frame_index: int
    filename: str
    sha256: str
    width: int
    height: int
    size_bytes: int
    imported_asset_id: str | None = None


class VideoImportData(BaseModel):
    video_id: str
    scene_id: str
    filename: str
    sha256: str
    size_bytes: int
    start_seconds: float
    duration_seconds: float | None = None
    fps: float
    max_frames: int
    ffmpeg_version: str
    created_at: datetime
    candidates: list[VideoCandidateData]


class VideoImportListData(BaseModel):
    items: list[VideoImportData]


class ImportVideoCandidatesRequest(BaseModel):
    candidate_ids: list[str] = Field(min_length=1, max_length=120)
    layout_key: str | None = Field(default=None, max_length=64)
    view_label_prefix: str = Field(default="视频帧", min_length=1, max_length=64)


class RevisionCreateRequest(BaseModel):
    asset_ids: list[str] = Field(min_length=1, max_length=500)


class RevisionData(BaseModel):
    revision_id: str
    scene_id: str
    creator_id: str
    version: int
    layout_key: str | None = None
    manifest_sha256: str
    asset_ids: list[str]
    created_at: datetime


class RevisionListData(BaseModel):
    items: list[RevisionData]
