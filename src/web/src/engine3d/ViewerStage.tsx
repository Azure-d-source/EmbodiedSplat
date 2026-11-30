import { Suspense, lazy } from 'react'
import type { RefObject } from 'react'
import type { NBVStep } from '../services/api/client'
import type { CarrierKind, SimPoseState, ViewportMode } from '../stores/useStudioStore'
import SuperSplatFrame from './SuperSplatFrame'
import type { VirtualCameraHandle } from './VirtualCameraCanvas'

const PointCloudViewer = lazy(() => import('./PointCloudViewer'))
const VirtualCameraCanvas = lazy(() => import('./VirtualCameraCanvas'))

interface ViewerStageProps {
  mode: ViewportMode
  carrier: CarrierKind
  simPose: SimPoseState
  nbvSteps?: NBVStep[]
  activeNbvStepIndex?: number
  customRobotGlbUrl?: string | null
  cameraRef?: RefObject<VirtualCameraHandle | null>
  pointCloudUrl?: string | null
  splatUrls?: string[]
}

export function ViewerStage({
  mode,
  carrier,
  simPose,
  nbvSteps,
  activeNbvStepIndex,
  customRobotGlbUrl,
  cameraRef,
  pointCloudUrl,
  splatUrls = [],
}: ViewerStageProps) {
  if (mode === 'point_cloud') {
    if (!pointCloudUrl) {
      return (
        <div className="viewport-grid-bg flex h-full min-h-[340px] flex-col items-center justify-center gap-2 px-6 text-center">
          <span className="rounded-md border border-slate-700 bg-slate-900/90 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
            Point Cloud Viewport · Empty
          </span>
          <p className="max-w-md text-xs leading-relaxed text-slate-300">
            当前批次尚无已完成的点云 GLB 产物；请在右侧「批次作业」提交点云融合或导入云端产物。
          </p>
        </div>
      )
    }
    return (
      <Suspense
        fallback={
          <div className="viewport-grid-bg flex h-full min-h-[340px] items-center justify-center text-xs font-mono text-slate-300">
            正在按需初始化三维点云引擎…
          </div>
        }
      >
        <PointCloudViewer url={pointCloudUrl} />
      </Suspense>
    )
  }

  if (mode === 'splat') {
    if (splatUrls.length === 0) {
      return (
        <div className="viewport-grid-bg flex h-full min-h-[340px] flex-col items-center justify-center gap-2 px-6 text-center">
          <span className="rounded-md border border-slate-700 bg-slate-900/90 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-teal-300">
            3DGS / SOG Viewport · Empty
          </span>
          <p className="max-w-md text-xs leading-relaxed text-slate-300">
            当前批次尚无已生成的 3DGS (SOG/PLY) 产物；可在右侧提交重建作业或直接导入云端 H200 产物。
          </p>
        </div>
      )
    }
    return <SuperSplatFrame urls={splatUrls} />
  }

  return (
    <Suspense
      fallback={
        <div className="viewport-grid-bg flex h-full min-h-[340px] items-center justify-center text-xs font-mono text-slate-300">
          正在加载双载体仿真 3D 工作台…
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
      />
    </Suspense>
  )
}
