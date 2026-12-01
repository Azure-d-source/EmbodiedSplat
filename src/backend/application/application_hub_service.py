"""Application service for the Embodied Application Hub (scenarios, papers, ROI, plans)."""

from __future__ import annotations

from typing import Literal, cast

from sqlalchemy.orm import Session, sessionmaker

from ..core.errors import DomainError, ErrorCode
from ..domain.application_catalog import (
    ALLOWED_PLAN_TRANSITIONS,
    APPLICATION_SCENARIOS,
    DOMAIN_CATALOG,
    PAPER_CATEGORIES,
    compute_deployment_estimate,
    get_application_roadmap,
    get_scenario_by_id,
    list_papers_filtered,
    list_scenarios_filtered,
)
from ..infrastructure.db.models import ApplicationPlanModel
from ..infrastructure.db.repositories.application_repo import ApplicationPlanRepository
from ..schemas.applications import (
    AcademicPaperListData,
    ApplicationPlanCreateRequest,
    ApplicationPlanData,
    ApplicationPlanListData,
    ApplicationPlanUpdateStatusRequest,
    ApplicationRoadmapData,
    ApplicationScenarioData,
    ApplicationScenarioListData,
    CarrierMode,
    ComputeMode,
    DeploymentEstimateData,
    DeploymentEstimateRequest,
    HardwareTier,
    LaunchPlanSceneResponseData,
    PlanStatus,
)
from ..schemas.auth import AuthUserData


