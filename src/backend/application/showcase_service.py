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


def _to_showcase_item(
    entry: ShowcaseEntryModel,
    scene: SceneModel,
    *,
    creator_name: str = "",
    actor: AuthUserData | None = None,
) -> ShowcaseItemData:
    can_delete = bool(
        actor is not None and (actor.role == "admin" or scene.creator_id == actor.user_id)
    )
    return ShowcaseItemData(
        showcase_id=entry.showcase_id,
        scene_id=scene.scene_id,
        creator_id=scene.creator_id,
        creator_name=creator_name,
        can_delete=can_delete,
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
    """Orchestrates public showcase browsing, member publishing, and RBAC deletion."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def list_public_scenes(
        self,
        *,
        page: int = 1,
        page_size: int = 20,
        category: str | None = None,
        actor: AuthUserData | None = None,
    ) -> tuple[ShowcaseListData, PaginationMeta]:
        offset = (page - 1) * page_size
        with self._session_factory() as db:
            repo = ShowcaseRepository(db)
            rows, total = repo.list_published_entries(
                offset=offset,
                limit=page_size,
                category=category,
            )
            names = repo.get_user_display_names({scene.creator_id for _, scene in rows})
            items = [
                _to_showcase_item(
                    entry,
                    scene,
                    creator_name=names.get(scene.creator_id, ""),
                    actor=actor,
                )
                for entry, scene in rows
            ]
            pagination = PaginationMeta(
                page=page,
                page_size=page_size,
                total=total,
                has_more=(offset + len(items)) < total,
            )
            return ShowcaseListData(items=items), pagination

    def get_public_scene(
        self,
        showcase_id: str,
        *,
        actor: AuthUserData | None = None,
    ) -> ShowcaseItemData:
        with self._session_factory() as db:
            repo = ShowcaseRepository(db)
            pair = repo.get_published_entry(showcase_id)
            if pair is None:
                raise DomainError(
                    ErrorCode.SCENE_NOT_FOUND,
                    "未找到该公开展示场景。",
                    http_status=404,
                )
            entry, scene = pair
            names = repo.get_user_display_names({scene.creator_id})
            return _to_showcase_item(
                entry,
                scene,
                creator_name=names.get(scene.creator_id, ""),
                actor=actor,
            )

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
        with self._session_factory() as db:
            repo = ShowcaseRepository(db)
            scene = repo.get_scene_for_team(payload.scene_id, actor.team_id)
            if scene is None:
                raise DomainError(
                    ErrorCode.SCENE_NOT_FOUND,
                    "未找到该场景或无访问权限。",
                    http_status=404,
                )
            if actor.role != "admin" and scene.creator_id != actor.user_id:
                raise DomainError(
                    ErrorCode.PERM_FORBIDDEN,
                    "普通成员仅可将自己创建的场景发布到公开展厅。",
                    http_status=403,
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
            return _to_showcase_item(
                entry,
                scene,
                creator_name=actor.display_name,
                actor=actor,
            )

    def delete_public_entry(self, actor: AuthUserData, showcase_id: str) -> dict[str, str]:
        with self._session_factory() as db:
            repo = ShowcaseRepository(db)
            pair = repo.get_entry_with_scene_by_showcase_id(showcase_id)
            if pair is None or not pair[0].is_published or pair[1].visibility != "public":
                raise DomainError(
                    ErrorCode.SCENE_NOT_FOUND,
                    "未找到该公开展示场景。",
                    http_status=404,
                )
            entry, scene = pair
            if actor.role != "admin" and scene.creator_id != actor.user_id:
                raise DomainError(
                    ErrorCode.PERM_FORBIDDEN,
                    "仅管理员或上传者本人可删除该团队公开档案。",
                    http_status=403,
                )
            repo.unpublish_scene(scene)
            db.commit()
            return {
                "showcase_id": entry.showcase_id,
                "scene_id": scene.scene_id,
                "visibility": scene.visibility,
            }

    def unpublish_scene(self, actor: AuthUserData, scene_id: str) -> dict[str, str]:
        with self._session_factory() as db:
            repo = ShowcaseRepository(db)
            scene = repo.get_scene_for_team(scene_id, actor.team_id)
            if scene is None and actor.role == "admin":
                published = repo.get_published_entry_by_scene_id(scene_id)
                scene = published[1] if published is not None else None
            if scene is None:
                raise DomainError(
                    ErrorCode.SCENE_NOT_FOUND,
                    "未找到该场景或无访问权限。",
                    http_status=404,
                )
            if actor.role != "admin" and scene.creator_id != actor.user_id:
                raise DomainError(
                    ErrorCode.PERM_FORBIDDEN,
                    "仅管理员或上传者本人可从公开展厅撤回该场景。",
                    http_status=403,
                )
            repo.unpublish_scene(scene)
            db.commit()
            return {"scene_id": scene.scene_id, "visibility": scene.visibility}
