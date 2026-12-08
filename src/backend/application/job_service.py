"""Application service for recipes, capability-routed jobs, worker pulls, and prebuilt imports."""

from __future__ import annotations

import hashlib
import json
from datetime import timedelta
from pathlib import Path, PureWindowsPath
from typing import Any

from sqlalchemy.orm import Session, sessionmaker

from src.engines import HardwareProfile, JobKind, ModelRegistry, RecipeSpec

from ..core.config import Settings
from ..core.errors import DomainError, ErrorCode
from ..domain.ports import StoragePort
from ..infrastructure.db.base import utc_now
from ..infrastructure.db.models import (
    ArtifactModel,
    JobRunModel,
    ModelRecipeModel,
    WorkerNodeModel,
)
from ..infrastructure.db.repositories.pipeline_repo import PipelineRepository
from ..schemas.auth import AuthUserData
from ..schemas.jobs import (
    ArtifactData,
    JobCompleteRequest,
    JobCreateRequest,
    JobFailRequest,
    JobLeaseRequest,
    JobListData,
    JobRerunRequest,
    JobRunData,
    PrebuiltImportResponseData,
    RecipeCreateRequest,
    RecipeData,
    RecipeListData,
    RevisionKindResult,
    RevisionResultsData,
    WorkerBundleAssetItem,
    WorkerBundleData,
    WorkerClaimData,
    WorkerClaimRequest,
    WorkerHeartbeatRequest,
    WorkerListData,
    WorkerNodeData,
    WorkerRegisterRequest,
)


def _to_recipe_data(model: ModelRecipeModel) -> RecipeData:
    return RecipeData(
        recipe_id=model.recipe_id,
        job_kind=model.job_kind,
        name=model.name,
        version=model.version,
        engine_key=model.engine_key,
        min_vram_gb=model.min_vram_gb,
        default_params=dict(model.default_params_json or {}),
        description=model.description,
        is_active=model.is_active,
        created_at=model.created_at,
    )


def _to_worker_data(model: WorkerNodeModel) -> WorkerNodeData:
    return WorkerNodeData(
        worker_id=model.worker_id,
        name=model.name,
        hardware_profile=model.hardware_profile,
        vram_gb=model.vram_gb,
        has_gpu=model.has_gpu,
        is_mock=model.is_mock,
        supported_engines=list(model.supported_engines_json or []),
        status=model.status,
        last_heartbeat_at=model.last_heartbeat_at,
        created_at=model.created_at,
    )


def _to_artifact_data(model: ArtifactModel) -> ArtifactData:
    return ArtifactData(
        artifact_id=model.artifact_id,
        job_id=model.job_id,
        scene_id=model.scene_id,
        kind=model.kind,
        filename=model.filename,
        media_type=model.media_type,
        sha256=model.sha256,
        size_bytes=model.size_bytes,
        download_url=f"/api/v1/artifacts/{model.artifact_id}/download",
        created_at=model.created_at,
    )


def _to_job_data(model: JobRunModel, artifacts: list[ArtifactModel]) -> JobRunData:
    return JobRunData(
        job_id=model.job_id,
        scene_id=model.scene_id,
        revision_id=model.revision_id,
        recipe_id=model.recipe_id,
        worker_id=model.worker_id,
        submitter_id=model.submitter_id,
        job_kind=model.job_kind,
        run_number=model.run_number,
        status=model.status,
        progress_pct=model.progress_pct,
        progress_stage=model.progress_stage,
        params_snapshot=dict(model.params_snapshot_json or {}),
        metrics=dict(model.metrics_json or {}),
        error_code=model.error_code,
        error_message=model.error_message,
        retry_count=model.retry_count,
        lease_expires_at=model.lease_expires_at,
        started_at=model.started_at,
        finished_at=model.finished_at,
        created_at=model.created_at,
        artifacts=[_to_artifact_data(a) for a in artifacts],
    )