def _to_plan_data(model: ApplicationPlanModel) -> ApplicationPlanData:
    scenario = get_scenario_by_id(model.scenario_id)
    scenario_title = scenario.title if scenario is not None else model.scenario_id
    return ApplicationPlanData(
        plan_id=model.plan_id,
        team_id=model.team_id,
        creator_id=model.creator_id,
        scenario_id=model.scenario_id,
        scenario_title=scenario_title,
        title=model.title,
        carrier_mode=cast(CarrierMode, model.carrier_mode),
        hardware_tier=cast(HardwareTier, model.hardware_tier),
        compute_mode=cast(ComputeMode, model.compute_mode),
        area_sqm=model.area_sqm,
        target_views=model.target_views,
        has_panoramic_camera=model.has_panoramic_camera,
        status=cast(PlanStatus, model.status),
        notes=model.notes,
        estimate=dict(model.estimate_snapshot_json or {}),
        launched_scene_id=model.launched_scene_id,
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


class ApplicationHubService:
    """Orchestrates application blueprints, literature search, ROI estimation, and team plans."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def list_scenarios(
        self,
        *,
        carrier_mode: str | None = None,
        domain: str | None = None,
    ) -> ApplicationScenarioListData:
        items = list_scenarios_filtered(carrier_mode=carrier_mode, domain=domain)
        total_physical = sum(1 for item in APPLICATION_SCENARIOS if item.physical_ready)
        total_virtual = sum(1 for item in APPLICATION_SCENARIOS if not item.physical_ready)
        return ApplicationScenarioListData(
            items=items,
            domains=list(DOMAIN_CATALOG),
            total_physical_ready=total_physical,
            total_virtual_sim=total_virtual,
        )

    def get_scenario(self, scenario_id: str) -> ApplicationScenarioData:
        scenario = get_scenario_by_id(scenario_id)
        if scenario is None:
            raise DomainError(
                ErrorCode.APPLICATION_SCENARIO_NOT_FOUND,
                f"未找到指定的应用场景模板：{scenario_id}",
                http_status=404,
            )
        return scenario

    def list_papers(
        self,
        *,
        category: str | None = None,
        carrier_tag: str | None = None,
        domain: str | None = None,
        keyword: str | None = None,
    ) -> AcademicPaperListData:
        items = list_papers_filtered(
            category=category,
            carrier_tag=carrier_tag,
            domain=domain,
            keyword=keyword,
        )
        return AcademicPaperListData(
            items=items,
            total=len(items),
            categories=list(PAPER_CATEGORIES),
        )

    def get_roadmap(self) -> ApplicationRoadmapData:
        return get_application_roadmap()

    def estimate_deployment(
        self,
        payload: DeploymentEstimateRequest,
    ) -> DeploymentEstimateData:
        if get_scenario_by_id(payload.scenario_id) is None:
            raise DomainError(
                ErrorCode.APPLICATION_SCENARIO_NOT_FOUND,
                f"无法估算未知的应用场景：{payload.scenario_id}",
                http_status=404,
            )
        return compute_deployment_estimate(payload)

    def list_plans(
        self,
        actor: AuthUserData,
        *,
        status: str | None = None,
        scenario_id: str | None = None,
    ) -> ApplicationPlanListData:
        with self._session_factory() as db:
            repo = ApplicationPlanRepository(db)
            rows = repo.list_for_team(
                actor.team_id,
                status=status,
                scenario_id=scenario_id,
            )
            return ApplicationPlanListData(items=[_to_plan_data(row) for row in rows])

    def create_plan(
        self,
        actor: AuthUserData,
        payload: ApplicationPlanCreateRequest,
    ) -> ApplicationPlanData:
        scenario = get_scenario_by_id(payload.scenario_id)
        if scenario is None:
            raise DomainError(
                ErrorCode.APPLICATION_SCENARIO_NOT_FOUND,
                f"未找到应用场景模板：{payload.scenario_id}",
                http_status=404,
            )
        estimate = compute_deployment_estimate(
            DeploymentEstimateRequest(
                scenario_id=payload.scenario_id,
                carrier_mode=payload.carrier_mode,
                hardware_tier=payload.hardware_tier,
                compute_mode=payload.compute_mode,
                area_sqm=payload.area_sqm,
                target_views=payload.target_views,
                has_panoramic_camera=payload.has_panoramic_camera,
            )
        )
        with self._session_factory() as db:
            repo = ApplicationPlanRepository(db)
            plan = repo.create(
                team_id=actor.team_id,
                creator_id=actor.user_id,
                scenario_id=scenario.scenario_id,
                title=payload.title.strip(),
                carrier_mode=payload.carrier_mode,
                hardware_tier=payload.hardware_tier,
                compute_mode=payload.compute_mode,
                area_sqm=payload.area_sqm,
                target_views=payload.target_views,
                has_panoramic_camera=payload.has_panoramic_camera,
                notes=payload.notes.strip(),
                estimate_snapshot=estimate.model_dump(mode="json"),
            )
            db.commit()
            return _to_plan_data(plan)

    def update_plan_status(
        self,
        actor: AuthUserData,
        plan_id: str,
        payload: ApplicationPlanUpdateStatusRequest,
    ) -> ApplicationPlanData:
        with self._session_factory() as db:
            repo = ApplicationPlanRepository(db)
            plan = repo.get_for_team(plan_id, actor.team_id)
            if plan is None:
                raise DomainError(
                    ErrorCode.APPLICATION_PLAN_NOT_FOUND,
                    "未找到该落地部署计划或无访问权限。",
                    http_status=404,
                )
            current = cast(PlanStatus, plan.status)
            if payload.status != current:
                allowed = ALLOWED_PLAN_TRANSITIONS.get(current, set())
                if payload.status not in allowed:
                    raise DomainError(
                        ErrorCode.APPLICATION_PLAN_INVALID_STATUS,
                        f"不允许将计划状态从 {current} 变更为 {payload.status}。",
                        http_status=409,
                        details={
                            "current_status": current,
                            "requested_status": payload.status,
                            "allowed_statuses": sorted(allowed),
                        },
                    )
            updated = repo.update_status(
                plan,
                status=payload.status,
                notes=payload.notes.strip() if payload.notes is not None else None,
            )
            db.commit()
            return _to_plan_data(updated)

    def delete_plan(self, actor: AuthUserData, plan_id: str) -> dict[str, bool]:
        with self._session_factory() as db:
            repo = ApplicationPlanRepository(db)
            plan = repo.get_for_team(plan_id, actor.team_id)
            if plan is None:
                raise DomainError(
                    ErrorCode.APPLICATION_PLAN_NOT_FOUND,
                    "未找到该落地部署计划或无访问权限。",
                    http_status=404,
                )
            repo.delete(plan)
            db.commit()
            return {"deleted": True}

    def launch_scene_from_plan(
        self,
        actor: AuthUserData,
        plan_id: str,
    ) -> LaunchPlanSceneResponseData:
        """Create a real Studio SceneModel pre-populated from this deployment plan."""
        with self._session_factory() as db:
            repo = ApplicationPlanRepository(db)
            plan = repo.get_for_team(plan_id, actor.team_id)
            if plan is None:
                raise DomainError(
                    ErrorCode.APPLICATION_PLAN_NOT_FOUND,
                    "未找到该落地部署计划或无访问权限。",
                    http_status=404,
                )
            scenario = get_scenario_by_id(plan.scenario_id)
            scenario_label = scenario.title if scenario else plan.scenario_id
            recommended_carrier: Literal["rover", "arm"] = (
                "arm" if plan.carrier_mode == "arm_virtual" else "rover"
            )
            source_kind = (
                "sim_arm"
                if plan.carrier_mode == "arm_virtual"
                else "sim_rover"
                if plan.carrier_mode == "rover_physical"
                else "multi_source"
            )
            description = (
                f"[行业应用联动 · {scenario_label}] "
                f"载体模式：{plan.carrier_mode} · 面积 {plan.area_sqm:.0f} m² · "
                f"目标视角 {plan.target_views} 帧 · 算力档位 {plan.compute_mode}。"
                + (f" 备注：{plan.notes}" if plan.notes else "")
            )
            scene = repo.create_scene_for_plan(
                plan=plan,
                creator_id=actor.user_id,
                title=f"[应用] {plan.title}"[:160],
                description=description,
                source_kind=source_kind,
            )
            db.commit()
            return LaunchPlanSceneResponseData(
                plan=_to_plan_data(plan),
                scene_id=scene.scene_id,
                scene_title=scene.title,
                recommended_carrier=recommended_carrier,
                studio_url=f"/studio?scene={scene.scene_id}&carrier={recommended_carrier}",
            )
