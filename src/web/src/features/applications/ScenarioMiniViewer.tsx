import { lazy, Suspense, useEffect, useState } from 'react'
import { Box, Eye, Layers, Sparkles, X } from 'lucide-react'
import SuperSplatFrame from '../../engine3d/SuperSplatFrame'
import { useStudioStore } from '../../stores/useStudioStore'

const PointCloudViewer = lazy(() => import('../../engine3d/PointCloudViewer'))

interface ScenarioMiniViewerProps {
  scenarioId: string
  scenarioTitle: string
  sogUrl: string | null
  glbUrl: string | null
}

export function ScenarioMiniViewer({
  scenarioId,
  scenarioTitle,
  sogUrl,
  glbUrl,
}: ScenarioMiniViewerProps) {
  const [activeMode, setActiveMode] = useState<'closed' | 'sog' | 'glb'>('closed')
  const applicationsTheme = useStudioStore((s) => s.applicationsTheme)
  const useLightBg = applicationsTheme !== 'obsidian'

  // Collapse active WebGL canvas cleanly when switching scenarios
  useEffect(() => {
    setActiveMode('closed')
  }, [scenarioId])

  if (!sogUrl && !glbUrl) return null

  return (
    <div
      className="rounded-2xl border p-4 space-y-3"
      style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line-strong)' }}
      aria-label="场景内嵌真三维实景预览"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="ap-badge ap-badge--hybrid">
            <Sparkles className="h-3 w-3" />
            真 3D 实景迷你预览窗
          </span>
          <span className="text-xs font-medium" style={{ color: 'var(--ap-sub)' }}>
            关联资产：{scenarioTitle}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sogUrl && (
            <button
              type="button"
              className={activeMode === 'sog' ? 'ap-btn-primary py-1.5 px-3 text-xs' : 'ap-btn-ghost py-1.5 px-3 text-xs'}
              onClick={() => setActiveMode('sog')}
            >
              <Eye className="h-3.5 w-3.5" />
              3DGS 实景漫游 (SOG)
            </button>
          )}
          {glbUrl && (
            <button
              type="button"
              className={activeMode === 'glb' ? 'ap-btn-primary py-1.5 px-3 text-xs' : 'ap-btn-ghost py-1.5 px-3 text-xs'}
              onClick={() => setActiveMode('glb')}
            >
              <Layers className="h-3.5 w-3.5" />
              保边点云检验 (GLB)
            </button>
          )}
          {activeMode !== 'closed' && (
            <button
              type="button"
              className="ap-btn-ghost py-1.5 px-2.5 text-xs"
              aria-label="收起三维预览窗"
              onClick={() => setActiveMode('closed')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {activeMode === 'closed' ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 text-xs"
          style={{ borderColor: 'var(--ap-line-strong)', background: 'var(--ap-surface-soft)' }}
        >
          <div className="flex items-center gap-2.5" style={{ color: 'var(--ap-sub)' }}>
            <Box className="h-4 w-4 shrink-0" style={{ color: 'var(--ap-accent)' }} />
            <span>
              点击右侧按钮即可在本页直接 360° 交互查看该场景对应的真实 3DGS SOG 资产或 DA3 保边三维点云（按需懒加载，零首屏开销）。
            </span>
          </div>
        </div>
      ) : (
        <div
          className="relative overflow-hidden rounded-xl border"
          style={{
            height: '380px',
            borderColor: 'var(--ap-line-strong)',
            background: useLightBg ? '#e8f1fc' : '#081020',
          }}
        >
          {activeMode === 'sog' && sogUrl ? (
            <SuperSplatFrame
              urls={[sogUrl]}
              clean
              lightBg={useLightBg}
            />
          ) : activeMode === 'glb' && glbUrl ? (
            <Suspense
              fallback={
                <div className="grid h-full place-items-center font-mono text-xs" style={{ color: 'var(--ap-accent)' }}>
                  正在按需加载 Three.js 保边点云查看器…
                </div>
              }
            >
              <PointCloudViewer url={glbUrl} defaultLightBg={useLightBg} />
            </Suspense>
          ) : null}
        </div>
      )}
    </div>
  )
}
