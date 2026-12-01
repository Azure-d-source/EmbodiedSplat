"""HTTP client for Pull-Mode Worker communication with /api/v1/internal/workers."""

from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

import httpx

_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})


class WorkerClientError(RuntimeError):
    """Raised when an internal worker API call fails."""


class WorkerHttpClient:
    """Thin typed HTTP client supporting live httpx and injected TestClient."""

    def __init__(
        self,
        *,
        api_url: str,
        worker_token: str = "",
        http_client: httpx.Client | None = None,
    ) -> None:
        self._owns_client = http_client is None
        headers = {"X-Worker-Token": worker_token} if worker_token else {}
        host = (urlsplit(api_url).hostname or "").lower()
        self._client = http_client or httpx.Client(
            base_url=api_url.rstrip("/"),
            headers=headers,
            timeout=120.0,
            trust_env=host not in _LOOPBACK_HOSTS,
        )
        self._token_headers = headers

    def close(self) -> None:
        if self._owns_client:
            self._client.close()

    def _unwrap(self, resp: httpx.Response) -> Any:
        if resp.status_code >= 400:
            raise WorkerClientError(
                f"Worker API error {resp.status_code}: {resp.text[:400]}"
            )
        payload = resp.json()
        if not isinstance(payload, dict) or payload.get("code") != "OK":
            raise WorkerClientError(f"Unexpected worker envelope: {payload}")
        return payload.get("data")

    def register(self, payload: dict[str, Any]) -> dict[str, Any]:
        resp = self._client.post(
            "/api/v1/internal/workers/register",
            json=payload,
            headers=self._token_headers,
        )
        result: dict[str, Any] = self._unwrap(resp)
        return result

    def heartbeat(self, worker_id: str, status: str = "online") -> dict[str, Any]:
        resp = self._client.post(
            "/api/v1/internal/workers/heartbeat",
            json={"worker_id": worker_id, "status": status},
            headers=self._token_headers,
        )
        result: dict[str, Any] = self._unwrap(resp)
        return result

    def claim(self, worker_id: str, lease_seconds: int = 120) -> dict[str, Any]:
        resp = self._client.post(
            "/api/v1/internal/workers/claim",
            json={"worker_id": worker_id, "lease_seconds": lease_seconds},
            headers=self._token_headers,
        )
        result: dict[str, Any] = self._unwrap(resp)
        return result

    def get_bundle(self, job_id: str) -> dict[str, Any]:
        resp = self._client.get(
            f"/api/v1/internal/workers/jobs/{job_id}/bundle",
            headers=self._token_headers,
        )
        result: dict[str, Any] = self._unwrap(resp)
        return result

    def download_bytes(self, path: str) -> bytes:
        resp = self._client.get(path, headers=self._token_headers)
        if resp.status_code >= 400:
            raise WorkerClientError(f"Asset download error {resp.status_code}: {path}")
        return resp.content

    def extend_lease(
        self,
        job_id: str,
        *,
        worker_id: str,
        lease_seconds: int,
        progress_pct: int,
        progress_stage: str,
    ) -> dict[str, Any]:
        resp = self._client.post(
            f"/api/v1/internal/workers/jobs/{job_id}/lease",
            json={
                "worker_id": worker_id,
                "lease_seconds": lease_seconds,
                "progress_pct": progress_pct,
                "progress_stage": progress_stage,
            },
            headers=self._token_headers,
        )
        result: dict[str, Any] = self._unwrap(resp)
        return result

    def upload_artifact(
        self,
        job_id: str,
        *,
        worker_id: str,
        kind: str,
        filename: str,
        media_type: str,
        expected_sha256: str,
        data: bytes,
    ) -> dict[str, Any]:
        resp = self._client.post(
            f"/api/v1/internal/workers/jobs/{job_id}/artifacts",
            data={
                "worker_id": worker_id,
                "kind": kind,
                "expected_sha256": expected_sha256,
            },
            files={"file": (filename, data, media_type)},
            headers=self._token_headers,
        )
        result: dict[str, Any] = self._unwrap(resp)
        return result

    def complete_job(
        self,
        job_id: str,
        *,
        worker_id: str,
        metrics: dict[str, Any],
        summary: str,
    ) -> dict[str, Any]:
        resp = self._client.post(
            f"/api/v1/internal/workers/jobs/{job_id}/complete",
            json={
                "worker_id": worker_id,
                "metrics": metrics,
                "summary": summary,
            },
            headers=self._token_headers,
        )
        result: dict[str, Any] = self._unwrap(resp)
        return result

    def fail_job(
        self,
        job_id: str,
        *,
        worker_id: str,
        error_code: str,
        error_message: str,
    ) -> dict[str, Any]:
        resp = self._client.post(
            f"/api/v1/internal/workers/jobs/{job_id}/fail",
            json={
                "worker_id": worker_id,
                "error_code": error_code,
                "error_message": error_message,
            },
            headers=self._token_headers,
        )
        result: dict[str, Any] = self._unwrap(resp)
        return result
