"""Internal Pull-Mode Worker protocol endpoints under /api/v1/internal/workers."""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import FileResponse

from ....application.job_service import JobService
from ....schemas.envelope import ApiResponse, build_success_response
from ....schemas.jobs import (
    ArtifactData,
    JobCompleteRequest,
    JobFailRequest,
    JobLeaseRequest,
    JobRunData,
    WorkerBundleData,
    WorkerClaimData,
    WorkerClaimRequest,
    WorkerHeartbeatRequest,
    WorkerNodeData,
    WorkerRegisterRequest,
)
from ..dependencies import get_job_service, require_worker_token

router = APIRouter(
    prefix="/internal/workers",
    tags=["内部算力调度协议"],
    dependencies=[Depends(require_worker_token)],
)


@router.post("/register", response_model=ApiResponse[WorkerNodeData])
def register_worker(
    payload: WorkerRegisterRequest,
    service: JobService = Depends(get_job_service),
) -> ApiResponse[WorkerNodeData]:
    return build_success_response(service.register_worker(payload))


@router.post("/heartbeat", response_model=ApiResponse[WorkerNodeData])
def heartbeat_worker(
    payload: WorkerHeartbeatRequest,
    service: JobService = Depends(get_job_service),
) -> ApiResponse[WorkerNodeData]:
    return build_success_response(service.heartbeat_worker(payload))


@router.post("/claim", response_model=ApiResponse[WorkerClaimData])
def claim_job(
    payload: WorkerClaimRequest,
    service: JobService = Depends(get_job_service),
) -> ApiResponse[WorkerClaimData]:
    return build_success_response(service.claim_job(payload))


@router.get("/jobs/{job_id}/bundle", response_model=ApiResponse[WorkerBundleData])
def get_job_bundle(
    job_id: str,
    service: JobService = Depends(get_job_service),
) -> ApiResponse[WorkerBundleData]:
    return build_success_response(service.get_worker_bundle(job_id))


@router.get("/jobs/{job_id}/assets/{asset_id}", response_class=FileResponse)
def download_bundle_asset(
    job_id: str,
    asset_id: str,
    service: JobService = Depends(get_job_service),
) -> FileResponse:
    path, media_type = service.get_worker_bundle_asset_file(job_id, asset_id)
    return FileResponse(path, media_type=media_type)


@router.post("/jobs/{job_id}/lease", response_model=ApiResponse[JobRunData])
def extend_lease(
    job_id: str,
    payload: JobLeaseRequest,
    service: JobService = Depends(get_job_service),
) -> ApiResponse[JobRunData]:
    return build_success_response(service.extend_lease(job_id, payload))


@router.post("/jobs/{job_id}/artifacts", response_model=ApiResponse[ArtifactData])
async def upload_artifact(
    job_id: str,
    worker_id: str = Form(min_length=1, max_length=64),
    kind: str = Form(min_length=1, max_length=64),
    expected_sha256: str | None = Form(default=None, max_length=64),
    file: UploadFile = File(...),
    service: JobService = Depends(get_job_service),
) -> ApiResponse[ArtifactData]:
    data = await file.read()
    result = service.upload_worker_artifact(
        job_id=job_id,
        worker_id=worker_id,
        kind=kind,
        filename=file.filename or "output.bin",
        media_type=file.content_type or "application/octet-stream",
        expected_sha256=expected_sha256,
        data=data,
    )
    return build_success_response(result)


@router.post("/jobs/{job_id}/complete", response_model=ApiResponse[JobRunData])
def complete_job(
    job_id: str,
    payload: JobCompleteRequest,
    service: JobService = Depends(get_job_service),
) -> ApiResponse[JobRunData]:
    return build_success_response(service.complete_job(job_id, payload))


@router.post("/jobs/{job_id}/fail", response_model=ApiResponse[JobRunData])
def fail_job(
    job_id: str,
    payload: JobFailRequest,
    service: JobService = Depends(get_job_service),
) -> ApiResponse[JobRunData]:
    return build_success_response(service.fail_job(job_id, payload))
