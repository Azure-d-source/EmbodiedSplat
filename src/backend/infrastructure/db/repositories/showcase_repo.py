"""Repository for scenes visibility, public showcase entries, and benchmark summaries."""

from __future__ import annotations

from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..base import utc_now
from ..models import BenchmarkSummaryModel, SceneModel, ShowcaseEntryModel, UserModel


class ShowcaseRepository:
    """Data-access operations for public showcase exhibits and benchmark overviews."""

    def __init__(self, session: Session) -> None:
        self._db = session

    def get_scene_for_team(self, scene_id: str, team_id: str) -> SceneModel | None:
        return self._db.scalar(
            select(SceneModel).where(
                SceneModel.scene_id == scene_id,
                SceneModel.team_id == team_id,
            )
        )

    def get_scene_by_id(self, scene_id: str) -> SceneModel | None:
        return self._db.scalar(
            select(SceneModel).where(SceneModel.scene_id == scene_id)
        )

    def get_user_display_names(self, user_ids: set[str]) -> dict[str, str]:
        if not user_ids:
            return {}
        rows = self._db.execute(
            select(UserModel.user_id, UserModel.display_name).where(
                UserModel.user_id.in_(user_ids)
            )
        ).all()
        return {str(uid): str(name) for uid, name in rows}

    def get_entry_with_scene_by_showcase_id(
        self,
        showcase_id: str,
    ) -> tuple[ShowcaseEntryModel, SceneModel] | None:
        stmt = (
            select(ShowcaseEntryModel, SceneModel)
            .join(SceneModel, ShowcaseEntryModel.scene_id == SceneModel.scene_id)
            .where(ShowcaseEntryModel.showcase_id == showcase_id)
        )
        row = self._db.execute(stmt).first()
        if row is None:
            return None
        return row[0], row[1]

    def get_published_entry_by_scene_id(
        self,
        scene_id: str,
    ) -> tuple[ShowcaseEntryModel, SceneModel] | None:
        stmt = (
            select(ShowcaseEntryModel, SceneModel)
            .join(SceneModel, ShowcaseEntryModel.scene_id == SceneModel.scene_id)
            .where(
                ShowcaseEntryModel.scene_id == scene_id,
                ShowcaseEntryModel.is_published.is_(True),
                SceneModel.visibility == "public",
            )
        )
        row = self._db.execute(stmt).first()
        if row is None:
            return None
        return row[0], row[1]

    def list_published_entries(
        self,
        *,
        offset: int,
        limit: int,
        category: str | None = None,
    ) -> tuple[list[tuple[ShowcaseEntryModel, SceneModel]], int]:
        filters = [
            ShowcaseEntryModel.is_published.is_(True),
            SceneModel.visibility == "public",
            SceneModel.status == "active",
        ]
        if category:
            filters.append(ShowcaseEntryModel.category == category)

        count_stmt = (
            select(func.count(ShowcaseEntryModel.showcase_id))
            .join(SceneModel, ShowcaseEntryModel.scene_id == SceneModel.scene_id)
            .where(*filters)
        )
        total = int(self._db.scalar(count_stmt) or 0)

        rows_stmt = (
            select(ShowcaseEntryModel, SceneModel)
            .join(SceneModel, ShowcaseEntryModel.scene_id == SceneModel.scene_id)
            .where(*filters)
            .order_by(ShowcaseEntryModel.sort_order.asc(), ShowcaseEntryModel.created_at.desc())
            .offset(offset)
            .limit(limit)
        )
        rows = [(row[0], row[1]) for row in self._db.execute(rows_stmt).all()]
        return rows, total

    def get_published_entry(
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
        if row is None:
            return None
        return row[0], row[1]

    def upsert_showcase_entry(
        self,
        *,
        scene: SceneModel,
        category: str,
        summary: str,
        preview_glb_url: str | None,
        preview_sog_url: str | None,
        metrics_summary: dict[str, Any],
        sort_order: int,
    ) -> ShowcaseEntryModel:
        scene.visibility = "public"
        entry = self._db.scalar(
            select(ShowcaseEntryModel).where(ShowcaseEntryModel.scene_id == scene.scene_id)
        )
        if entry is None:
            entry = ShowcaseEntryModel(
                scene_id=scene.scene_id,
                category=category,
                summary=summary,
                preview_glb_url=preview_glb_url,
                preview_sog_url=preview_sog_url,
                metrics_summary_json=metrics_summary,
                sort_order=sort_order,
                is_published=True,
            )
            self._db.add(entry)
        else:
            entry.category = category
            entry.summary = summary
            entry.preview_glb_url = preview_glb_url
            entry.preview_sog_url = preview_sog_url
            entry.metrics_summary_json = metrics_summary
            entry.sort_order = sort_order
            entry.is_published = True
            entry.updated_at = utc_now()
        self._db.flush()
        return entry

    def unpublish_scene(self, scene: SceneModel) -> ShowcaseEntryModel | None:
        scene.visibility = "private"
        entry = self._db.scalar(
            select(ShowcaseEntryModel).where(ShowcaseEntryModel.scene_id == scene.scene_id)
        )
        if entry is not None:
            entry.is_published = False
            entry.updated_at = utc_now()
        self._db.flush()
        return entry

    def list_public_benchmarks(self) -> list[BenchmarkSummaryModel]:
        stmt = (
            select(BenchmarkSummaryModel)
            .where(BenchmarkSummaryModel.is_public.is_(True))
            .order_by(
                BenchmarkSummaryModel.scene_name.asc(),
                BenchmarkSummaryModel.psnr_mean.desc(),
            )
        )
        return list(self._db.scalars(stmt).all())

    def ensure_seed_benchmarks(self) -> None:
        existing = self._db.scalar(select(func.count(BenchmarkSummaryModel.benchmark_id)))
        if existing and existing > 0:
            return
        seeds = [
            BenchmarkSummaryModel(
                scene_name="sim_corner",
                method_name="DN-Splatter (low16)",
                recipe_version="r1-baseline",
                carrier_type="rover_low_0.18m",
                psnr_mean=23.05,
                ssim_mean=0.818,
                edge_mae_mean=0.294,
                is_public=True,
                notes="全低姿采样（抬头视角受限）",
            ),
            BenchmarkSummaryModel(
                scene_name="sim_corner",
                method_name="DN-Splatter + 双高度交替 (mixed16)",
                recipe_version="r1-embodied-mixed",
                carrier_type="rover_dual_height",
                psnr_mean=29.34,
                ssim_mean=0.921,
                edge_mae_mean=0.062,
                is_public=True,
                notes="0.18m 低姿与 0.36m 抬头双高度协同，PSNR +6.29 dB，几何误差降低 79%",
            ),
            BenchmarkSummaryModel(
                scene_name="MuSHRoom-10-Rooms (spread16)",
                method_name="3DGS Baseline",
                recipe_version="r1-3dgs",
                carrier_type="spread16",
                psnr_mean=24.12,
                ssim_mean=0.816,
                edge_mae_mean=0.491,
                is_public=True,
                notes="10 个真实室内场景均值基线",
            ),
            BenchmarkSummaryModel(
                scene_name="MuSHRoom-10-Rooms (spread16)",
                method_name="DN-Splatter + 几何监督",
                recipe_version="r1-dn",
                carrier_type="spread16",
                psnr_mean=25.06,
                ssim_mean=0.875,
                edge_mae_mean=0.158,
                is_public=True,
                notes="9/10 房 PSNR 胜出 (+0.94 dB)，10/10 房 SSIM 与几何 MAE 全面提升",
            ),
        ]
        self._db.add_all(seeds)
        self._db.flush()
