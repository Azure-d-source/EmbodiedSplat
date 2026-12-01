import type { AssetItem, NBVPlanData } from '../../services/api/client'
import type { VoxelCoverageReport } from '../../engine3d/VirtualCameraCanvas'

interface PoseInput {
  filePath: string
  azimuthDeg: number
  elevationDeg: number
  distanceM: number
}

/** Build a right-handed OpenGL/Nerfstudio 4x4 camera-to-world transform matrix aimed at target. */
function buildLookAtMatrix(
  eye: [number, number, number],
  target: [number, number, number],
): number[][] {
  const zx = eye[0] - target[0]
  const zy = eye[1] - target[1]
  const zz = eye[2] - target[2]
  const zLen = Math.hypot(zx, zy, zz) || 1
  const fz: [number, number, number] = [zx / zLen, zy / zLen, zz / zLen]

  // right = normalize(cross(up, fz))
  const rx = fz[2]
  const ry = 0
  const rz = -fz[0]
  const rLen = Math.hypot(rx, ry, rz) || 1
  const right: [number, number, number] = [rx / rLen, ry / rLen, rz / rLen]

  // trueUp = cross(fz, right)
  const ux = fz[1] * right[2] - fz[2] * right[1]
  const uy = fz[2] * right[0] - fz[0] * right[2]
  const uz = fz[0] * right[1] - fz[1] * right[0]

  const r4 = (v: number) => Math.round(v * 1e6) / 1e6
  return [
    [r4(right[0]), r4(ux), r4(fz[0]), r4(eye[0])],
    [r4(right[1]), r4(uy), r4(fz[1]), r4(eye[1])],
    [r4(right[2]), r4(uz), r4(fz[2]), r4(eye[2])],
    [0, 0, 0, 1],
  ]
}

export function buildNerfstudioTransformsJson(opts: {
  sceneTitle: string
  fovDeg: number
  assets: AssetItem[]
  nbvPlan: NBVPlanData | null
}) {
  const width = 1280
  const height = 800
  const fovRad = (opts.fovDeg * Math.PI) / 180
  const flY = height / (2 * Math.tan(fovRad / 2))
  const flX = flY

  const poses: PoseInput[] = []

  opts.assets.forEach((asset, idx) => {
    const raw = asset.sim_pose
    if (raw && typeof raw === 'object') {
      const az = Number(raw.azimuthDeg)
      const el = Number(raw.elevationDeg)
      const dist = Number(raw.distanceM)
      if (Number.isFinite(az) && Number.isFinite(el) && Number.isFinite(dist)) {
        poses.push({
          filePath: `images/${String(idx + 1).padStart(4, '0')}_${asset.filename}`,
          azimuthDeg: az,
          elevationDeg: el,
          distanceM: dist,
        })
      }
    }
  })

  if (poses.length === 0 && opts.nbvPlan) {
    opts.nbvPlan.steps.forEach((st, idx) => {
      const el = st.chosen_pose.height_m >= 0.45 ? 38 : st.chosen_pose.height_m >= 0.3 ? 23 : 10
      poses.push({
        filePath: `images/nbv_${String(idx + 1).padStart(4, '0')}_az${Math.round(st.chosen_pose.azimuth_deg)}.png`,
        azimuthDeg: st.chosen_pose.azimuth_deg,
        elevationDeg: el,
        distanceM: st.chosen_pose.radius_m,
      })
    })
  }

  // Fallback synthetic 8-station calibration ring if no assets or NBV yet
  if (poses.length === 0) {
    for (let i = 0; i < 8; i++) {
      poses.push({
        filePath: `images/ring_${String(i + 1).padStart(4, '0')}.png`,
        azimuthDeg: i * 45,
        elevationDeg: 24,
        distanceM: 0.85,
      })
    }
  }

  const frames = poses.map((p) => {
    const az = (p.azimuthDeg * Math.PI) / 180
    const el = (p.elevationDeg * Math.PI) / 180
    const rHoriz = p.distanceM * Math.cos(el)
    const eye: [number, number, number] = [
      rHoriz * Math.sin(az),
      Math.max(0.22, p.distanceM * Math.sin(el) + 0.16),
      rHoriz * Math.cos(az),
    ]
    return {
      file_path: p.filePath,
      azimuth_deg: Math.round(p.azimuthDeg * 10) / 10,
      elevation_deg: Math.round(p.elevationDeg * 10) / 10,
      transform_matrix: buildLookAtMatrix(eye, [0, 0.22, 0]),
    }
  })

  return {
    generator: '行视棱境 3DGS Spatial Workbench',
    scene_title: opts.sceneTitle,
    camera_model: 'OPENCV',
    w: width,
    h: height,
    fl_x: Math.round(flX * 100) / 100,
    fl_y: Math.round(flY * 100) / 100,
    cx: width / 2,
    cy: height / 2,
    camera_angle_x: Math.round(2 * Math.atan(width / (2 * flX)) * 1e5) / 1e5,
    camera_angle_y: Math.round(fovRad * 1e5) / 1e5,
    frames,
  }
}

export function triggerJsonDownload(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function buildCoverageReportJson(opts: {
  sceneTitle: string
  carrier: string
  occlusionMode: string
  voxelReport: VoxelCoverageReport | null
  nbvPlan: NBVPlanData | null
}) {
  return {
    generator: '行视棱境 3DGS Spatial Lab',
    exported_at: new Date().toISOString(),
    scene_title: opts.sceneTitle,
    carrier: opts.carrier === 'arm' ? '6-DoF Collaborative Arm' : 'STM32 Two-Wheel Balancing Rover',
    occlusion_stress_mode: opts.occlusionMode,
    voxel_coverage: opts.voxelReport,
    nbv_plan_summary: opts.nbvPlan
      ? {
          steps: opts.nbvPlan.steps.length,
          final_surface_recall: opts.nbvPlan.final_surface_recall,
          final_badge_recall: opts.nbvPlan.final_badge_recall,
          total_motion_cost: opts.nbvPlan.total_motion_cost,
        }
      : null,
  }
}
