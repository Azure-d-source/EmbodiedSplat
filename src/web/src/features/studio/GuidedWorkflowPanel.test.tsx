import { describe, expect, it } from 'vitest'
import {
  elevationForStep,
  filterReconstructionRecipes,
  postureForStep,
  telemetryBarPct,
} from './GuidedWorkflowPanel'
import { postureForStep as simPanelPostureForStep } from './SimNBVPanel'
import type { NBVStep, RecipeItem } from '../../services/api/client'

function makeStep(posture: string, height_m = 0.36, radius_m = 0.79): NBVStep {
  return {
    step: 1,
    chosen_pose: {
      pose_id: `rover_${posture}_000.0`,
      carrier: 'rover',
      azimuth_deg: 0,
      height_m,
      radius_m,
      posture,
      joints: [0, height_m, -0.2],
    },
    action: '桅杆原地抬升俯拍',
    step_motion_cost: 0.25,
    cumulative_motion_cost: 0.25,
    sfm_overlap_ratio: 0.45,
    surface_recall: 0.72,
    badge_recall: 0.9,
    top_recall: 0.44,
    observed_voxels: 1200,
  }
}

function makeRecipe(recipe_id: string, job_kind: string, engine_key: string, min_vram_gb: number): RecipeItem {
  return {
    recipe_id,
    job_kind,
    name: recipe_id,
    version: '1.0.0',
    engine_key,
    min_vram_gb,
    default_params: {},
    description: '',
    is_active: true,
    created_at: '2026-12-01T00:00:00Z',
  }
}

describe('GuidedWorkflowPanel & SimNBVPanel kinematics helpers', () => {
  it('maps rover and arm postures consistently including legacy lift alias', () => {
    expect(postureForStep(makeStep('low', 0.18))).toBe('low')
    expect(postureForStep(makeStep('raised', 0.36))).toBe('raised')
    expect(postureForStep(makeStep('lift', 0.36))).toBe('raised')
    expect(postureForStep(makeStep('mid', 0.36))).toBe('mid')
    expect(postureForStep(makeStep('overhead', 0.56))).toBe('overhead')

    expect(simPanelPostureForStep(makeStep('raised', 0.36))).toBe('raised')
    expect(simPanelPostureForStep(makeStep('lift', 0.36))).toBe('raised')
  })

  it('clamps step elevation into studio camera bounds', () => {
    expect(elevationForStep(makeStep('low', 0.18, 0.79))).toBe(6)
    expect(elevationForStep(makeStep('raised', 0.36, 0.79))).toBeGreaterThanOrEqual(12)
    expect(elevationForStep(makeStep('overhead', 0.56, 0.45))).toBeLessThanOrEqual(55)
  })

  it('filters reconstruction recipes without truncating splat 3DGS engines', () => {
    const all = [
      makeRecipe('da3-purify-edge-v1', 'da3_purify', 'da3_purify_sim3', 2),
      makeRecipe('render-eval-v1', 'evaluate', 'render_evaluator', 0),
      makeRecipe('embodied-nbv-v1', 'nbv_plan', 'embodied_nbv', 0),
      makeRecipe('mock-point-cloud-v1', 'point_cloud', 'mock_pipeline', 0),
      makeRecipe('da3-point-cloud-v1', 'point_cloud', 'da3_pointcloud', 4),
      makeRecipe('mock-splat-v1', 'splat', 'mock_pipeline', 0),
      makeRecipe('brush-3dgs-local-v1', 'splat', 'brush_3dgs', 6),
      makeRecipe('edge-aware-3dgs-r2', 'splat', 'cloud_round2_3dgs', 24),
      makeRecipe('prebuilt-cloud-import', 'splat', 'prebuilt_import', 0),
    ]
    const filtered = filterReconstructionRecipes(all)
    const ids = filtered.map((r) => r.recipe_id)
    expect(ids).toEqual([
      'mock-point-cloud-v1',
      'da3-point-cloud-v1',
      'da3-purify-edge-v1',
      'mock-splat-v1',
      'brush-3dgs-local-v1',
      'edge-aware-3dgs-r2',
    ])
    expect(ids).not.toContain('render-eval-v1')
    expect(ids).not.toContain('embodied-nbv-v1')
    expect(ids).not.toContain('prebuilt-cloud-import')
  })

  it('normalizes rover telemetry channels by physical units instead of joint angle bounds', () => {
    // MAST height (index 2) is in cm [18..42]
    expect(telemetryBarPct('rover', 2, 18)).toBe(8)
    expect(telemetryBarPct('rover', 2, 42)).toBe(100)
    // Wheel speed (index 3) is in cm/s [0..120]
    expect(telemetryBarPct('rover', 3, 60)).toBeCloseTo(50, 1)
    // Arm joint (index 0) is [-180..180]
    expect(telemetryBarPct('arm', 0, 0)).toBeCloseTo(50, 1)
  })
})
