"""Dual-Carrier Embodied Simulation & NBV planning endpoints under /api/v1/sim."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from ....application.sim_nbv_service import SimNBVService
from ....schemas.auth import AuthUserData
from ....schemas.envelope import ApiResponse, build_success_response
from ....schemas.sim import CarrierListData, NBVPlanData, NBVPlanRequest
from ..dependencies import get_current_user, get_sim_nbv_service

router = APIRouter(prefix="/sim", tags=["双载体具身仿真与 NBV"])


@router.get("/carriers", response_model=ApiResponse[CarrierListData])
def list_carriers(
    _actor: AuthUserData = Depends(get_current_user),
    service: SimNBVService = Depends(get_sim_nbv_service),
) -> ApiResponse[CarrierListData]:
    return build_success_response(service.list_carriers())


@router.post("/nbv/plan", response_model=ApiResponse[NBVPlanData])
def plan_nbv(
    payload: NBVPlanRequest,
    _actor: AuthUserData = Depends(get_current_user),
    service: SimNBVService = Depends(get_sim_nbv_service),
) -> ApiResponse[NBVPlanData]:
    return build_success_response(service.plan_nbv(payload))
