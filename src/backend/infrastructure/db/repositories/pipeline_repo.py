"""Repository for recipes, worker nodes, job runs, artifacts, and evaluation reports."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..base import utc_now
from ..models import (
    ArtifactModel,
    EvaluationReportModel,
    JobRunModel,
    MediaAssetModel,
    ModelRecipeModel,
    RevisionAssetModel,
    RevisionModel,
    SceneModel,
    WorkerNodeModel,
)


class PipelineRepository:
    """Data-access operations for M3 pipeline scheduling, artifacts, and eval reports."""

    def __init__(self, session: Session) -> None:
        self._db = session

    def upsert_seed_recipe(
        self,
        *,
        recipe_id: str,
        job_kind: str,
        name: str,
        version: str,
        engine_key: str,
        min_vram_gb: int,
        default_params: dict[str, Any],
        description: str = "",
        is_active: bool = True,
    ) -> ModelRecipeModel:
        existing = self._db.get(ModelRecipeModel, recipe_id)
        if existing is None:
            existing = ModelRecipeModel(
                recipe_id=recipe_id,
                job_kind=job_kind,
                name=name,
                version=version,
                engine_key=engine_key,
                min_vram_gb=min_vram_gb,
                default_params_json=default_params,
                description=description,
                is_active=is_active,
            )
            self._db.add(existing)
            self._db.flush()
        elif description and not existing.description:
            existing.description = description
            self._db.flush()
        return existing

    def create_recipe(
        self,
        *,
        recipe_id: str,
        job_kind: str,
        name: str,
        version: str,
        engine_key: str,
        min_vram_gb: int,
        default_params: dict[str, Any],
        description: str,
    ) -> ModelRecipeModel:
        recipe = ModelRecipeModel(
            recipe_id=recipe_id,
            job_kind=job_kind,
            name=name,
            version=version,
            engine_key=engine_key,
            min_vram_gb=min_vram_gb,
            default_params_json=default_params,
            description=description,
            is_active=True,
        )
        self._db.add(recipe)
        self._db.flush()
        return recipe

    def get_recipe(self, recipe_id: str) -> ModelRecipeModel | None:
        return self._db.get(ModelRecipeModel, recipe_id)

    def list_recipes(
        self,
        *,
        job_kind: str | None = None,
        active_only: bool = True,
    ) -> list[ModelRecipeModel]:
        stmt = select(ModelRecipeModel)
        if active_only:
            stmt = stmt.where(ModelRecipeModel.is_active.is_(True))
        if job_kind:
            stmt = stmt.where(ModelRecipeModel.job_kind == job_kind)
        stmt = stmt.order_by(ModelRecipeModel.job_kind.asc(), ModelRecipeModel.min_vram_gb.asc())
        return list(self._db.scalars(stmt).all())

    def upsert_worker(
        self,
        *,
        name: str,
        hardware_profile: str,
        vram_gb: int,
        has_gpu: bool,
        is_mock: bool,
        supported_engines: list[str],
    ) -> WorkerNodeModel:
        worker = self._db.scalar(select(WorkerNodeModel).where(WorkerNodeModel.name == name))
        now = utc_now()
        if worker is None:
            worker = WorkerNodeModel(
                name=name,
                hardware_profile=hardware_profile,
                vram_gb=vram_gb,
                has_gpu=has_gpu,
                is_mock=is_mock,
                supported_engines_json=supported_engines,
                status="online",
                last_heartbeat_at=now,
            )
            self._db.add(worker)
        else:
            worker.hardware_profile = hardware_profile
            worker.vram_gb = vram_gb
            worker.has_gpu = has_gpu
            worker.is_mock = is_mock
            worker.supported_engines_json = supported_engines
            worker.status = "online"
            worker.last_heartbeat_at = now
        self._db.flush()
        return worker

    def get_worker(self, worker_id: str) -> WorkerNodeModel | None:
        return self._db.get(WorkerNodeModel, worker_id)

    def list_workers(self) -> list[WorkerNodeModel]:
        return list(
            self._db.scalars(
                select(WorkerNodeModel).order_by(WorkerNodeModel.last_heartbeat_at.desc())
            ).all()
        )

    def get_scene_for_team(self, scene_id: str, team_id: str) -> SceneModel | None:
        return self._db.scalar(
            select(SceneModel).where(
                SceneModel.scene_id == scene_id,
                SceneModel.team_id == team_id,
            )
        )

    def get_revision_in_scene(self, scene_id: str, revision_id: str) -> RevisionModel | None:
        return self._db.scalar(
            select(RevisionModel).where(
                RevisionModel.revision_id == revision_id,
                RevisionModel.scene_id == scene_id,
            )
        )

    def count_revision_assets(self, revision_id: str) -> int:
        return int(
            self._db.scalar(
                select(func.count(RevisionAssetModel.asset_id)).where(
                    RevisionAssetModel.revision_id == revision_id
                )
            )
            or 0
        )

    def list_revision_assets(self, revision_id: str) -> list[MediaAssetModel]:
        stmt = (
            select(MediaAssetModel)
            .join(RevisionAssetModel, RevisionAssetModel.asset_id == MediaAssetModel.asset_id)
            .where(RevisionAssetModel.revision_id == revision_id)
            .order_by(RevisionAssetModel.order_index.asc())
        )
        return list(self._db.scalars(stmt).all())

    def find_existing_job_for_revision(
        self,
        *,
        revision_id: str,
        job_kind: str,
        recipe_id: str,
    ) -> JobRunModel | None:
        return self._db.scalar(
            select(JobRunModel)
            .where(
                JobRunModel.revision_id == revision_id,
                JobRunModel.job_kind == job_kind,
                JobRunModel.recipe_id == recipe_id,
                JobRunModel.status != "cancelled",
            )
            .order_by(JobRunModel.run_number.asc())
            .limit(1)
        )

    def find_job_by_idempotency_key(
        self,
        *,
        scene_id: str,
        idempotency_key: str,
    ) -> JobRunModel | None:
        return self._db.scalar(
            select(JobRunModel).where(
                JobRunModel.scene_id == scene_id,
                JobRunModel.idempotency_key == idempotency_key,
            )
        )

    def next_run_number(
        self,
        *,
        revision_id: str | None,
        scene_id: str,
        job_kind: str,
    ) -> int:
        filters = [JobRunModel.scene_id == scene_id, JobRunModel.job_kind == job_kind]
        if revision_id is not None:
            filters.append(JobRunModel.revision_id == revision_id)
        current = self._db.scalar(select(func.max(JobRunModel.run_number)).where(*filters))
        return int(current or 0) + 1

    def create_job(
        self,
        *,
        scene_id: str,
        revision_id: str | None,
        recipe_id: str,
        submitter_id: str,
        job_kind: str,
        run_number: int,
        params_snapshot: dict[str, Any],
        idempotency_key: str | None = None,
        status: str = "queued",
        progress_pct: int = 0,
        progress_stage: str = "queued",
        metrics: dict[str, Any] | None = None,
        started_at: datetime | None = None,
        finished_at: datetime | None = None,
    ) -> JobRunModel:
        job = JobRunModel(
            scene_id=scene_id,
            revision_id=revision_id,
            recipe_id=recipe_id,
            submitter_id=submitter_id,
            job_kind=job_kind,
            run_number=run_number,
            status=status,
            idempotency_key=idempotency_key,
            params_snapshot_json=params_snapshot,
            progress_pct=progress_pct,
            progress_stage=progress_stage,
            metrics_json=metrics or {},
            started_at=started_at,
            finished_at=finished_at,
        )
        self._db.add(job)
        self._db.flush()
        return job

    def get_job(self, job_id: str) -> JobRunModel | None:
        return self._db.get(JobRunModel, job_id)

    def get_job_with_scene(self, job_id: str) -> tuple[JobRunModel, SceneModel] | None:
        stmt = (
            select(JobRunModel, SceneModel)
            .join(SceneModel, JobRunModel.scene_id == SceneModel.scene_id)
            .where(JobRunModel.job_id == job_id)
        )
        row = self._db.execute(stmt).first()
        return (row[0], row[1]) if row is not None else None

    def list_jobs_for_scene(self, scene_id: str) -> list[JobRunModel]:
        stmt = (
            select(JobRunModel)
            .where(JobRunModel.scene_id == scene_id)
            .order_by(JobRunModel.created_at.desc(), JobRunModel.run_number.desc())
        )
        return list(self._db.scalars(stmt).all())

    def list_succeeded_jobs_for_revision(self, revision_id: str) -> list[JobRunModel]:
        stmt = (
            select(JobRunModel)
            .where(
                JobRunModel.revision_id == revision_id,
                JobRunModel.status == "succeeded",
            )
            .order_by(JobRunModel.run_number.desc(), JobRunModel.created_at.desc())
        )
        return list(self._db.scalars(stmt).all())

    def reclaim_expired_leases(self, *, now: datetime, max_retries: int = 2) -> int:
        expired = list(
            self._db.scalars(
                select(JobRunModel).where(
                    JobRunModel.status == "running",
                    JobRunModel.lease_expires_at.is_not(None),
                    JobRunModel.lease_expires_at < now,
                )
            ).all()
        )
        count = 0
        for job in expired:
            count += 1
            if job.retry_count < max_retries:
                job.retry_count += 1
                job.status = "queued"
                job.worker_id = None
                job.lease_expires_at = None
                job.progress_stage = "requeued_after_lease_expiry"
            else:
                job.status = "failed"
                job.error_code = "WORKER_LEASE_EXPIRED"
                job.error_message = "Worker 租约超时未续租，重试次数已耗尽。"
                job.finished_at = now
                job.lease_expires_at = None
        if count:
            self._db.flush()
        return count

    def list_queued_jobs_fifo(self) -> list[tuple[JobRunModel, ModelRecipeModel]]:
        stmt = (
            select(JobRunModel, ModelRecipeModel)
            .join(ModelRecipeModel, JobRunModel.recipe_id == ModelRecipeModel.recipe_id)
            .where(JobRunModel.status == "queued")
            .order_by(JobRunModel.created_at.asc(), JobRunModel.job_id.asc())
        )
        return [(row[0], row[1]) for row in self._db.execute(stmt).all()]

    def add_artifact(
        self,
        *,
        job_id: str,
        scene_id: str,
        kind: str,
        filename: str,
        storage_key: str,
        media_type: str,
        sha256: str,
        size_bytes: int,
        metadata: dict[str, Any] | None = None,
    ) -> ArtifactModel:
        artifact = ArtifactModel(
            job_id=job_id,
            scene_id=scene_id,
            kind=kind,
            filename=filename,
            storage_key=storage_key,
            media_type=media_type,
            sha256=sha256,
            size_bytes=size_bytes,
            metadata_json=metadata or {},
        )
        self._db.add(artifact)
        self._db.flush()
        return artifact

    def list_artifacts_for_job(self, job_id: str) -> list[ArtifactModel]:
        stmt = (
            select(ArtifactModel)
            .where(ArtifactModel.job_id == job_id)
            .order_by(ArtifactModel.created_at.asc(), ArtifactModel.filename.asc())
        )
        return list(self._db.scalars(stmt).all())

    def get_artifact_with_scene(self, artifact_id: str) -> tuple[ArtifactModel, SceneModel] | None:
        stmt = (
            select(ArtifactModel, SceneModel)
            .join(SceneModel, ArtifactModel.scene_id == SceneModel.scene_id)
            .where(ArtifactModel.artifact_id == artifact_id)
        )
        row = self._db.execute(stmt).first()
        return (row[0], row[1]) if row is not None else None

    def upsert_evaluation_report(
        self,
        *,
        job_id: str,
        scene_id: str,
        baseline_job_id: str | None,
        method_name: str,
        recipe_version: str,
        carrier_type: str,
        psnr_mean: float,
        ssim_mean: float,
        edge_mae_mean: float,
        holdout_count: int,
        per_view_metrics: list[dict[str, Any]],
        is_public: bool = False,
    ) -> EvaluationReportModel:
        existing = self._db.scalar(
            select(EvaluationReportModel).where(EvaluationReportModel.job_id == job_id)
        )
        if existing is None:
            existing = EvaluationReportModel(
                job_id=job_id,
                scene_id=scene_id,
                baseline_job_id=baseline_job_id,
                method_name=method_name,
                recipe_version=recipe_version,
                carrier_type=carrier_type,
                psnr_mean=psnr_mean,
                ssim_mean=ssim_mean,
                edge_mae_mean=edge_mae_mean,
                holdout_count=holdout_count,
                per_view_metrics_json=per_view_metrics,
                is_public=is_public,
            )
            self._db.add(existing)
        else:
            existing.baseline_job_id = baseline_job_id
            existing.method_name = method_name
            existing.recipe_version = recipe_version
            existing.carrier_type = carrier_type
            existing.psnr_mean = psnr_mean
            existing.ssim_mean = ssim_mean
            existing.edge_mae_mean = edge_mae_mean
            existing.holdout_count = holdout_count
            existing.per_view_metrics_json = per_view_metrics
            existing.is_public = is_public
        self._db.flush()
        return existing

    def list_evaluation_reports_for_team(
        self,
        *,
        team_id: str,
        scene_id: str | None = None,
    ) -> list[EvaluationReportModel]:
        stmt = (
            select(EvaluationReportModel)
            .join(SceneModel, EvaluationReportModel.scene_id == SceneModel.scene_id)
            .where(
                or_(
                    SceneModel.team_id == team_id,
                    EvaluationReportModel.is_public.is_(True),
                    SceneModel.visibility == "public",
                )
            )
        )
        if scene_id:
            stmt = stmt.where(EvaluationReportModel.scene_id == scene_id)
        stmt = stmt.order_by(EvaluationReportModel.created_at.desc())
        return list(self._db.scalars(stmt).all())

    def delete_job(self, job: JobRunModel) -> list[str]:
        """Delete a job run along with its child artifacts and evaluation report."""
        artifacts = self.list_artifacts_for_job(job.job_id)
        storage_keys = [art.storage_key for art in artifacts]
        for art in artifacts:
            self._db.delete(art)
        eval_row = self._db.scalar(
            select(EvaluationReportModel).where(EvaluationReportModel.job_id == job.job_id)
        )
        if eval_row is not None:
            self._db.delete(eval_row)
        self._db.delete(job)
        self._db.flush()
        return storage_keys
