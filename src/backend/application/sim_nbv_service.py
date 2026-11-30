"""Application service exposing Dual-Carrier Simulation metadata and Embodied-NBV planning."""

from __future__ import annotations

from src.engines import EngineValidationError, ModelRegistry
from src.engines.adapters.embodied_nbv import EmbodiedNBVAdapter

from ..core.errors import DomainError, ErrorCode
from ..schemas.sim import CarrierInfoData, CarrierListData, NBVPlanData, NBVPlanRequest


class SimNBVService:
    """Orchestrates carrier catalog inspection and real-time Embodied-NBV planning."""

    def __init__(self, registry: ModelRegistry) -> None:
        self._registry = registry

    def _adapter(self) -> EmbodiedNBVAdapter:
        adapter = self._registry.get_adapter("embodied_nbv")
        if not isinstance(adapter, EmbodiedNBVAdapter):
            raise DomainError(
                ErrorCode.SYS_INTERNAL_ERROR,
                "EmbodiedNBVAdapter 未正确注册。",
                http_status=500,
            )
        return adapter

    def list_carriers(self) -> CarrierListData:
        raw_items = self._adapter().list_carriers()
        return CarrierListData(items=[CarrierInfoData(**item) for item in raw_items])

    def plan_nbv(self, payload: NBVPlanRequest) -> NBVPlanData:
        try:
            result = self._adapter().plan_trajectory(
                carrier=payload.carrier,
                seed_pose_ids=payload.seed_pose_ids,
                total_budget=payload.total_budget,
                voxel_m=payload.voxel_m,
                plan_stride=payload.plan_stride,
            )
        except EngineValidationError as exc:
            raise DomainError(
                ErrorCode.INVALID_REQUEST,
                str(exc),
                http_status=422,
            ) from exc
        return NBVPlanData(**result)
