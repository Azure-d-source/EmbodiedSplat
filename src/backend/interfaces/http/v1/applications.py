"""HTTP endpoints for the Embodied Application Hub under /api/v1/applications."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from ....application.application_hub_service import ApplicationHubService
from ....schemas.applications import (
    AcademicPaperListData,
    ApplicationPlanCreateRequest,
    ApplicationPlanData,
    ApplicationPlanListData,
    ApplicationPlanUpdateStatusRequest,
    ApplicationRoadmapData,
    ApplicationScenarioData,
    ApplicationScenarioListData,
    DeploymentEstimateData,
    DeploymentEstimateRequest,
    LaunchPlanSceneResponseData,
)
from ....schemas.auth import AuthUserData
from ....schemas.envelope import ApiResponse, build_success_response
from ..dependencies import get_application_hub_service, get_current_user

router = APIRouter(prefix="/applications", tags=["行业应用与落地方案中心"])


@router.get("/scenarios", response_model=ApiResponse[ApplicationScenarioListData])
def list_application_scenarios(
    carrier_mode: str | None = Query(default=None, max_length=32),
    domain: str | None = Query(default=None, max_length=64),
    service: ApplicationHubService = Depends(get_application_hub_service),
) -> ApiResponse[ApplicationScenarioListData]:
    return build_success_response(
        service.list_scenarios(carrier_mode=carrier_mode, domain=domain)
    )


@router.get("/scenarios/{scenario_id}", response_model=ApiResponse[ApplicationScenarioData])
def get_application_scenario(
    scenario_id: str,
    service: ApplicationHubService = Depends(get_application_hub_service),
) -> ApiResponse[ApplicationScenarioData]:
    return build_success_response(service.get_scenario(scenario_id))


@router.get("/papers", response_model=ApiResponse[AcademicPaperListData])
def list_academic_papers(
    category: str | None = Query(default=None, max_length=32),
    carrier_tag: str | None = Query(default=None, max_length=32),
    domain: str | None = Query(default=None, max_length=64),
    keyword: str | None = Query(default=None, max_length=120),
    service: ApplicationHubService = Depends(get_application_hub_service),
) -> ApiResponse[AcademicPaperListData]:
    return build_success_response(
        service.list_papers(
            category=category,
            carrier_tag=carrier_tag,
            domain=domain,
            keyword=keyword,
        )
    )


@router.get("/roadmap", response_model=ApiResponse[ApplicationRoadmapData])
def get_application_roadmap(
    service: ApplicationHubService = Depends(get_application_hub_service),
) -> ApiResponse[ApplicationRoadmapData]:
    return build_success_response(service.get_roadmap())


@router.post("/estimate", response_model=ApiResponse[DeploymentEstimateData])
def estimate_application_deployment(
    payload: DeploymentEstimateRequest,
    service: ApplicationHubService = Depends(get_application_hub_service),
) -> ApiResponse[DeploymentEstimateData]:
    return build_success_response(
        service.estimate_deployment(payload),
        message="已完成小车实装/机械臂仿真方案评估",
    )


@router.get("/plans", response_model=ApiResponse[ApplicationPlanListData])
def list_deployment_plans(
    status: str | None = Query(default=None, max_length=32),
    scenario_id: str | None = Query(default=None, max_length=64),
    current_user: AuthUserData = Depends(get_current_user),
    service: ApplicationHubService = Depends(get_application_hub_service),
) -> ApiResponse[ApplicationPlanListData]:
    return build_success_response(
        service.list_plans(current_user, status=status, scenario_id=scenario_id)
    )


@router.post("/plans", response_model=ApiResponse[ApplicationPlanData])
def create_deployment_plan(
    payload: ApplicationPlanCreateRequest,
    current_user: AuthUserData = Depends(get_current_user),
    service: ApplicationHubService = Depends(get_application_hub_service),
) -> ApiResponse[ApplicationPlanData]:
    return build_success_response(
        service.create_plan(current_user, payload),
        message="已保存团队落地部署计划",
    )


@router.patch("/plans/{plan_id}/status", response_model=ApiResponse[ApplicationPlanData])
def update_deployment_plan_status(
    plan_id: str,
    payload: ApplicationPlanUpdateStatusRequest,
    current_user: AuthUserData = Depends(get_current_user),
    service: ApplicationHubService = Depends(get_application_hub_service),
) -> ApiResponse[ApplicationPlanData]:
    return build_success_response(
        service.update_plan_status(current_user, plan_id, payload),
        message="已更新落地计划状态",
    )


@router.delete("/plans/{plan_id}", response_model=ApiResponse[dict[str, bool]])
def delete_deployment_plan(
    plan_id: str,
    current_user: AuthUserData = Depends(get_current_user),
    service: ApplicationHubService = Depends(get_application_hub_service),
) -> ApiResponse[dict[str, bool]]:
    return build_success_response(
        service.delete_plan(current_user, plan_id),
        message="已删除部署计划",
    )


@router.post(
    "/plans/{plan_id}/launch-scene",
    response_model=ApiResponse[LaunchPlanSceneResponseData],
)
def launch_scene_from_plan(
    plan_id: str,
    current_user: AuthUserData = Depends(get_current_user),
    service: ApplicationHubService = Depends(get_application_hub_service),
) -> ApiResponse[LaunchPlanSceneResponseData]:
    return build_success_response(
        service.launch_scene_from_plan(current_user, plan_id),
        message="已从应用计划一键创建工作台场景",
    )
