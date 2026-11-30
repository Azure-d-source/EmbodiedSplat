"""Application service for guest-readable Public Showcase & admin publishing."""

from __future__ import annotations

from sqlalchemy.orm import Session, sessionmaker

from ..core.errors import DomainError, ErrorCode
from ..infrastructure.db.models import SceneModel, ShowcaseEntryModel
from ..infrastructure.db.repositories.showcase_repo import ShowcaseRepository
from ..schemas.auth import AuthUserData
from ..schemas.envelope import PaginationMeta
from ..schemas.showcase import (
    PublicBenchmarkItem,
    PublicBenchmarkListData,
    PublishShowcaseRequest,
    ShowcaseItemData,
    ShowcaseListData,
)


def _to_showcase_item(entry: ShowcaseEntryModel, scene: SceneModel) -> ShowcaseItemData:
    return ShowcaseItemData(
        showcase_id=entry.showcase_id,
        scene_id=scene.scene_id,
        title=scene.title,
        description=scene.description,
        source_kind=scene.source_kind,
        category=entry.category,
        summary=entry.summary,
        preview_glb_url=entry.preview_glb_url,
        preview_sog_url=entry.preview_sog_url,
        metrics_summary=dict(entry.metrics_summary_json or {}),
        sort_order=entry.sort_order,
        updated_at=entry.updated_at,
    )


class ShowcaseService:
    """Orchestrates public showcase browsing and admin publish/unpublish actions."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def list_public_scenes(
        self,
        *,
        page: int = 1,
        page_size: int = 20,
        category: str | None = None,
    ) -> tuple[ShowcaseListData, PaginationMeta]:
        offset = (page - 1) * page_size
        with self._session_factory() as db:
            repo = ShowcaseRepository(db)
            rows, total = repo.list_published_entries(
                offset=offset,
                limit=page_size,
                category=category,
            )
            items = [_to_showcase_item(entry, scene) for entry, scene in rows]
            pagination = PaginationMeta(
                page=page,
                page_size=page_size,
                total=total,
                has_more=(offset + len(items)) < total,
            )
            return ShowcaseListData(items=items), pagination

    def get_public_scene(self, showcase_id: str) -> ShowcaseItemData:
        with self._session_factory() as db:
            repo = ShowcaseRepository(db)
            pair = repo.get_published_entry(showcase_id)
            if pair is None:
                raise DomainError(
                    ErrorCode.SCENE_NOT_FOUND,
                    "未找到该公开展示场景。",
                    http_status=404,
                )
            return _to_showcase_item(pair[0], pair[1])

    def list_public_benchmarks(self) -> PublicBenchmarkListData:
        with self._session_factory() as db:
            repo = ShowcaseRepository(db)
            rows = repo.list_public_benchmarks()
            items = [
                PublicBenchmarkItem(
                    benchmark_id=row.benchmark_id,
                    scene_name=row.scene_name,
                    method_name=row.method_name,
                    recipe_version=row.recipe_version,
                    carrier_type=row.carrier_type,
                    psnr_mean=row.psnr_mean,
                    ssim_mean=row.ssim_mean,
                    edge_mae_mean=row.edge_mae_mean,
                    notes=row.notes,
                    created_at=row.created_at,
                )
                for row in rows
            ]
            return PublicBenchmarkListData(items=items)

    def publish_scene(
        self,
        actor: AuthUserData,
        payload: PublishShowcaseRequest,
    ) -> ShowcaseItemData:
        if actor.role != "admin":
            raise DomainError(
                ErrorCode.PERM_FORBIDDEN,
                "仅团队管理员可将场景发布到公开展厅。",
                http_status=403,
            )
        with self._session_factory() as db:
            repo = ShowcaseRepository(db)
            scene = repo.get_scene_for_team(payload.scene_id, actor.team_id)
            if scene is None:
                raise DomainError(
                    ErrorCode.SCENE_NOT_FOUND,
                    "未找到该场景或无访问权限。",
                    http_status=404,
                )
            if scene.status == "archived":
                raise DomainError(
                    ErrorCode.SCENE_ARCHIVED,
                    "已归档场景不可发布到公开展厅。",
                    http_status=409,
                )
            entry = repo.upsert_showcase_entry(
                scene=scene,
                category=payload.category.strip(),
                summary=payload.summary.strip(),
                preview_glb_url=payload.preview_glb_url,
                preview_sog_url=payload.preview_sog_url,
                metrics_summary=payload.metrics_summary,
                sort_order=payload.sort_order,
            )
            db.commit()
            return _to_showcase_item(entry, scene)

    def unpublish_scene(self, actor: AuthUserData, scene_id: str) -> dict[str, str]:
        if actor.role != "admin":
            raise DomainError(
                ErrorCode.PERM_FORBIDDEN,
                "仅团队管理员可下架公开展示场景。",
                http_status=403,
            )
        with self._session_factory() as db:
            repo = ShowcaseRepository(db)
            scene = repo.get_scene_for_team(scene_id, actor.team_id)
            if scene is None:
                raise DomainError(
                    ErrorCode.SCENE_NOT_FOUND,
                    "未找到该场景或无访问权限。",
                    http_status=404,
                )
            repo.unpublish_scene(scene)
            db.commit()
            return {"scene_id": scene.scene_id, "visibility": scene.visibility}
