"""Academic Benchmark Lab endpoints under /api/v1/benchmarks."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query, Response

from ....application.benchmark_service import BenchmarkService
from ....schemas.auth import AuthUserData
from ....schemas.benchmarks import (
    BenchmarkCompareRequest,
    BenchmarkComparisonData,
    EvaluationReportListData,
)
from ....schemas.envelope import ApiResponse, build_success_response
from ..dependencies import get_benchmark_service, get_current_user

router = APIRouter(prefix="/benchmarks", tags=["学术评测实验台"])


@router.get("/reports", response_model=ApiResponse[EvaluationReportListData])
def list_reports(
    scene_id: str | None = Query(default=None, max_length=64),
    actor: AuthUserData = Depends(get_current_user),
    service: BenchmarkService = Depends(get_benchmark_service),
) -> ApiResponse[EvaluationReportListData]:
    return build_success_response(service.list_reports(actor, scene_id=scene_id))


@router.post("/compare", response_model=ApiResponse[BenchmarkComparisonData])
def compare_reports(
    payload: BenchmarkCompareRequest,
    actor: AuthUserData = Depends(get_current_user),
    service: BenchmarkService = Depends(get_benchmark_service),
) -> ApiResponse[BenchmarkComparisonData]:
    return build_success_response(service.compare_reports(actor, payload))


@router.post("/export")
def export_comparison(
    payload: BenchmarkCompareRequest,
    format: Literal["json", "csv", "markdown"] = Query(default="markdown"),
    actor: AuthUserData = Depends(get_current_user),
    service: BenchmarkService = Depends(get_benchmark_service),
) -> Response:
    content, media_type = service.export_comparison(actor, payload, fmt=format)
    return Response(
        content=content,
        media_type=media_type,
        headers={"X-Content-Type-Options": "nosniff"},
    )
