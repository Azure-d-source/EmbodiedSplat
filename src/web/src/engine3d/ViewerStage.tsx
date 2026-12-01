import { Suspense, lazy } from 'react'
import type { RefObject } from 'react'
import type { NBVStep } from '../services/api/client'
import type {
  CarrierKind,
  HoveredAssetPose,
  OcclusionMode,
  SimCameraView,
  SimExhibitPreset,
  SimLightingPreset,
  SimPoseState,
  ViewportMode,
} from '../stores/useStudioStore'
import SuperSplatFrame from './SuperSplatFrame'
import type {
  RulerMeasurement,
  SimLiveTelemetry,
  SpecimenLoadStatus,
  VirtualCameraHandle,
  VoxelCoverageReport,
} from './VirtualCameraCanvas'

const PointCloudViewer = lazy(() => import('./PointCloudViewer'))
const VirtualCameraCanvas = lazy(() => import('./VirtualCameraCanvas'))

interface ViewerStageProps {
  mode: ViewportMode
  carrier: CarrierKind
  simPose: SimPoseState
  nbvSteps?: NBVStep[]
  activeNbvStepIndex?: number
  customRobotGlbUrl?: string | null
  exhibitPreset?: SimExhibitPreset
  lightingPreset?: SimLightingPreset
  cameraView?: SimCameraView
  pipVisible?: boolean
  showGrid?: boolean
  showFrustum?: boolean
  showTrajectory?: boolean
  showVoxels?: boolean
  occlusionMode?: OcclusionMode
  cameraFov?: number
  rulerActive?: boolean
  flythroughPlaying?: boolean
  hoveredAssetPose?: HoveredAssetPose | null
  pipCanvasRef?: RefObject<HTMLCanvasElement | null>
  onSelectNbvStep?: (index: number) => void
  onTelemetry?: (telemetry: SimLiveTelemetry) => void
  onVoxelReport?: (report: VoxelCoverageReport) => void
  onRulerMeasurement?: (measurement: RulerMeasurement | null) => void
  onSpecimenStatus?: (status: SpecimenLoadStatus) => void
  cameraRef?: RefObject<VirtualCameraHandle | null>
  pointCloudUrl?: string | null
  splatUrls?: string[]
  splatPosterUrl?: string
  lightBg?: boolean
}

export function ViewerStage({
  mode,
  carrier,
  simPose,
  nbvSteps,
  activeNbvStepIndex,
  customRobotGlbUrl,
  exhibitPreset,
  lightingPreset,
  cameraView,
  pipVisible,
  showGrid,
  showFrustum,
  showTrajectory,
  showVoxels,
  occlusionMode,
  cameraFov,
  rulerActive,
  flythroughPlaying,
  hoveredAssetPose,
  pipCanvasRef,
  onSelectNbvStep,
  onTelemetry,
  onVoxelReport,
  onRulerMeasurement,
  onSpecimenStatus,
  cameraRef,
  pointCloudUrl,
  splatUrls = [],
  splatPosterUrl,
  lightBg = false,
}: ViewerStageProps) {
  if (mode === 'point_cloud') {
    if (!pointCloudUrl) {
      return (
        <div className="viewport-grid-bg flex h-full min-h-[360px] flex-col items-center justify-center gap-3 px-6 text-center">
          <span className="rounded-full border border-white/15 bg-black/50 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[#8fd3ff]">
            POINT CLOUD VIEWPORT · STANDBY
          </span>
          <p className="max-w-md text-xs leading-relaxed text-slate-300">
            当前批次尚无已完成的点云 GLB 产物；可在右侧「③ 引擎重建」提交点云融合，或点击「一键实时演练预览」即刻检视高精度点云。
          </p>
        </div>
      )
    }
    return (
      <Suspense
        fallback={
          <div className="viewport-grid-bg flex h-full min-h-[360px] items-center justify-center font-mono text-xs tracking-widest text-slate-300">
            INITIALIZING POINT CLOUD ENGINE…
          </div>
        }
      >
        <PointCloudViewer key={pointCloudUrl} url={pointCloudUrl} defaultLightBg={lightBg} />
      </Suspense>
    )
  }

  if (mode === 'splat') {
    if (splatUrls.length === 0) {
      return (
        <div className="viewport-grid-bg flex h-full min-h-[360px] flex-col items-center justify-center gap-3 px-6 text-center">
          <span className="rounded-full border border-white/15 bg-black/50 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[#ff8c57]">
            3DGS / SOG VIEWPORT · STANDBY
          </span>
          <p className="max-w-md text-xs leading-relaxed text-slate-300">
            当前批次尚无已生成的 3DGS (SOG/PLY) 产物；可在右侧「③ 引擎重建」启动高斯训练，或使用「实时演练预览」装载 H200 / 自建实景 3DGS。
          </p>
        </div>
      )
    }
    return <SuperSplatFrame key={splatUrls.join('\n')} urls={splatUrls} posterUrl={splatPosterUrl} lightBg={lightBg} />
  }

  return (
    <Suspense
      fallback={
        <div className="viewport-grid-bg flex h-full min-h-[360px] items-center justify-center font-mono text-xs tracking-widest text-slate-300">
          BOOTING OPTICAL SIMULATION STAGE…
        </div>
      }
    >
      <VirtualCameraCanvas
        ref={cameraRef}
        carrier={carrier}
        simPose={simPose}
        nbvSteps={nbvSteps}
        activeNbvStepIndex={activeNbvStepIndex}
        customRobotGlbUrl={customRobotGlbUrl}
        exhibitPreset={exhibitPreset}
        lightingPreset={lightingPreset}
        cameraView={cameraView}
        pipVisible={pipVisible}
        showGrid={showGrid}
        showFrustum={showFrustum}
        showTrajectory={showTrajectory}
        showVoxels={showVoxels}
        occlusionMode={occlusionMode}
        cameraFov={cameraFov}
        rulerActive={rulerActive}
        flythroughPlaying={flythroughPlaying}
        hoveredAssetPose={hoveredAssetPose}
        pipCanvasRef={pipCanvasRef}
        onSelectNbvStep={onSelectNbvStep}
        onTelemetry={onTelemetry}
        onVoxelReport={onVoxelReport}
        onRulerMeasurement={onRulerMeasurement}
        onSpecimenStatus={onSpecimenStatus}
      />
    </Suspense>
  )
}
