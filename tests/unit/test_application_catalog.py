"""Unit tests for the application scenarios, research library, roadmap, and cost estimator."""

from __future__ import annotations

import pytest

from src.backend.domain.application_catalog import (
    ACADEMIC_PAPERS,
    ALLOWED_PLAN_TRANSITIONS,
    APPLICATION_SCENARIOS,
    compute_deployment_estimate,
    get_application_roadmap,
    get_scenario_by_id,
    list_papers_filtered,
    list_scenarios_filtered,
)
from src.backend.schemas.applications import ApplicationScenarioData, DeploymentEstimateRequest


def test_scenario_catalog_integrity_and_bom_totals() -> None:
    assert len(APPLICATION_SCENARIOS) == 6
    paper_ids = {p.paper_id for p in ACADEMIC_PAPERS}

    # Rover-first ordering: first 5 are rover/real-world centered, last is virtual arm extension
    assert APPLICATION_SCENARIOS[0].carrier_mode == "rover_physical"
    assert APPLICATION_SCENARIOS[0].hardware_cost_cny == 688
    assert APPLICATION_SCENARIOS[-1].carrier_mode == "arm_virtual"

    physical_count = 0
    virtual_arm_count = 0
    for scenario in APPLICATION_SCENARIOS:
        bom_sum = sum(item.quantity * item.unit_cost_cny for item in scenario.bom_items)
        assert bom_sum == scenario.hardware_cost_cny, (
            f"BOM mismatch for {scenario.scenario_id}: {bom_sum} != {scenario.hardware_cost_cny}"
        )
        assert scenario.traditional_cost_cny > scenario.hardware_cost_cny
        assert 0.0 < scenario.cost_reduction_pct <= 100.0
        assert len(scenario.workflow_steps) >= 4
        assert len(scenario.verified_metrics) >= 3
        for related_pid in scenario.related_paper_ids:
            assert related_pid in paper_ids

        if scenario.carrier_mode == "rover_physical":
            assert scenario.physical_ready is True
            physical_count += 1
        elif scenario.carrier_mode == "arm_virtual":
            assert scenario.physical_ready is False
            assert scenario.hardware_cost_cny == 0
            virtual_arm_count += 1

    assert physical_count == 4
    assert virtual_arm_count == 1


def test_scenario_and_paper_filtering_across_three_tracks() -> None:
    paper_ids = {paper.paper_id for paper in ACADEMIC_PAPERS}
    assert len(paper_ids) == len(ACADEMIC_PAPERS)
    assert len({paper.paper_url for paper in ACADEMIC_PAPERS}) == len(paper_ids)
    rover_only = list_scenarios_filtered(carrier_mode="rover_physical")
    assert len(rover_only) == 4
    assert all(s.carrier_mode == "rover_physical" for s in rover_only)

    heritage = list_scenarios_filtered(domain="cultural_heritage")
    assert [s.scenario_id for s in heritage] == ["rover-heritage-museum"]

    assert get_scenario_by_id("arm-virtual-inspection") is not None
    assert get_scenario_by_id("non-existent-id") is None

    rover_papers = list_papers_filtered(category="rover_slam")
    core_papers = list_papers_filtered(category="core_3dgs")
    arm_papers = list_papers_filtered(category="arm_extension")
    assert len(rover_papers) >= 6 and len(core_papers) >= 6 and len(arm_papers) >= 2
    assert all(p.category == "rover_slam" for p in rover_papers)
    assert all(p.category == "core_3dgs" for p in core_papers)
    assert all(p.category == "arm_extension" for p in arm_papers)
    assert {p.paper_id for p in rover_papers + core_papers + arm_papers} == paper_ids

    da3_matches = list_papers_filtered(keyword="Depth Anything 3")
    assert [p.paper_id for p in da3_matches] == ["da3-2026"]
    assert "ICLR 2026" in da3_matches[0].venue
    assert da3_matches[0].paper_url.startswith("https://")
    assert da3_matches[0].pdf_url == "https://arxiv.org/pdf/2511.10647"
    assert da3_matches[0].code_url == "https://github.com/ByteDance-Seed/Depth-Anything-3"
    assert da3_matches[0].pipeline_stage == "03 点云几何 DA3"
    assert "Depth Anything 3" in da3_matches[0].citation_gb

    # Every paper has a pipeline stage, GB/T citation, and valid HTTPS links
    for paper in ACADEMIC_PAPERS:
        assert paper.pipeline_stage
        assert paper.citation_gb
        if paper.pdf_url is not None:
            assert paper.pdf_url.startswith("https://")
        if paper.code_url is not None:
            assert paper.code_url.startswith("https://")

    assert list_papers_filtered(keyword="no_such_paper_xyz_999") == []


