"""Pull-mode Worker Agent coordinating registration, claiming, execution, and reporting."""

from __future__ import annotations

import logging
import shutil
import time
from pathlib import Path

from src.engines import (
    EngineExecutionInput,
    EngineExecutionResult,
    HardwareProfile,
    JobKind,
    ModelRegistry,
)

from .client import WorkerHttpClient
from .config import WorkerAgentSettings

logger = logging.getLogger("embodiedsplat.worker")


class WorkerAgent:
    """Pull-mode worker agent coordinating hardware profile reporting and engine execution."""

    def __init__(
        self,
        settings: WorkerAgentSettings,
        registry: ModelRegistry,
        *,
        client: WorkerHttpClient | None = None,
    ) -> None:
        self.settings = settings
        self.registry = registry
        self._client = client
        self.worker_id: str | None = None

    def _http(self) -> WorkerHttpClient:
        if self._client is None:
            self._client = WorkerHttpClient(
                api_url=self.settings.api_url,
                worker_token=self.settings.worker_token,
            )
        return self._client

    def build_hardware_profile(self) -> HardwareProfile:
        """Build the immutable HardwareProfile advertised during registration/claim."""
        return HardwareProfile(
            profile_name=self.settings.profile_name,
            vram_gb=self.settings.vram_gb,
            has_gpu=self.settings.has_gpu,
            is_mock=self.settings.is_mock,
            supported_engines=self.settings.supported_engines,
        )

    def execute_locally(
        self,
        engine_key: str,
        job_input: EngineExecutionInput,
    ) -> EngineExecutionResult:
        """Validate and execute a job input directly via the registered ModelAdapter."""
        adapter = self.registry.get_adapter(engine_key)
        adapter.validate_inputs(job_input)
        return adapter.execute(job_input)

    def register(self) -> str:
        """Register this compute node with the control plane and store worker_id."""
        profile = self.build_hardware_profile()
        data = self._http().register(
            {
                "name": self.settings.worker_name,
                "hardware_profile": profile.profile_name,
                "vram_gb": profile.vram_gb,
                "has_gpu": profile.has_gpu,
                "is_mock": profile.is_mock,
                "supported_engines": list(profile.supported_engines),
            }
        )
        self.worker_id = str(data["worker_id"])
        return self.worker_id

    def heartbeat(self) -> None:
        if not self.worker_id:
            self.register()
            return
        self._http().heartbeat(self.worker_id, status="online")

    def run_once(self) -> str | None:
        """Claim at most one eligible job, execute it, and upload verified results."""
        if not self.worker_id:
            self.register()
        assert self.worker_id is not None

        http = self._http()
        claim = http.claim(self.worker_id)
        job_meta = claim.get("job")
        if not job_meta:
            return None

        job_id = str(job_meta["job_id"])
        job_dir = self.settings.work_dir.resolve() / job_id
        inputs_dir = job_dir / "inputs"
        outputs_dir = job_dir / "outputs"
        if job_dir.exists():
            shutil.rmtree(job_dir, ignore_errors=True)
        inputs_dir.mkdir(parents=True, exist_ok=True)
        outputs_dir.mkdir(parents=True, exist_ok=True)

        try:
            bundle = http.get_bundle(job_id)
            input_paths: list[Path] = []
            for idx, item in enumerate(bundle.get("assets", []), start=1):
                raw = http.download_bytes(str(item["download_path"]))
                target = inputs_dir / f"{idx:04d}_{item['filename']}"
                target.write_bytes(raw)
                input_paths.append(target)

            engine_key = (
                "mock_pipeline" if self.settings.is_mock else str(bundle["engine_key"])
            )
            job_input = EngineExecutionInput(
                job_id=job_id,
                job_kind=JobKind(str(bundle["job_kind"])),
                recipe_version=str(bundle["recipe_version"]),
                input_paths=input_paths,
                output_dir=outputs_dir,
                params=dict(bundle.get("params") or {}),
            )

            def on_progress(pct: int, stage: str) -> None:
                if self.worker_id:
                    http.extend_lease(
                        job_id,
                        worker_id=self.worker_id,
                        lease_seconds=120,
                        progress_pct=pct,
                        progress_stage=stage,
                    )

            adapter = self.registry.get_adapter(engine_key)
            adapter.validate_inputs(job_input)
            result = adapter.execute(job_input, on_progress=on_progress)

            for artifact in result.artifacts:
                http.upload_artifact(
                    job_id,
                    worker_id=self.worker_id,
                    kind=artifact.kind,
                    filename=artifact.filename,
                    media_type=artifact.media_type,
                    expected_sha256=artifact.sha256,
                    data=artifact.path.read_bytes(),
                )

            http.complete_job(
                job_id,
                worker_id=self.worker_id,
                metrics=dict(result.metrics),
                summary=result.summary,
            )
            logger.info("Job %s completed via engine=%s", job_id, engine_key)
            return job_id
        except Exception as exc:
            logger.exception("Job %s execution failed: %s", job_id, exc)
            http.fail_job(
                job_id,
                worker_id=self.worker_id,
                error_code="ENGINE_EXECUTION_FAILED",
                error_message=str(exc)[:2000],
            )
            return job_id
        finally:
            shutil.rmtree(job_dir, ignore_errors=True)

    def run_forever(self, *, max_iterations: int | None = None) -> None:
        """Continuously poll for jobs until stopped or max_iterations reached.

        Registration is retried inside the loop so a worker launched alongside
        the API server waits gracefully until the HTTP port is ready.
        """
        startup_retry = min(1.0, self.settings.poll_interval_seconds)
        iteration = 0
        while max_iterations is None or iteration < max_iterations:
            iteration += 1
            try:
                if not self.worker_id:
                    worker_id = self.register()
                    logger.info(
                        "Worker registered: id=%s name=%s mode=%s engines=%s",
                        worker_id,
                        self.settings.worker_name,
                        "mock" if self.settings.is_mock else self.settings.profile_name,
                        ",".join(self.settings.supported_engines),
                    )
                processed = self.run_once()
                if processed is None:
                    time.sleep(self.settings.poll_interval_seconds)
            except Exception as exc:
                delay = startup_retry if not self.worker_id else self.settings.poll_interval_seconds
                logger.warning("Worker poll cycle failed (retry in %.1fs): %s", delay, exc)
                time.sleep(delay)
