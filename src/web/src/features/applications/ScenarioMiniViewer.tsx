import { lazy, Suspense, useEffect, useState } from 'react'
import { Box, CheckCircle2, ExternalLink, Eye, Images, Layers, Sparkles, X } from 'lucide-react'
import SuperSplatFrame from '../../engine3d/SuperSplatFrame'
import { useStudioStore } from '../../stores/useStudioStore'

const PointCloudViewer = lazy(() => import('../../engine3d/PointCloudViewer'))

interface ScenarioMiniViewerProps {
  scenarioId: string
  scenarioTitle: string
  sogUrl: string | null
  glbUrl: string | null
  sourceImages?: string[]
  datasetName?: string
  datasetPaper?: string
  datasetUrl?: string | null
  reconstructionSummary?: string
}

export function ScenarioMiniViewer({
  scenarioId,
  scenarioTitle,
  sogUrl,
  glbUrl,
  sourceImages = [],
  datasetName,
  datasetPaper,
  datasetUrl,
  reconstructionSummary,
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
      className="rounded-2xl border p-4 space-y-3.5"
      style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line-strong)' }}
      aria-label="场景内嵌真三维实景预览"
    >
      {/* Header bar: Provenance + Viewer Toggle Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="ap-badge ap-badge--hybrid">
            <Sparkles className="h-3 w-3" />
            SE-DGS v1.5 × DA3 (ICLR 2026)
          </span>
          <span className="text-xs font-semibold" style={{ color: 'var(--ap-ink)' }}>
            {datasetName || scenarioTitle}
          </span>
          <span className="ap-badge ap-badge--physical">
            <CheckCircle2 className="h-3 w-3" />
            原图 · 点云 · 3DGS 一一对应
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
              DA3-BASE (ICLR 2026) 点云 (GLB)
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

      {/* Real Public Dataset Provenance & Model Trial Telemetry */}
      {(datasetPaper || reconstructionSummary) && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs"
          style={{ borderColor: 'var(--ap-line)', background: 'var(--ap-surface)' }}
        >
          <div className="space-y-0.5">
            {datasetPaper && (
              <div style={{ color: 'var(--ap-sub)' }}>
                公开基准来源：<strong style={{ color: 'var(--ap-ink)' }}>{datasetPaper}</strong>
              </div>
            )}
            {reconstructionSummary && (
              <div className="font-mono text-[11px]" style={{ color: 'var(--ap-accent)' }}>
                平台管线实测：{reconstructionSummary}
              </div>
            )}
          </div>
          {datasetUrl && (
            <a
              href={datasetUrl}
              target="_blank"
              rel="noreferrer"
              className="ap-pill text-[11px] py-1 px-2.5 shrink-0"
            >
              公开源数据
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {/* 3 Real Source Multi-View Input Photos Strip */}
      {sourceImages.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--ap-mute)' }}>
            <Images className="h-3.5 w-3.5" style={{ color: 'var(--ap-accent)' }} />
            <span>本场景真实输入多视角原图采样（依托公开/实采输入，经 DA3-BASE [ICLR 2026] 点云先验 + 自研 SE-DGS v1.5 [B1 SE-Gate 三态路由 + DMOS] 在 RTX 4060 实测复现）</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {sourceImages.slice(0, 3).map((src, idx) => (
              <figure
                key={src}
                className="relative overflow-hidden rounded-xl border m-0"
                style={{
                  borderColor: 'var(--ap-line)',
                  background: 'var(--ap-bg-2)',
                  aspectRatio: '16 / 10',
                }}
              >
                <img
                  src={`${src}?v=20261208-3`}
                  alt={`${scenarioTitle} 真实多视角输入帧 0${idx + 1}`}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
                <figcaption
                  className="absolute bottom-1.5 left-1.5 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                  style={{
                    background: 'rgba(15, 23, 42, 0.72)',
                    color: '#f8fafc',
                    backdropFilter: 'blur(6px)',
                  }}
                >
                  VIEW 0{idx + 1}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}

      {/* Interactive 3D Canvas (On-Demand Lazy Loaded) */}
      {activeMode === 'closed' ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 text-xs"
          style={{ borderColor: 'var(--ap-line-strong)', background: 'var(--ap-surface-soft)' }}
        >
          <div className="flex items-center gap-2.5" style={{ color: 'var(--ap-sub)' }}>
            <Box className="h-4 w-4 shrink-0" style={{ color: 'var(--ap-accent)' }} />
            <span>
              上方输入原图已在本机 RTX 4060 通过 DA3-BASE (ICLR 2026) 点云先验与自研 SE-DGS v1.5 管线实测重建，点击右上角按钮即可交互检视 3DGS 场景与点云。
            </span>
          </div>
        </div>
      ) : (
        <div
          className="relative overflow-hidden rounded-xl border"
          style={{
            height: '400px',
            borderColor: 'var(--ap-line-strong)',
            background: useLightBg ? '#e8f1fc' : '#081020',
          }}
        >
          {activeMode === 'sog' && sogUrl ? (
            <SuperSplatFrame
              urls={[`${sogUrl}?v=20261208-3`]}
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
