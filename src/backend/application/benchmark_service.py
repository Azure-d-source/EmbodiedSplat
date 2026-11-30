"""Application service for Academic Benchmark Lab reports, delta comparisons, and exports."""

from __future__ import annotations

import csv
import io
import json
from typing import Any, Literal

from sqlalchemy.orm import Session, sessionmaker

from ..core.errors import DomainError, ErrorCode
from ..infrastructure.db.models import EvaluationReportModel
from ..infrastructure.db.repositories.pipeline_repo import PipelineRepository
from ..schemas.auth import AuthUserData
from ..schemas.benchmarks import (
    BenchmarkCompareRequest,
    BenchmarkComparisonData,
    BenchmarkComparisonRow,
    EvaluationReportData,
    EvaluationReportListData,
)


def _to_report_data(row: EvaluationReportModel) -> EvaluationReportData:
    return EvaluationReportData(
        eval_id=row.eval_id,
        job_id=row.job_id,
        scene_id=row.scene_id,
        baseline_job_id=row.baseline_job_id,
        method_name=row.method_name,
        recipe_version=row.recipe_version,
        carrier_type=row.carrier_type,
        psnr_mean=row.psnr_mean,
        ssim_mean=row.ssim_mean,
        edge_mae_mean=row.edge_mae_mean,
        holdout_count=row.holdout_count,
        per_view_metrics=list(row.per_view_metrics_json or []),
        is_public=row.is_public,
        created_at=row.created_at,
    )


class BenchmarkService:
    """Provides multi-run/multi-recipe ablation comparison and academic exports."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def list_reports(
        self,
        actor: AuthUserData,
        *,
        scene_id: str | None = None,
    ) -> EvaluationReportListData:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            rows = repo.list_evaluation_reports_for_team(
                team_id=actor.team_id,
                scene_id=scene_id,
            )
            return EvaluationReportListData(items=[_to_report_data(r) for r in rows])

    def compare_reports(
        self,
        actor: AuthUserData,
        payload: BenchmarkCompareRequest,
    ) -> BenchmarkComparisonData:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            accessible = {
                r.job_id: r
                for r in repo.list_evaluation_reports_for_team(team_id=actor.team_id)
            }
            selected: list[EvaluationReportModel] = []
            for jid in payload.job_ids:
                report = accessible.get(jid)
                if report is None:
                    raise DomainError(
                        ErrorCode.JOB_NOT_FOUND,
                        f"未找到作业 '{jid}' 对应的评测报告或无访问权限。",
                        http_status=404,
                    )
                selected.append(report)

            baseline_id = payload.baseline_job_id or selected[0].job_id
            baseline = next((r for r in selected if r.job_id == baseline_id), None)
            if baseline is None:
                raise DomainError(
                    ErrorCode.INVALID_REQUEST,
                    "baseline_job_id 必须包含在对比作业列表 job_ids 中。",
                    http_status=422,
                )

            rows: list[BenchmarkComparisonRow] = []
            per_view_map: dict[str, dict[str, Any]] = {}
            for r in selected:
                rows.append(
                    BenchmarkComparisonRow(
                        job_id=r.job_id,
                        scene_id=r.scene_id,
                        method_name=r.method_name,
                        recipe_version=r.recipe_version,
                        carrier_type=r.carrier_type,
                        psnr_mean=round(r.psnr_mean, 4),
                        ssim_mean=round(r.ssim_mean, 4),
                        edge_mae_mean=round(r.edge_mae_mean, 4),
                        delta_psnr=round(r.psnr_mean - baseline.psnr_mean, 4),
                        delta_ssim=round(r.ssim_mean - baseline.ssim_mean, 4),
                        delta_edge_mae=round(r.edge_mae_mean - baseline.edge_mae_mean, 4),
                        is_baseline=(r.job_id == baseline.job_id),
                        holdout_count=r.holdout_count,
                    )
                )
                for view_item in list(r.per_view_metrics_json or []):
                    view_name = str(view_item.get("view") or view_item.get("filename") or "view")
                    bucket = per_view_map.setdefault(view_name, {"view": view_name, "runs": {}})
                    bucket["runs"][r.job_id] = view_item

            return BenchmarkComparisonData(
                baseline_job_id=baseline.job_id,
                rows=rows,
                per_view_comparison=list(per_view_map.values()),
            )

    def export_comparison(
        self,
        actor: AuthUserData,
        payload: BenchmarkCompareRequest,
        *,
        fmt: Literal["json", "csv", "markdown"] = "markdown",
    ) -> tuple[str, str]:
        comparison = self.compare_reports(actor, payload)
        if fmt == "json":
            return comparison.model_dump_json(indent=2), "application/json"

        if fmt == "csv":
            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow(
                [
                    "job_id",
                    "method_name",
                    "recipe_version",
                    "carrier_type",
                    "psnr_mean",
                    "delta_psnr",
                    "ssim_mean",
                    "delta_ssim",
                    "edge_mae_mean",
                    "delta_edge_mae",
                    "is_baseline",
                ]
            )
            for row in comparison.rows:
                writer.writerow(
                    [
                        row.job_id,
                        row.method_name,
                        row.recipe_version,
                        row.carrier_type,
                        row.psnr_mean,
                        row.delta_psnr,
                        row.ssim_mean,
                        row.delta_ssim,
                        row.edge_mae_mean,
                        row.delta_edge_mae,
                        row.is_baseline,
                    ]
                )
            return buf.getvalue(), "text/csv"

        lines = [
            "| Method | Recipe | Carrier | PSNR ↑ | ΔPSNR | SSIM ↑ | ΔSSIM | Edge MAE ↓ | ΔMAE |",
            "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
        ]
        for row in comparison.rows:
            tag = " *(baseline)*" if row.is_baseline else ""
            lines.append(
                f"| {row.method_name}{tag} | {row.recipe_version} | {row.carrier_type} | "
                f"{row.psnr_mean:.2f} | {row.delta_psnr:+.2f} | "
                f"{row.ssim_mean:.3f} | {row.delta_ssim:+.3f} | "
                f"{row.edge_mae_mean:.3f} | {row.delta_edge_mae:+.3f} |"
            )
        return json.dumps({"markdown": "\n".join(lines)}, ensure_ascii=False), "application/json"