def test_roadmap_contains_national_award_round2_and_cloud_domain_plan() -> None:
    roadmap = get_application_roadmap()
    assert roadmap.repo_url == "https://github.com/Azure-d-source/EmbodiedSplat"
    assert len(roadmap.achievements) == 3
    assert any("国家级" in a.title for a in roadmap.achievements)
    assert len(roadmap.milestones) == 4
    assert any(m.category == "round2_training" for m in roadmap.milestones)
    assert any(m.category == "domain_ops" for m in roadmap.milestones)


def test_estimate_physical_rover_vs_virtual_arm_and_cloud_warnings() -> None:
    rover_est = compute_deployment_estimate(
        DeploymentEstimateRequest(
            scenario_id="rover-campus-inspection",
            carrier_mode="rover_physical",
            hardware_tier="standard_rover",
            compute_mode="local_4060",
            area_sqm=36.0,
            target_views=32,
            has_panoramic_camera=True,
        )
    )
    assert rover_est.hardware_cost_cny == 988
    assert rover_est.savings_pct > 99.0
    assert rover_est.feasibility_level == "ready_now"
    assert rover_est.sfm_overlap_window == "30%–60%"
    assert rover_est.expected_psnr_db >= 22.0
    assert len(rover_est.cost_comparison) == 2

    arm_est = compute_deployment_estimate(
        DeploymentEstimateRequest(
            scenario_id="arm-virtual-inspection",
            carrier_mode="arm_virtual",
            hardware_tier="virtual_sim_only",
            compute_mode="local_4060",
            area_sqm=4.0,
            target_views=24,
            has_panoramic_camera=False,
        )
    )
    assert arm_est.hardware_cost_cny == 0
    assert arm_est.savings_pct == 100.0
    assert arm_est.feasibility_level == "sim_first"

    large_local = compute_deployment_estimate(
        DeploymentEstimateRequest(
            scenario_id="rover-confined-corridor",
            carrier_mode="rover_physical",
            hardware_tier="pro_panoramic",
            compute_mode="local_4060",
            area_sqm=120.0,
            target_views=120,
            has_panoramic_camera=True,
        )
    )
    assert large_local.feasibility_level == "cloud_recommended"
    assert any("RTX 4060" in w for w in large_local.warnings)

    low_view_est = compute_deployment_estimate(
        DeploymentEstimateRequest(
            scenario_id="rover-heritage-museum",
            carrier_mode="rover_physical",
            hardware_tier="virtual_sim_only",
            compute_mode="cloud_h200",
            area_sqm=12.0,
            target_views=12,
            has_panoramic_camera=False,
        )
    )
    assert any("低于 16 帧" in w for w in low_view_est.warnings)
    assert any("纯仿真" in w for w in low_view_est.warnings)


def test_estimate_unknown_scenario_raises_value_error() -> None:
    with pytest.raises(ValueError, match="Unknown scenario_id"):
        compute_deployment_estimate(
            DeploymentEstimateRequest(
                scenario_id="unknown-scenario",
                carrier_mode="rover_physical",
                hardware_tier="standard_rover",
            )
        )


@pytest.mark.parametrize("scenario", APPLICATION_SCENARIOS, ids=lambda scenario: scenario.code)
def test_recommended_configuration_matches_scenario_bom(scenario: ApplicationScenarioData) -> None:
    estimate = compute_deployment_estimate(
        DeploymentEstimateRequest(
            scenario_id=scenario.scenario_id,
            carrier_mode=scenario.carrier_mode,
            hardware_tier=scenario.recommended_tier,
            has_panoramic_camera=scenario.recommended_tier == "pro_panoramic",
        )
    )
    assert estimate.hardware_cost_cny == scenario.hardware_cost_cny


def test_plan_status_transition_rules() -> None:
    assert "validated" in ALLOWED_PLAN_TRANSITIONS["draft"]
    assert "deployed" not in ALLOWED_PLAN_TRANSITIONS["draft"]
    assert "draft" in ALLOWED_PLAN_TRANSITIONS["archived"]
