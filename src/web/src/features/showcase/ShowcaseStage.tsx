import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { Aperture, Box, Camera, ChevronLeft, Maximize, Minimize, Orbit, ScanLine, Waypoints } from 'lucide-react'
import { ViewerStage } from '../../engine3d/ViewerStage'
import type { ShowcaseItem } from '../../services/api/client'
import { formatSourceLabel } from '../../shared/ui/SourceBadge'
import type { CarrierKind, SimPoseState, ViewportMode } from '../../stores/useStudioStore'
import { CaptureSequence } from './CaptureSequence'
import { R7, R7_POINT_CLOUD_URL, R7_POSTER_URL, R7_SPLAT_URL } from './media'

export type ShowcaseMode = ViewportMode | 'capture'

const MODES = [
  { id: 'splat', label: '3D 漫游', icon: Box },
  { id: 'capture', label: '环拍帧', icon: Camera },
  { id: 'point_cloud', label: '点云', icon: ScanLine },
  { id: 'sim', label: '双载体仿真', icon: Orbit },
] as const

const BASE_POSE: SimPoseState = {
  azimuthDeg: 38,
  elevationDeg: 12,
  distanceM: 0.85,
  posture: 'low',
  layoutKey: 'layout_a',
  exhibitX: 0,
  exhibitZ: 0,
  exhibitYawDeg: 0,
}

interface ShowcaseStageProps {
  exhibit: ShowcaseItem | null
  mode: ShowcaseMode | null
  onModeChange: (mode: ShowcaseMode) => void
  onReturnToDemo: () => void
}

export function ShowcaseStage({ exhibit, mode, onModeChange, onReturnToDemo }: ShowcaseStageProps) {
  const stage = useRef<HTMLDivElement>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [carrier, setCarrier] = useState<CarrierKind>('snake')
  const [elevated, setElevated] = useState(false)
  const isDemo = exhibit === null
  const pointCloudUrl = isDemo ? R7_POINT_CLOUD_URL : exhibit.preview_glb_url
  const splatUrl = isDemo ? R7_SPLAT_URL : exhibit.preview_sog_url
  const title = mode === 'sim' ? '双载体标定台' : exhibit?.title ?? R7.title
  const source = mode === 'sim' ? '交互仿真' : exhibit ? formatSourceLabel(exhibit.source_kind) : '项目仿真'
  const modeLabel = mode === null ? '重建预览' : MODES.find(({ id }) => id === mode)?.label
  const modes = isDemo ? MODES : MODES.filter(({ id }) => (
    (id === 'splat' && splatUrl) || (id === 'point_cloud' && pointCloudUrl)
  ))
  const simPose: SimPoseState = {
    ...BASE_POSE,
    elevationDeg: elevated ? (carrier === 'arm' ? 45 : 32) : (carrier === 'arm' ? 20 : 12),
    posture: carrier === 'arm' ? (elevated ? 'overhead' : 'mid') : (elevated ? 'raised' : 'low'),
  }

  useEffect(() => {
    function syncFullscreen() {
      setFullscreen(document.fullscreenElement === stage.current)
    }
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => document.removeEventListener('fullscreenchange', syncFullscreen)
  }, [])

  async function toggleFullscreen() {
    try {
      if (fullscreen) await document.exitFullscreen()
      else await stage.current?.requestFullscreen()
    } catch {
      // Fullscreen can be denied by the browser while the inline view remains usable.
    }
  }

  function movePreviewLight(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse') return
    const { currentTarget, clientX, clientY } = event
    const rect = currentTarget.getBoundingClientRect()
    currentTarget.style.setProperty('--light-x', `${clientX - rect.left}px`)
    currentTarget.style.setProperty('--light-y', `${clientY - rect.top}px`)
  }

  return (
    <div id="showcase-stage" className="showcase-stage" ref={stage} tabIndex={-1} aria-label="空间预览">
      <div className="showcase-stage__header">
        <div className="showcase-stage__heading">
          <span className="showcase-stage__mark"><Aperture aria-hidden="true" /></span>
          <div>
            <strong title={title}>{title}</strong>
            <span>{source}</span>
          </div>
        </div>
        <div className="showcase-stage__header-actions">
          {!isDemo && (
            <button type="button" className="showcase-icon-button" aria-label="返回 R7 展示" onClick={onReturnToDemo}>
              <ChevronLeft />
            </button>
          )}
          <span className="showcase-stage__status" role="status"><i />{modeLabel}</span>
          {document.fullscreenEnabled && (
            <button
              type="button"
              className="showcase-icon-button showcase-stage__fullscreen"
              onClick={() => void toggleFullscreen()}
              aria-label={fullscreen ? '退出全屏' : '全屏查看'}
            >
              {fullscreen ? <Minimize /> : <Maximize />}
            </button>
          )}
        </div>
      </div>

      <div className="showcase-stage__viewport">
        {mode === null ? (
          <div
            className="showcase-stage__poster"
            onPointerMove={movePreviewLight}
            onPointerLeave={(event) => {
              event.currentTarget.style.removeProperty('--light-x')
              event.currentTarget.style.removeProperty('--light-y')
            }}
          >
            <div className="showcase-stage__reticle" aria-hidden="true" />
            <img src={R7_POSTER_URL} alt="R7 环拍样件的 3DGS 重建预览" fetchPriority="high" width={601} height={516} />
            <div className="showcase-stage__poster-label">
              <ScanLine aria-hidden="true" /> 3D GAUSSIAN SPLATTING
            </div>
          </div>
        ) : mode === 'capture' ? (
          <CaptureSequence />
        ) : (
          <div className="showcase-stage__live">
            <ViewerStage
              mode={mode}
              carrier={carrier}
              simPose={simPose}
              pointCloudUrl={pointCloudUrl}
              splatUrls={splatUrl ? [splatUrl] : []}
              splatPosterUrl={isDemo ? R7_POSTER_URL : undefined}
            />
            {mode === 'sim' && (
              <div className="showcase-stage__sim-controls">
                <div className="showcase-stage__segments" role="group" aria-label="仿真载体">
                  <button type="button" aria-pressed={carrier === 'snake'} onClick={() => setCarrier('snake')}>
                    仿生蛇形
                  </button>
                  <button type="button" aria-pressed={carrier === 'arm'} onClick={() => setCarrier('arm')}>
                    6-DoF 机械臂
                  </button>
                </div>
                <button
                  type="button"
                  className="showcase-stage__raise"
                  aria-pressed={elevated}
                  onClick={() => setElevated(!elevated)}
                >
                  <Waypoints aria-hidden="true" /> 抬高机位
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="showcase-stage__modes" role="group" aria-label="预览方式">
        {modes.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            data-preview={mode === null && id === 'splat' ? true : undefined}
            className="showcase-stage__mode"
            onClick={() => onModeChange(id)}
          >
            <Icon aria-hidden="true" />{label}
          </button>
        ))}
      </div>
    </div>
  )
}