class JobService:
    """Orchestrates recipes, async jobs, capability-routed claims, and cloud imports."""

    def __init__(
        self,
        settings: Settings,
        session_factory: sessionmaker[Session],
        storage: StoragePort,
        registry: ModelRegistry,
    ) -> None:
        self._settings = settings
        self._session_factory = session_factory
        self._storage = storage
        self._registry = registry

    def sync_seed_recipes(self) -> None:
        """Persist default ModelRegistry seed recipes + prebuilt cloud import recipe."""
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            for spec in self._registry.list_recipes(active_only=False):
                repo.upsert_seed_recipe(
                    recipe_id=spec.recipe_id,
                    job_kind=str(spec.job_kind),
                    name=spec.name,
                    version=spec.version,
                    engine_key=spec.engine_key,
                    min_vram_gb=spec.min_vram_gb,
                    default_params=spec.default_params,
                    description=spec.description,
                )
            repo.upsert_seed_recipe(
                recipe_id="prebuilt-cloud-import",
                job_kind="splat",
                name="云端预计算资产直导 (H200 / 外部训练)",
                version="1.0.0",
                engine_key="prebuilt_import",
                min_vram_gb=0,
                default_params={"source": "cloud_h200"},
                description="用于将云端训练完成的 PLY/SOG/GLB 与评测 JSON 直接导入平台浏览与对比",
            )
            db.commit()

    def list_recipes(
        self,
        *,
        job_kind: str | None = None,
        active_only: bool = True,
    ) -> RecipeListData:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            rows = repo.list_recipes(job_kind=job_kind, active_only=active_only)
            return RecipeListData(items=[_to_recipe_data(r) for r in rows])

    def register_recipe(self, actor: AuthUserData, payload: RecipeCreateRequest) -> RecipeData:
        if actor.role != "admin":
            raise DomainError(
                ErrorCode.PERM_FORBIDDEN,
                "仅团队管理员可注册或发布新模型配方。",
                http_status=403,
            )
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            if repo.get_recipe(payload.recipe_id) is not None:
                raise DomainError(
                    ErrorCode.INVALID_REQUEST,
                    f"配方 '{payload.recipe_id}' 已存在。",
                    http_status=409,
                )
            model = repo.create_recipe(
                recipe_id=payload.recipe_id,
                job_kind=payload.job_kind.strip(),
                name=payload.name.strip(),
                version=payload.version.strip(),
                engine_key=payload.engine_key.strip(),
                min_vram_gb=payload.min_vram_gb,
                default_params=payload.default_params,
                description=payload.description.strip(),
            )
            db.commit()
            return _to_recipe_data(model)

    def list_workers(self) -> WorkerListData:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            return WorkerListData(items=[_to_worker_data(w) for w in repo.list_workers()])

    def submit_job(
        self,
        actor: AuthUserData,
        payload: JobCreateRequest,
    ) -> tuple[JobRunData, bool]:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            scene = repo.get_scene_for_team(payload.scene_id, actor.team_id)
            if scene is None:
                raise DomainError(
                    ErrorCode.SCENE_NOT_FOUND,
                    "未找到该场景或无访问权限。",
                    http_status=404,
                )
            if scene.status == "archived":
                raise DomainError(
                    ErrorCode.SCENE_ARCHIVED,
                    "场景已归档，禁止提交新任务。",
                    http_status=409,
                )
            revision = repo.get_revision_in_scene(scene.scene_id, payload.revision_id)
            if revision is None:
                raise DomainError(
                    ErrorCode.SCENE_NOT_FOUND,
                    "未找到对应的冻结照片批次。",
                    http_status=404,
                )
            recipe = repo.get_recipe(payload.recipe_id)
            if recipe is None:
                raise DomainError(
                    ErrorCode.RECIPE_NOT_FOUND,
                    "未找到指定的模型配方。",
                    http_status=404,
                )
            if not recipe.is_active:
                raise DomainError(
                    ErrorCode.RECIPE_INACTIVE,
                    "该模型配方已停用。",
                    http_status=409,
                )

            existing = repo.find_existing_job_for_revision(
                revision_id=revision.revision_id,
                job_kind=recipe.job_kind,
                recipe_id=recipe.recipe_id,
            )
            if existing is not None:
                return _to_job_data(existing, repo.list_artifacts_for_job(existing.job_id)), False

            asset_count = repo.count_revision_assets(revision.revision_id)
            if (
                recipe.job_kind == "splat"
                and recipe.engine_key != "mock_pipeline"
                and asset_count < 3
            ):
                raise DomainError(
                    ErrorCode.RECIPE_MIN_FRAMES_UNMET,
                    "3DGS 重建配方至少需要 3 张不同照片。",
                    http_status=422,
                )

            merged_params = {**dict(recipe.default_params_json or {}), **payload.params_override}
            run_num = repo.next_run_number(
                revision_id=revision.revision_id,
                scene_id=scene.scene_id,
                job_kind=recipe.job_kind,
            )
            job = repo.create_job(
                scene_id=scene.scene_id,
                revision_id=revision.revision_id,
                recipe_id=recipe.recipe_id,
                submitter_id=actor.user_id,
                job_kind=recipe.job_kind,
                run_number=run_num,
                params_snapshot=merged_params,
            )
            db.commit()
            return _to_job_data(job, []), True

    def rerun_job(
        self,
        actor: AuthUserData,
        job_id: str,
        payload: JobRerunRequest,
        *,
        idempotency_key: str | None = None,
    ) -> tuple[JobRunData, bool]:
        stripped = idempotency_key.strip() if idempotency_key else ""
        clean_idem = stripped[:128] if stripped else None
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            pair = repo.get_job_with_scene(job_id)
            if pair is None or pair[1].team_id != actor.team_id:
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "未找到该作业。", http_status=404)
            prior, scene = pair
            if scene.status == "archived":
                raise DomainError(
                    ErrorCode.SCENE_ARCHIVED,
                    "已归档场景不可重跑作业。",
                    http_status=409,
                )
            if prior.status not in {"succeeded", "failed", "cancelled"}:
                raise DomainError(
                    ErrorCode.JOB_NOT_RERUNNABLE,
                    "仅已完成、失败或已取消的作业支持重跑。",
                    http_status=409,
                )
            if clean_idem:
                idem_hit = repo.find_job_by_idempotency_key(
                    scene_id=scene.scene_id,
                    idempotency_key=clean_idem,
                )
                if idem_hit is not None:
                    return (
                        _to_job_data(idem_hit, repo.list_artifacts_for_job(idem_hit.job_id)),
                        False,
                    )

            merged_params = {**dict(prior.params_snapshot_json or {}), **payload.params_override}
            run_num = repo.next_run_number(
                revision_id=prior.revision_id,
                scene_id=scene.scene_id,
                job_kind=prior.job_kind,
            )
            new_job = repo.create_job(
                scene_id=scene.scene_id,
                revision_id=prior.revision_id,
                recipe_id=prior.recipe_id,
                submitter_id=actor.user_id,
                job_kind=prior.job_kind,
                run_number=run_num,
                params_snapshot=merged_params,
                idempotency_key=clean_idem,
            )
            db.commit()
            return _to_job_data(new_job, []), True

    def cancel_job(self, actor: AuthUserData, job_id: str) -> JobRunData:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            pair = repo.get_job_with_scene(job_id)
            if pair is None or pair[1].team_id != actor.team_id:
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "未找到该作业。", http_status=404)
            job, scene = pair
            if scene.status == "archived":
                raise DomainError(
                    ErrorCode.SCENE_ARCHIVED,
                    "已归档场景不可操作作业。",
                    http_status=409,
                )
            if job.status != "queued":
                raise DomainError(
                    ErrorCode.JOB_NOT_RERUNNABLE,
                    "仅排队中的作业可取消。",
                    http_status=409,
                )
            job.status = "cancelled"
            job.finished_at = utc_now()
            job.progress_stage = "cancelled"
            db.commit()
            return _to_job_data(job, repo.list_artifacts_for_job(job.job_id))

    def delete_job(self, actor: AuthUserData, job_id: str) -> dict[str, Any]:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            pair = repo.get_job_with_scene(job_id)
            if pair is None or pair[1].team_id != actor.team_id:
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "未找到该作业。", http_status=404)
            job, scene = pair
            if scene.status == "archived":
                raise DomainError(
                    ErrorCode.SCENE_ARCHIVED,
                    "已归档场景不可删除作业。",
                    http_status=409,
                )
            if (
                actor.role != "admin"
                and scene.creator_id != actor.user_id
                and job.submitter_id != actor.user_id
            ):
                raise DomainError(
                    ErrorCode.PERM_FORBIDDEN,
                    "仅作业提交者、场景创建者或管理员可删除重建记录。",
                    http_status=403,
                )
            if job.status == "running":
                raise DomainError(
                    ErrorCode.JOB_NOT_RERUNNABLE,
                    "运行中的作业暂不可直接删除，请等待完成或取消。",
                    http_status=409,
                )
            repo.delete_job(job)
            db.commit()
            return {"deleted": True, "job_id": job_id}

    def get_job(self, actor: AuthUserData, job_id: str) -> JobRunData:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            pair = repo.get_job_with_scene(job_id)
            if pair is None or pair[1].team_id != actor.team_id:
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "未找到该作业。", http_status=404)
            return _to_job_data(pair[0], repo.list_artifacts_for_job(pair[0].job_id))

    def list_scene_jobs(self, actor: AuthUserData, scene_id: str) -> JobListData:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            if repo.get_scene_for_team(scene_id, actor.team_id) is None:
                raise DomainError(ErrorCode.SCENE_NOT_FOUND, "未找到该场景。", http_status=404)
            jobs = repo.list_jobs_for_scene(scene_id)
            return JobListData(
                items=[_to_job_data(j, repo.list_artifacts_for_job(j.job_id)) for j in jobs]
            )

    def get_revision_results(
        self,
        actor: AuthUserData,
        scene_id: str,
        revision_id: str,
    ) -> RevisionResultsData:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            if repo.get_scene_for_team(scene_id, actor.team_id) is None:
                raise DomainError(ErrorCode.SCENE_NOT_FOUND, "未找到该场景。", http_status=404)
            if repo.get_revision_in_scene(scene_id, revision_id) is None:
                raise DomainError(ErrorCode.SCENE_NOT_FOUND, "未找到该批次。", http_status=404)
            succeeded = repo.list_succeeded_jobs_for_revision(revision_id)
            grouped: dict[str, list[JobRunData]] = {}
            for job in succeeded:
                dto = _to_job_data(job, repo.list_artifacts_for_job(job.job_id))
                grouped.setdefault(job.job_kind, []).append(dto)
            by_kind = {
                kind: RevisionKindResult(
                    latest_succeeded=runs[0] if runs else None,
                    succeeded_runs=runs,
                )
                for kind, runs in grouped.items()
            }
            return RevisionResultsData(
                revision_id=revision_id,
                scene_id=scene_id,
                by_kind=by_kind,
            )

    def import_prebuilt_job(
        self,
        actor: AuthUserData,
        *,
        scene_id: str,
        method_name: str,
        recipe_version: str,
        carrier_type: str,
        files: list[tuple[str, bytes, str]],
        eval_payload_raw: str | None = None,
    ) -> PrebuiltImportResponseData:
        if not files:
            raise DomainError(
                ErrorCode.INVALID_REQUEST,
                "至少需要上传 1 个预计算产物文件（.glb / .ply / .sog）。",
                http_status=422,
            )

        parsed_eval: dict[str, Any] | None = None
        if eval_payload_raw and eval_payload_raw.strip():
            try:
                loaded = json.loads(eval_payload_raw)
                if not isinstance(loaded, dict):
                    raise ValueError("eval_json must be a JSON object")
                parsed_eval = loaded
            except ValueError as exc:
                raise DomainError(
                    ErrorCode.INVALID_REQUEST,
                    f"评测 JSON 格式无效：{exc}",
                    http_status=422,
                ) from exc

        with self._session_factory() as db:
            repo = PipelineRepository(db)
            scene = repo.get_scene_for_team(scene_id, actor.team_id)
            if scene is None:
                raise DomainError(ErrorCode.SCENE_NOT_FOUND, "未找到该场景。", http_status=404)
            if scene.status == "archived":
                raise DomainError(
                    ErrorCode.SCENE_ARCHIVED,
                    "已归档场景不可导入资产。",
                    http_status=409,
                )

            self.sync_seed_recipes() if repo.get_recipe("prebuilt-cloud-import") is None else None
            now = utc_now()
            run_num = repo.next_run_number(
                revision_id=None,
                scene_id=scene.scene_id,
                job_kind="splat",
            )
            metrics: dict[str, Any] = {
                "method_name": method_name.strip(),
                "recipe_version": recipe_version.strip(),
                "carrier_type": carrier_type.strip(),
                "imported": True,
            }
            if parsed_eval:
                for key in ("psnr_mean", "ssim_mean", "edge_mae_mean", "holdout_count"):
                    if key in parsed_eval:
                        metrics[key] = parsed_eval[key]

            job = repo.create_job(
                scene_id=scene.scene_id,
                revision_id=None,
                recipe_id="prebuilt-cloud-import",
                submitter_id=actor.user_id,
                job_kind="splat",
                run_number=run_num,
                params_snapshot={
                    "method_name": method_name.strip(),
                    "recipe_version": recipe_version.strip(),
                    "carrier_type": carrier_type.strip(),
                },
                status="succeeded",
                progress_pct=100,
                progress_stage="imported_prebuilt",
                metrics=metrics,
                started_at=now,
                finished_at=now,
            )

            artifact_models: list[ArtifactModel] = []
            for raw_name, payload, content_type in files:
                safe_name = PureWindowsPath(raw_name or "artifact.bin").name[:255] or "artifact.bin"
                digest = hashlib.sha256(payload).hexdigest()
                storage_key = f"artifacts/{job.job_id}/{safe_name}"
                self._storage.write_bytes(storage_key, payload)
                ext = Path(safe_name).suffix.lower()
                kind = {
                    ".glb": "point_cloud_glb",
                    ".ply": "gaussian_ply",
                    ".sog": "gaussian_sog",
                    ".json": "evaluation_json",
                }.get(ext, "prebuilt_asset")
                artifact_models.append(
                    repo.add_artifact(
                        job_id=job.job_id,
                        scene_id=scene.scene_id,
                        kind=kind,
                        filename=safe_name,
                        storage_key=storage_key,
                        media_type=content_type or "application/octet-stream",
                        sha256=digest,
                        size_bytes=len(payload),
                    )
                )

            eval_id: str | None = None
            if parsed_eval and {"psnr_mean", "ssim_mean", "edge_mae_mean"} <= set(parsed_eval):
                report = repo.upsert_evaluation_report(
                    job_id=job.job_id,
                    scene_id=scene.scene_id,
                    baseline_job_id=(
                        str(parsed_eval["baseline_job_id"])
                        if parsed_eval.get("baseline_job_id")
                        else None
                    ),
                    method_name=method_name.strip(),
                    recipe_version=recipe_version.strip(),
                    carrier_type=carrier_type.strip(),
                    psnr_mean=float(parsed_eval["psnr_mean"]),
                    ssim_mean=float(parsed_eval["ssim_mean"]),
                    edge_mae_mean=float(parsed_eval["edge_mae_mean"]),
                    holdout_count=int(parsed_eval.get("holdout_count", 1)),
                    per_view_metrics=list(parsed_eval.get("per_view_metrics", [])),
                    is_public=(scene.visibility == "public"),
                )
                eval_id = report.eval_id

            db.commit()
            return PrebuiltImportResponseData(
                job=_to_job_data(job, artifact_models),
                evaluation_created=eval_id is not None,
                eval_id=eval_id,
            )

    def get_artifact_download(
        self,
        actor: AuthUserData | None,
        artifact_id: str,
    ) -> tuple[Path, str, str]:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            pair = repo.get_artifact_with_scene(artifact_id)
            if pair is None:
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "未找到该产物文件。", http_status=404)
            artifact, scene = pair
            if scene.visibility != "public" and (
                actor is None or actor.team_id != scene.team_id
            ):
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "无权访问该产物文件。", http_status=404)
            path = self._storage.resolve_path(artifact.storage_key)
            if not path.is_file():
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "产物磁盘文件缺失。", http_status=404)
            return path, artifact.media_type, artifact.filename

    # --- Internal Worker Pull Protocol ---

    def register_worker(self, payload: WorkerRegisterRequest) -> WorkerNodeData:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            worker = repo.upsert_worker(
                name=payload.name.strip(),
                hardware_profile=payload.hardware_profile.strip(),
                vram_gb=payload.vram_gb,
                has_gpu=payload.has_gpu,
                is_mock=payload.is_mock,
                supported_engines=payload.supported_engines,
            )
            db.commit()
            return _to_worker_data(worker)

    def heartbeat_worker(self, payload: WorkerHeartbeatRequest) -> WorkerNodeData:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            worker = repo.get_worker(payload.worker_id)
            if worker is None:
                raise DomainError(
                    ErrorCode.WORKER_INVALID_TOKEN,
                    "算力节点尚未注册。",
                    http_status=404,
                )
            worker.status = payload.status.strip()
            worker.last_heartbeat_at = utc_now()
            db.commit()
            return _to_worker_data(worker)

    def claim_job(self, payload: WorkerClaimRequest) -> WorkerClaimData:
        now = utc_now()
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            worker = repo.get_worker(payload.worker_id)
            if worker is None:
                raise DomainError(
                    ErrorCode.WORKER_INVALID_TOKEN,
                    "算力节点尚未注册。",
                    http_status=404,
                )
            worker.last_heartbeat_at = now
            repo.reclaim_expired_leases(now=now)

            hardware = HardwareProfile(
                profile_name=worker.hardware_profile,
                vram_gb=worker.vram_gb,
                has_gpu=worker.has_gpu,
                is_mock=worker.is_mock,
                supported_engines=tuple(worker.supported_engines_json or []),
            )

            for job, recipe in repo.list_queued_jobs_fifo():
                recipe_spec = RecipeSpec(
                    recipe_id=recipe.recipe_id,
                    job_kind=JobKind(recipe.job_kind),
                    name=recipe.name,
                    version=recipe.version,
                    engine_key=recipe.engine_key,
                    min_vram_gb=recipe.min_vram_gb,
                    default_params=dict(recipe.default_params_json or {}),
                    is_active=recipe.is_active,
                )
                match = self._registry.can_worker_execute(
                    recipe_spec,
                    hardware,
                    allow_mock_fallback=self._settings.allow_mock_fallback,
                )
                if not match.eligible:
                    continue

                job.status = "running"
                job.worker_id = worker.worker_id
                job.started_at = now
                job.lease_expires_at = now + timedelta(seconds=payload.lease_seconds)
                job.progress_pct = 5
                job.progress_stage = "claimed"
                db.commit()
                return WorkerClaimData(
                    job=_to_job_data(job, []),
                    engine_key=recipe.engine_key,
                )

            db.commit()
            return WorkerClaimData(job=None, engine_key=None)

    def get_worker_bundle(self, job_id: str) -> WorkerBundleData:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            job = repo.get_job(job_id)
            if job is None:
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "未找到该作业。", http_status=404)
            recipe = repo.get_recipe(job.recipe_id)
            if recipe is None:
                raise DomainError(ErrorCode.RECIPE_NOT_FOUND, "关联配方不存在。", http_status=404)
            assets = repo.list_revision_assets(job.revision_id) if job.revision_id else []
            return WorkerBundleData(
                job_id=job.job_id,
                scene_id=job.scene_id,
                revision_id=job.revision_id,
                recipe_id=recipe.recipe_id,
                engine_key=recipe.engine_key,
                job_kind=job.job_kind,
                recipe_version=recipe.version,
                params=dict(job.params_snapshot_json or {}),
                assets=[
                    WorkerBundleAssetItem(
                        asset_id=a.asset_id,
                        filename=a.filename,
                        view_label=a.view_label,
                        origin_kind=a.origin_kind,
                        sha256=a.sha256,
                        media_type=a.media_type,
                        download_path=f"/api/v1/internal/workers/jobs/{job.job_id}/assets/{a.asset_id}",
                    )
                    for a in assets
                ],
            )

    def get_worker_bundle_asset_file(self, job_id: str, asset_id: str) -> tuple[Path, str]:
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            job = repo.get_job(job_id)
            if job is None or job.revision_id is None:
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "未找到作业或批次。", http_status=404)
            for asset in repo.list_revision_assets(job.revision_id):
                if asset.asset_id == asset_id:
                    path = self._storage.resolve_path(asset.storage_key)
                    if not path.is_file():
                        raise DomainError(
                            ErrorCode.SCENE_NOT_FOUND, "输入文件不存在。", http_status=404
                        )
                    return path, asset.media_type
            raise DomainError(
                ErrorCode.SCENE_NOT_FOUND,
                "该素材不在作业输入清单中。",
                http_status=404,
            )

    def extend_lease(self, job_id: str, payload: JobLeaseRequest) -> JobRunData:
        now = utc_now()
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            job = repo.get_job(job_id)
            if job is None:
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "未找到该作业。", http_status=404)
            if job.status != "running" or job.worker_id != payload.worker_id:
                raise DomainError(
                    ErrorCode.WORKER_LEASE_EXPIRED,
                    "作业租约已失效或已分配给其他节点。",
                    http_status=409,
                )
            job.lease_expires_at = now + timedelta(seconds=payload.lease_seconds)
            job.progress_pct = payload.progress_pct
            job.progress_stage = payload.progress_stage
            db.commit()
            return _to_job_data(job, repo.list_artifacts_for_job(job.job_id))

    def upload_worker_artifact(
        self,
        *,
        job_id: str,
        worker_id: str,
        kind: str,
        filename: str,
        media_type: str,
        expected_sha256: str | None,
        data: bytes,
    ) -> ArtifactData:
        digest = hashlib.sha256(data).hexdigest()
        if expected_sha256 and expected_sha256.lower() != digest:
            raise DomainError(
                ErrorCode.INVALID_REQUEST,
                "产物文件 SHA-256 校验不一致。",
                http_status=422,
            )

        safe_name = PureWindowsPath(filename or "output.bin").name[:255] or "output.bin"
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            job = repo.get_job(job_id)
            if job is None:
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "未找到该作业。", http_status=404)
            if job.status != "running" or job.worker_id != worker_id:
                raise DomainError(
                    ErrorCode.WORKER_LEASE_EXPIRED,
                    "作业租约已失效。",
                    http_status=409,
                )
            storage_key = f"artifacts/{job.job_id}/{safe_name}"
            self._storage.write_bytes(storage_key, data)
            artifact = repo.add_artifact(
                job_id=job.job_id,
                scene_id=job.scene_id,
                kind=kind,
                filename=safe_name,
                storage_key=storage_key,
                media_type=media_type or "application/octet-stream",
                sha256=digest,
                size_bytes=len(data),
            )
            db.commit()
            return _to_artifact_data(artifact)

    def complete_job(self, job_id: str, payload: JobCompleteRequest) -> JobRunData:
        now = utc_now()
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            pair = repo.get_job_with_scene(job_id)
            if pair is None:
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "未找到该作业。", http_status=404)
            job, scene = pair
            if job.status != "running" or job.worker_id != payload.worker_id:
                raise DomainError(
                    ErrorCode.WORKER_LEASE_EXPIRED,
                    "作业租约已失效，无法提交完成。",
                    http_status=409,
                )

            job.status = "succeeded"
            job.progress_pct = 100
            job.progress_stage = "completed"
            job.lease_expires_at = None
            job.finished_at = now
            job.metrics_json = dict(payload.metrics)

            artifacts = repo.list_artifacts_for_job(job.job_id)
            recipe = repo.get_recipe(job.recipe_id)

            eval_data: dict[str, Any] = dict(payload.metrics)
            for art in artifacts:
                if art.filename == "evaluation.json":
                    try:
                        loaded = json.loads(
                            self._storage.read_bytes(art.storage_key).decode("utf-8")
                        )
                        if isinstance(loaded, dict):
                            eval_data.update(loaded)
                    except (OSError, ValueError):
                        pass

            if (
                eval_data.get("psnr_mean") is not None
                and eval_data.get("ssim_mean") is not None
                and (
                    "edge_mae_mean" in eval_data
                    or job.job_kind == "evaluate"
                )
            ):
                raw_edge_mae = eval_data.get("edge_mae_mean")
                raw_holdout = eval_data.get("holdout_count")
                repo.upsert_evaluation_report(
                    job_id=job.job_id,
                    scene_id=job.scene_id,
                    baseline_job_id=(
                        str(eval_data["baseline_job_id"])
                        if eval_data.get("baseline_job_id")
                        else None
                    ),
                    method_name=str(
                        eval_data.get("method_name")
                        or (recipe.name if recipe else job.recipe_id)
                    ),
                    recipe_version=str(
                        eval_data.get("recipe_version")
                        or (recipe.version if recipe else "1.0.0")
                    ),
                    carrier_type=str(eval_data.get("carrier_type") or scene.source_kind),
                    psnr_mean=float(eval_data["psnr_mean"]),
                    ssim_mean=float(eval_data["ssim_mean"]),
                    edge_mae_mean=float(raw_edge_mae) if raw_edge_mae is not None else 0.0,
                    holdout_count=int(raw_holdout) if raw_holdout is not None else 1,
                    per_view_metrics=list(eval_data.get("per_view_metrics", [])),
                    is_public=(scene.visibility == "public"),
                )

            db.commit()
            return _to_job_data(job, artifacts)

    def fail_job(self, job_id: str, payload: JobFailRequest) -> JobRunData:
        now = utc_now()
        with self._session_factory() as db:
            repo = PipelineRepository(db)
            job = repo.get_job(job_id)
            if job is None:
                raise DomainError(ErrorCode.JOB_NOT_FOUND, "未找到该作业。", http_status=404)
            if job.status != "running" or job.worker_id != payload.worker_id:
                raise DomainError(
                    ErrorCode.WORKER_LEASE_EXPIRED,
                    "作业租约已失效。",
                    http_status=409,
                )
            job.status = "failed"
            job.progress_stage = "failed"
            job.lease_expires_at = None
            job.finished_at = now
            job.error_code = payload.error_code.strip()
            job.error_message = payload.error_message.strip()
            db.commit()
            return _to_job_data(job, repo.list_artifacts_for_job(job.job_id))
