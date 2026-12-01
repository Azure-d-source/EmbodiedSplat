"""Recipes, Workers, Jobs, Artifacts, and Prebuilt Cloud Import routes under /api/v1."""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, Header, Query, Response, UploadFile
from fastapi.responses import FileResponse

from ....application.job_service import JobService
from ....schemas.auth import AuthUserData
from ....schemas.envelope import ApiResponse, build_success_response
from ....schemas.jobs import (
    JobCreateRequest,
    JobListData,
    JobRerunRequest,
    JobRunData,
    PrebuiltImportResponseData,
    RecipeCreateRequest,
    RecipeData,
    RecipeListData,
    RevisionResultsData,
    WorkerListData,
)
from ..dependencies import (
    get_current_user,
    get_job_service,
    get_optional_user,
    require_admin,
)

recipes_router = APIRouter(prefix="/recipes", tags=["模型配方"])
workers_router = APIRouter(prefix="/workers", tags=["算力节点"])
jobs_router = APIRouter(prefix="/jobs", tags=["重建作业"])
scene_jobs_router = APIRouter(prefix="/scenes", tags=["场景作业与云端导入"])
artifacts_router = APIRouter(prefix="/artifacts", tags=["模型产物下载"])


@recipes_router.get("", response_model=ApiResponse[RecipeListData])
def list_recipes(
    job_kind: str | None = Query(default=None, max_length=32),
    active_only: bool = Query(default=True),
    _actor: AuthUserData = Depends(get_current_user),
    service: JobService = Depends(get_job_service),
) -> ApiResponse[RecipeListData]:
    service.sync_seed_recipes()
    return build_success_response(
        service.list_recipes(job_kind=job_kind, active_only=active_only)
    )


@recipes_router.post("", status_code=201, response_model=ApiResponse[RecipeData])
def register_recipe(
    payload: RecipeCreateRequest,
    admin: AuthUserData = Depends(require_admin),
    service: JobService = Depends(get_job_service),
) -> ApiResponse[RecipeData]:
    service.sync_seed_recipes()
    return build_success_response(service.register_recipe(admin, payload), message="模型配方已注册")


@workers_router.get("", response_model=ApiResponse[WorkerListData])
def list_workers(
    _actor: AuthUserData = Depends(get_current_user),
    service: JobService = Depends(get_job_service),
) -> ApiResponse[WorkerListData]:
    return build_success_response(service.list_workers())


@jobs_router.post("", response_model=ApiResponse[JobRunData])
def submit_job(
    payload: JobCreateRequest,
    response: Response,
    actor: AuthUserData = Depends(get_current_user),
    service: JobService = Depends(get_job_service),
) -> ApiResponse[JobRunData]:
    service.sync_seed_recipes()
    job, created = service.submit_job(actor, payload)
    response.status_code = 202 if created else 200
    return build_success_response(
        job,
        message="作业已入队" if created else "复用已有同配方作业",
    )


@jobs_router.get("/{job_id}", response_model=ApiResponse[JobRunData])
def get_job(
    job_id: str,
    actor: AuthUserData = Depends(get_current_user),
    service: JobService = Depends(get_job_service),
) -> ApiResponse[JobRunData]:
    return build_success_response(service.get_job(actor, job_id))


@jobs_router.post("/{job_id}/rerun", status_code=202, response_model=ApiResponse[JobRunData])
def rerun_job(
    job_id: str,
    payload: JobRerunRequest,
    response: Response,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    actor: AuthUserData = Depends(get_current_user),
    service: JobService = Depends(get_job_service),
) -> ApiResponse[JobRunData]:
    job, created = service.rerun_job(
        actor,
        job_id,
        payload,
        idempotency_key=idempotency_key,
    )
    response.status_code = 202 if created else 200
    return build_success_response(
        job,
        message="已提交重跑作业" if created else "幂等命中已有重跑作业",
    )


@jobs_router.post("/{job_id}/cancel", response_model=ApiResponse[JobRunData])
def cancel_job(
    job_id: str,
    actor: AuthUserData = Depends(get_current_user),
    service: JobService = Depends(get_job_service),
) -> ApiResponse[JobRunData]:
    return build_success_response(service.cancel_job(actor, job_id), message="作业已取消")


@jobs_router.delete("/{job_id}", response_model=ApiResponse[dict[str, object]])
def delete_job(
    job_id: str,
    actor: AuthUserData = Depends(get_current_user),
    service: JobService = Depends(get_job_service),
) -> ApiResponse[dict[str, object]]:
    return build_success_response(service.delete_job(actor, job_id), message="重建记录已删除")


@scene_jobs_router.get("/{scene_id}/jobs", response_model=ApiResponse[JobListData])
def list_scene_jobs(
    scene_id: str,
    actor: AuthUserData = Depends(get_current_user),
    service: JobService = Depends(get_job_service),
) -> ApiResponse[JobListData]:
    return build_success_response(service.list_scene_jobs(actor, scene_id))


@scene_jobs_router.get(
    "/{scene_id}/revisions/{revision_id}/results",
    response_model=ApiResponse[RevisionResultsData],
)
def get_revision_results(
    scene_id: str,
    revision_id: str,
    actor: AuthUserData = Depends(get_current_user),
    service: JobService = Depends(get_job_service),
) -> ApiResponse[RevisionResultsData]:
    return build_success_response(
        service.get_revision_results(actor, scene_id, revision_id)
    )


@scene_jobs_router.post(
    "/{scene_id}/imports/prebuilt",
    status_code=201,
    response_model=ApiResponse[PrebuiltImportResponseData],
)
async def import_prebuilt_artifacts(
    scene_id: str,
    method_name: str = Form(min_length=1, max_length=120),
    recipe_version: str = Form(default="r2-cloud", min_length=1, max_length=64),
    carrier_type: str = Form(default="cloud_h200", min_length=1, max_length=32),
    eval_json: str | None = Form(default=None),
    files: list[UploadFile] = File(...),
    actor: AuthUserData = Depends(get_current_user),
    service: JobService = Depends(get_job_service),
) -> ApiResponse[PrebuiltImportResponseData]:
    loaded_files: list[tuple[str, bytes, str]] = []
    for f in files:
        content = await f.read()
        loaded_files.append(
            (f.filename or "artifact.bin", content, f.content_type or "application/octet-stream")
        )
    result = service.import_prebuilt_job(
        actor,
        scene_id=scene_id,
        method_name=method_name,
        recipe_version=recipe_version,
        carrier_type=carrier_type,
        files=loaded_files,
        eval_payload_raw=eval_json,
    )
    return build_success_response(result, message="云端预计算产物已导入")


@artifacts_router.get("/{artifact_id}/download", response_class=FileResponse)
@artifacts_router.get("/{artifact_id}/download/{filename}", response_class=FileResponse)
def download_artifact(
    artifact_id: str,
    filename: str | None = None,
    actor: AuthUserData | None = Depends(get_optional_user),
    service: JobService = Depends(get_job_service),
) -> FileResponse:
    del filename
    path, media_type, resolved_filename = service.get_artifact_download(actor, artifact_id)
    return FileResponse(
        path,
        media_type=media_type,
        filename=resolved_filename,
        headers={"X-Content-Type-Options": "nosniff"},
    )
