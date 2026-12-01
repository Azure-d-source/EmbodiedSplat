"""Scene CRUD, multi-source asset upload/withdrawal, MP4 extraction, and revision routes."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile
from fastapi.responses import FileResponse

from ....application.scene_service import SceneService
from ....core.errors import DomainError, ErrorCode
from ....infrastructure.media.image_validator import MAX_IMAGE_BYTES
from ....schemas.auth import AuthUserData
from ....schemas.envelope import ApiResponse, build_success_response
from ....schemas.scenes import (
    AssetData,
    AssetListData,
    AssetUploadListData,
    ImportVideoCandidatesRequest,
    OriginKind,
    RevisionCreateRequest,
    RevisionData,
    RevisionListData,
    SceneCreateRequest,
    SceneData,
    SceneListData,
    SceneUpdateRequest,
    VideoImportData,
    VideoImportListData,
)
from ..dependencies import get_current_user, get_optional_user, get_scene_service

router = APIRouter(prefix="/scenes", tags=["场景与多源采集"])
assets_router = APIRouter(prefix="/assets", tags=["采集资产文件"])


@router.post("", status_code=201, response_model=ApiResponse[SceneData])
def create_scene(
    payload: SceneCreateRequest,
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[SceneData]:
    return build_success_response(service.create_scene(actor, payload), message="场景已创建")


@router.get("", response_model=ApiResponse[SceneListData])
def list_scenes(
    status: str | None = Query(default=None, pattern="^(all|active|archived)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[SceneListData]:
    data, pagination = service.list_scenes(actor, status=status, page=page, page_size=page_size)
    return build_success_response(data, pagination=pagination)


@router.post("/import-public/{showcase_id}", status_code=201, response_model=ApiResponse[SceneData])
def import_public_showcase(
    showcase_id: str,
    title_override: str | None = Query(default=None, max_length=160),
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[SceneData]:
    scene = service.import_public_showcase(
        actor,
        showcase_id=showcase_id,
        title_override=title_override,
    )
    return build_success_response(scene, message="已导入公开样例至工作台")


@router.get("/{scene_id}", response_model=ApiResponse[SceneData])
def get_scene(
    scene_id: str,
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[SceneData]:
    return build_success_response(service.get_scene(actor, scene_id))


@router.patch("/{scene_id}", response_model=ApiResponse[SceneData])
def update_scene(
    scene_id: str,
    payload: SceneUpdateRequest,
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[SceneData]:
    return build_success_response(service.update_scene(actor, scene_id, payload), message="已更新")


@router.post("/{scene_id}/archive", response_model=ApiResponse[SceneData])
def archive_scene(
    scene_id: str,
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[SceneData]:
    return build_success_response(service.archive_scene(actor, scene_id), message="场景已归档")


@router.post("/{scene_id}/restore", response_model=ApiResponse[SceneData])
def restore_scene(
    scene_id: str,
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[SceneData]:
    return build_success_response(service.restore_scene(actor, scene_id), message="场景已恢复")


@router.post("/{scene_id}/assets", response_model=ApiResponse[AssetData])
async def upload_asset(
    scene_id: str,
    response: Response,
    image: UploadFile = File(...),
    view_label: str = Form(min_length=1, max_length=120),
    capture_id: str | None = Form(default=None, max_length=128),
    origin_kind: OriginKind = Form(default="user_photo"),
    layout_key: str | None = Form(default=None, max_length=64),
    sim_pose_json: str | None = Form(default=None, max_length=4000),
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[AssetData]:
    raw_bytes = await image.read(MAX_IMAGE_BYTES + 1)
    parsed_pose: dict[str, Any] | None = None
    if sim_pose_json:
        try:
            loaded = json.loads(sim_pose_json)
            if not isinstance(loaded, dict):
                raise ValueError("sim_pose_json must be a JSON object")
            parsed_pose = loaded
        except ValueError as exc:
            raise DomainError(
                ErrorCode.INVALID_REQUEST,
                f"sim_pose_json 格式无效：{exc}",
                http_status=422,
            ) from exc

    asset, created = service.upload_asset(
        actor,
        scene_id=scene_id,
        raw_bytes=raw_bytes,
        filename=image.filename or "photo.png",
        view_label=view_label,
        capture_id=capture_id,
        origin_kind=origin_kind,
        layout_key=layout_key,
        sim_pose=parsed_pose,
    )
    response.status_code = 201 if created else 200
    return build_success_response(asset, message="照片已上传" if created else "复用已有照片")


@router.get("/{scene_id}/assets", response_model=ApiResponse[AssetListData])
def list_assets(
    scene_id: str,
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[AssetListData]:
    return build_success_response(service.list_assets(actor, scene_id))


@router.get(
    "/{scene_id}/assets/{asset_id}/uploads",
    response_model=ApiResponse[AssetUploadListData],
)
def get_asset_uploads(
    scene_id: str,
    asset_id: str,
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[AssetUploadListData]:
    return build_success_response(service.get_asset_uploads(actor, scene_id, asset_id))


@router.delete("/{scene_id}/assets/{asset_id}", response_model=ApiResponse[dict[str, bool]])
def withdraw_asset(
    scene_id: str,
    asset_id: str,
    force: bool = Query(default=False),
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[dict[str, bool]]:
    service.withdraw_asset(actor, scene_id, asset_id, force=force)
    return build_success_response({"withdrawn": True}, message="照片已撤下")


@router.put("/{scene_id}/assets/{asset_id}/replace", response_model=ApiResponse[AssetData])
async def replace_asset(
    scene_id: str,
    asset_id: str,
    image: UploadFile = File(...),
    view_label: str | None = Form(default=None, max_length=120),
    origin_kind: OriginKind | None = Form(default=None),
    layout_key: str | None = Form(default=None, max_length=64),
    sim_pose_json: str | None = Form(default=None, max_length=4000),
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[AssetData]:
    raw_bytes = await image.read(MAX_IMAGE_BYTES + 1)
    parsed_pose: dict[str, Any] | None = None
    if sim_pose_json:
        try:
            loaded = json.loads(sim_pose_json)
            if not isinstance(loaded, dict):
                raise ValueError("sim_pose_json must be a JSON object")
            parsed_pose = loaded
        except ValueError as exc:
            raise DomainError(
                ErrorCode.INVALID_REQUEST,
                f"sim_pose_json 格式无效：{exc}",
                http_status=422,
            ) from exc

    replaced = service.replace_asset(
        actor,
        scene_id=scene_id,
        asset_id=asset_id,
        raw_bytes=raw_bytes,
        filename=image.filename or "photo.png",
        view_label=view_label,
        origin_kind=origin_kind,
        layout_key=layout_key,
        sim_pose=parsed_pose,
    )
    return build_success_response(replaced, message="照片已更新替换")


@router.post("/{scene_id}/videos", status_code=201, response_model=ApiResponse[VideoImportData])
async def upload_video(
    scene_id: str,
    request: Request,
    filename: str = Query(default="capture.mp4", min_length=1, max_length=255),
    start_seconds: float = Query(default=0.0, ge=0.0),
    duration_seconds: float | None = Query(default=None, gt=0.0),
    fps: float = Query(default=2.0, ge=0.1, le=30.0),
    max_frames: int = Query(default=24, ge=1, le=120),
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[VideoImportData]:
    raw_video = await request.body()
    data = service.upload_video_and_extract(
        actor,
        scene_id=scene_id,
        raw_video_bytes=raw_video,
        filename=filename,
        start_seconds=start_seconds,
        duration_seconds=duration_seconds,
        fps=fps,
        max_frames=max_frames,
    )
    return build_success_response(data, message="视频抽帧完成")


@router.get("/{scene_id}/videos", response_model=ApiResponse[VideoImportListData])
def list_videos(
    scene_id: str,
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[VideoImportListData]:
    return build_success_response(service.list_videos(actor, scene_id))


@router.post(
    "/{scene_id}/videos/{video_id}/import",
    status_code=201,
    response_model=ApiResponse[AssetListData],
)
def import_video_candidates(
    scene_id: str,
    video_id: str,
    payload: ImportVideoCandidatesRequest,
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[AssetListData]:
    return build_success_response(
        service.import_video_candidates(
            actor,
            scene_id=scene_id,
            video_id=video_id,
            payload=payload,
        ),
        message="已导入选中视频帧",
    )


@router.post("/{scene_id}/revisions", response_model=ApiResponse[RevisionData])
def create_revision(
    scene_id: str,
    payload: RevisionCreateRequest,
    response: Response,
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[RevisionData]:
    revision, created = service.create_revision(actor, scene_id, payload)
    response.status_code = 201 if created else 200
    return build_success_response(revision, message="批次已冻结" if created else "复用已有批次")


@router.get("/{scene_id}/revisions", response_model=ApiResponse[RevisionListData])
def list_revisions(
    scene_id: str,
    actor: AuthUserData = Depends(get_current_user),
    service: SceneService = Depends(get_scene_service),
) -> ApiResponse[RevisionListData]:
    return build_success_response(service.list_revisions(actor, scene_id))


@assets_router.get("/{asset_id}/file", response_class=FileResponse)
def get_asset_file(
    asset_id: str,
    actor: AuthUserData | None = Depends(get_optional_user),
    service: SceneService = Depends(get_scene_service),
) -> FileResponse:
    path, media_type = service.get_asset_file(actor, asset_id)
    return FileResponse(
        path,
        media_type=media_type,
        headers={"X-Content-Type-Options": "nosniff"},
    )
