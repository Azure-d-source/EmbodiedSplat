"""Repository for team-scoped Application Hub deployment plans."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..base import utc_now
from ..models import ApplicationPlanModel, SceneModel


class ApplicationPlanRepository:
    """Data-access layer for persisted application deployment & simulation plans."""

    def __init__(self, session: Session) -> None:
        self._db = session

    def list_for_team(
        self,
        team_id: str,
        *,
        status: str | None = None,
        scenario_id: str | None = None,
    ) -> list[ApplicationPlanModel]:
        filters = [ApplicationPlanModel.team_id == team_id]
        if status and status != "all":
            filters.append(ApplicationPlanModel.status == status)
        if scenario_id:
            filters.append(ApplicationPlanModel.scenario_id == scenario_id)
        stmt = (
            select(ApplicationPlanModel)
            .where(*filters)
            .order_by(
                ApplicationPlanModel.updated_at.desc(),
                ApplicationPlanModel.created_at.desc(),
            )
        )
        return list(self._db.scalars(stmt).all())

    def get_for_team(self, plan_id: str, team_id: str) -> ApplicationPlanModel | None:
        return self._db.scalar(
            select(ApplicationPlanModel).where(
                ApplicationPlanModel.plan_id == plan_id,
                ApplicationPlanModel.team_id == team_id,
            )
        )

    def create(
        self,
        *,
        team_id: str,
        creator_id: str,
        scenario_id: str,
        title: str,
        carrier_mode: str,
        hardware_tier: str,
        compute_mode: str,
        area_sqm: float,
        target_views: int,
        has_panoramic_camera: bool,
        notes: str,
        estimate_snapshot: dict[str, Any],
    ) -> ApplicationPlanModel:
        plan = ApplicationPlanModel(
            team_id=team_id,
            creator_id=creator_id,
            scenario_id=scenario_id,
            title=title,
            carrier_mode=carrier_mode,
            hardware_tier=hardware_tier,
            compute_mode=compute_mode,
            area_sqm=area_sqm,
            target_views=target_views,
            has_panoramic_camera=has_panoramic_camera,
            status="draft",
            notes=notes,
            estimate_snapshot_json=estimate_snapshot,
        )
        self._db.add(plan)
        self._db.flush()
        return plan

    def update_status(
        self,
        plan: ApplicationPlanModel,
        *,
        status: str,
        notes: str | None = None,
    ) -> ApplicationPlanModel:
        plan.status = status
        if notes is not None:
            plan.notes = notes
        plan.updated_at = utc_now()
        self._db.flush()
        return plan

    def delete(self, plan: ApplicationPlanModel) -> None:
        self._db.delete(plan)
        self._db.flush()

    def create_scene_for_plan(
        self,
        *,
        plan: ApplicationPlanModel,
        creator_id: str,
        title: str,
        description: str,
        source_kind: str,
    ) -> SceneModel:
        scene = SceneModel(
            team_id=plan.team_id,
            creator_id=creator_id,
            title=title,
            description=description,
            source_kind=source_kind,
            visibility="private",
            status="active",
        )
        self._db.add(scene)
        self._db.flush()
        plan.launched_scene_id = scene.scene_id
        if plan.status == "draft":
            plan.status = "validated"
        plan.updated_at = utc_now()
        self._db.flush()
        return scene
