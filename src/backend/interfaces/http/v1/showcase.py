"""Guest-accessible Public Showcase and member/admin publishing endpoints under /api/v1/showcase."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from ....application.showcase_service import ShowcaseService
from ....schemas.auth import AuthUserData
from ....schemas.envelope import ApiResponse, build_success_response
from ....schemas.showcase import (
    PublicBenchmarkListData,
    PublishShowcaseRequest,
    ShowcaseItemData,
    ShowcaseListData,
)
from ..dependencies import get_current_user, get_optional_user, get_showcase_service

router = APIRouter(prefix="/showcase", tags=["公开展厅与公开基准"])


@router.get("/scenes", response_model=ApiResponse[ShowcaseListData])
def list_public_scenes(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    category: str | None = Query(default=None, max_length=64),
    optional_user: AuthUserData | None = Depends(get_optional_user),
    service: ShowcaseService = Depends(get_showcase_service),
) -> ApiResponse[ShowcaseListData]:
    data, pagination = service.list_public_scenes(
        page=page,
        page_size=page_size,
        category=category,
        actor=optional_user,
    )
    return build_success_response(data, pagination=pagination)


@router.get("/scenes/{showcase_id}", response_model=ApiResponse[ShowcaseItemData])
def get_public_scene(
    showcase_id: str,
    optional_user: AuthUserData | None = Depends(get_optional_user),
    service: ShowcaseService = Depends(get_showcase_service),
) -> ApiResponse[ShowcaseItemData]:
    return build_success_response(service.get_public_scene(showcase_id, actor=optional_user))


@router.get("/benchmarks", response_model=ApiResponse[PublicBenchmarkListData])
def list_public_benchmarks(
    service: ShowcaseService = Depends(get_showcase_service),
) -> ApiResponse[PublicBenchmarkListData]:
    return build_success_response(service.list_public_benchmarks())


@router.post("/publish", response_model=ApiResponse[ShowcaseItemData])
def publish_scene(
    payload: PublishShowcaseRequest,
    current_user: AuthUserData = Depends(get_current_user),
    service: ShowcaseService = Depends(get_showcase_service),
) -> ApiResponse[ShowcaseItemData]:
    return build_success_response(
        service.publish_scene(current_user, payload),
        message="已发布至公开展厅",
    )


@router.delete("/scenes/{showcase_id}", response_model=ApiResponse[dict[str, str]])
def delete_public_scene(
    showcase_id: str,
    current_user: AuthUserData = Depends(get_current_user),
    service: ShowcaseService = Depends(get_showcase_service),
) -> ApiResponse[dict[str, str]]:
    return build_success_response(
        service.delete_public_entry(current_user, showcase_id),
        message="已从公开展厅删除",
    )


@router.post("/unpublish/{scene_id}", response_model=ApiResponse[dict[str, str]])
def unpublish_scene(
    scene_id: str,
    current_user: AuthUserData = Depends(get_current_user),
    service: ShowcaseService = Depends(get_showcase_service),
) -> ApiResponse[dict[str, str]]:
    return build_success_response(
        service.unpublish_scene(current_user, scene_id),
        message="已从公开展厅下架",
    )
