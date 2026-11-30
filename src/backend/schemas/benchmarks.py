"""Pydantic v2 DTOs for Academic Benchmark Lab evaluation reports and comparisons."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class EvaluationReportData(BaseModel):
    eval_id: str
    job_id: str
    scene_id: str
    baseline_job_id: str | None = None
    method_name: str
    recipe_version: str
    carrier_type: str
    psnr_mean: float
    ssim_mean: float
    edge_mae_mean: float
    holdout_count: int
    per_view_metrics: list[dict[str, Any]] = Field(default_factory=list)
    is_public: bool
    created_at: datetime


class EvaluationReportListData(BaseModel):
    items: list[EvaluationReportData]


class BenchmarkCompareRequest(BaseModel):
    job_ids: list[str] = Field(min_length=1, max_length=20)
    baseline_job_id: str | None = Field(default=None, max_length=64)


class BenchmarkComparisonRow(BaseModel):
    job_id: str
    scene_id: str
    method_name: str
    recipe_version: str
    carrier_type: str
    psnr_mean: float
    ssim_mean: float
    edge_mae_mean: float
    delta_psnr: float
    delta_ssim: float
    delta_edge_mae: float
    is_baseline: bool
    holdout_count: int


class BenchmarkComparisonData(BaseModel):
    baseline_job_id: str
    rows: list[BenchmarkComparisonRow]
    per_view_comparison: list[dict[str, Any]] = Field(default_factory=list)
