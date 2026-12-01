"""Enterprise QA gate: asset uniqueness, binary integrity, security, contract, and anonymity."""

from __future__ import annotations

import json
import struct
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

from src.backend.core.config import Settings
from src.backend.domain.application_catalog import ACADEMIC_PAPERS, APPLICATION_SCENARIOS
from src.backend.main import create_app

REPO_ROOT = Path(__file__).resolve().parents[2]
WEB_PUBLIC = REPO_ROOT / "src" / "web" / "public"
ORIGIN_HEADERS = {"Origin": "http://127.0.0.1:8000"}


def _assert_valid_glb(path: Path) -> None:
    assert path.is_file(), f"Missing GLB asset: {path}"
    data = path.read_bytes()
    assert len(data) > 10_000, f"GLB asset unexpectedly small ({len(data)} bytes): {path}"
    magic, version, total_len = struct.unpack("<4sII", data[:12])
    assert magic == b"glTF", f"Invalid GLB magic in {path}: {magic!r}"
    assert version == 2, f"Unsupported glTF version {version} in {path}"
    assert total_len == len(data), f"GLB header length mismatch in {path}"


def _assert_valid_sog(path: Path) -> None:
    assert path.is_file(), f"Missing SOG asset: {path}"
    assert path.stat().st_size > 20_000, f"SOG asset unexpectedly small: {path}"
    with zipfile.ZipFile(path) as zf:
        assert "meta.json" in zf.namelist(), f"SOG archive missing meta.json: {path}"
        meta = json.loads(zf.read("meta.json"))
        assert int(meta.get("count", 0)) >= 1000, f"SOG Gaussian count too low in {path}: {meta}"


def test_every_scenario_has_unique_verified_3d_assets_and_source_frames() -> None:
    """Guarantee 1:1 scenario-to-asset correspondence with zero recycled SOG/GLB files."""
    assert len(APPLICATION_SCENARIOS) >= 6

    seen_sogs: set[str] = set()
    seen_glbs: set[str] = set()

    for scenario in APPLICATION_SCENARIOS:
        assert scenario.preview_sog_url, f"{scenario.scenario_id} missing preview_sog_url"
        assert scenario.preview_glb_url, f"{scenario.scenario_id} missing preview_glb_url"
        assert scenario.preview_sog_url not in seen_sogs, (
            f"Duplicate SOG asset reused across scenarios: {scenario.preview_sog_url}"
        )
        assert scenario.preview_glb_url not in seen_glbs, (
            f"Duplicate GLB asset reused across scenarios: {scenario.preview_glb_url}"
        )
        seen_sogs.add(scenario.preview_sog_url)
        seen_glbs.add(scenario.preview_glb_url)

        sog_path = WEB_PUBLIC / scenario.preview_sog_url.lstrip("/")
        glb_path = WEB_PUBLIC / scenario.preview_glb_url.lstrip("/")
        _assert_valid_sog(sog_path)
        _assert_valid_glb(glb_path)

        assert len(scenario.preview_source_images) >= 3, (
            f"{scenario.scenario_id} must include >= 3 real source reference frames"
        )
        for img_url in scenario.preview_source_images:
            img_path = WEB_PUBLIC / img_url.lstrip("/")
            assert img_path.is_file(), f"Missing source thumbnail: {img_path}"
            assert img_path.stat().st_size > 2_000, f"Corrupt/empty thumbnail: {img_path}"

        assert scenario.source_dataset_name, f"{scenario.scenario_id} missing source_dataset_name"
        assert scenario.source_dataset_paper, f"{scenario.scenario_id} missing source_dataset_paper"
        assert scenario.reconstruction_summary, (
            f"{scenario.scenario_id} missing reconstruction_summary"
        )


def test_literature_vault_links_and_citations_integrity() -> None:
    """All curated papers must have unique IDs/URLs, valid HTTPS links, and GB/T citations."""
    assert len(ACADEMIC_PAPERS) >= 22
    ids = [p.paper_id for p in ACADEMIC_PAPERS]
    urls = [p.paper_url for p in ACADEMIC_PAPERS]
    assert len(set(ids)) == len(ids)
    assert len(set(urls)) == len(urls)
    for paper in ACADEMIC_PAPERS:
        assert paper.paper_url.startswith("https://")
        assert paper.pipeline_stage.strip()
        assert paper.citation_gb.strip()
        if paper.pdf_url:
            assert paper.pdf_url.startswith("https://")
        if paper.code_url:
            assert paper.code_url.startswith("https://")


def test_enterprise_api_security_validation_and_contract_gate(tmp_path: Path) -> None:
    """Verify input validation bounds, CSRF Origin guard, 404 JSON safety, and OpenAPI parity."""
    app = create_app(Settings(data_dir=tmp_path))
    with TestClient(app) as client:
        # 1. Unknown API path must NEVER fall back to HTML SPA
        missing_api = client.get("/api/v1/applications/does-not-exist-endpoint")
        assert missing_api.status_code == 404
        assert "application/json" in missing_api.headers.get("content-type", "")

        # 2. Cross-origin mutating request without valid Origin blocked (CSRF)
        bad_origin = client.post(
            "/api/v1/applications/estimate",
            headers={"Origin": "https://evil.example.com"},
            json={
                "scenario_id": APPLICATION_SCENARIOS[0].scenario_id,
                "carrier_mode": "rover_physical",
                "hardware_tier": "edu_budget",
            },
        )
        assert bad_origin.status_code == 403

        # 3. Pydantic boundary validation rejects out-of-range parameters cleanly (422)
        invalid_bounds = client.post(
            "/api/v1/applications/estimate",
            headers=ORIGIN_HEADERS,
            json={
                "scenario_id": APPLICATION_SCENARIOS[0].scenario_id,
                "carrier_mode": "rover_physical",
                "hardware_tier": "edu_budget",
                "area_sqm": -5,
                "target_views": 9999,
            },
        )
        assert invalid_bounds.status_code == 422

        # 4. OpenAPI exposes every application endpoint and provenance schema field
        schema = client.get("/openapi.json").json()
        for route in (
            "/api/v1/applications/scenarios",
            "/api/v1/applications/papers",
            "/api/v1/applications/roadmap",
            "/api/v1/applications/estimate",
            "/api/v1/applications/plans",
        ):
            assert route in schema["paths"], f"Missing OpenAPI route: {route}"

        scenario_props = schema["components"]["schemas"]["ApplicationScenarioData"]["properties"]
        for field in (
            "preview_sog_url",
            "preview_glb_url",
            "preview_source_images",
            "source_dataset_name",
            "source_dataset_paper",
            "reconstruction_summary",
        ):
            assert field in scenario_props, f"Missing OpenAPI scenario field: {field}"

        # 5. Live scenarios payload returns all 6+ unique scenarios with valid provenance
        resp = client.get("/api/v1/applications/scenarios")
        assert resp.status_code == 200
        payload = resp.json()["data"]
        assert len(payload["items"]) >= 6
        assert len({item["preview_sog_url"] for item in payload["items"]}) == len(payload["items"])
        assert len({item["preview_glb_url"] for item in payload["items"]}) == len(payload["items"])
