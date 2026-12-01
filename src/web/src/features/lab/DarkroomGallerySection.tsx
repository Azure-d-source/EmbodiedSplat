import { useMemo, useState } from 'react'
import { Eye, Grid, Layers, Search } from 'lucide-react'
import {
  parseComparisonFilename,
  type DeltaRow,
  type LightboxPayload,
  type SummaryRow,
} from './types'

interface DarkroomGallerySectionProps {
  comparisons: string[]
  rows: SummaryRow[]
  deltas: DeltaRow[]
  onOpenLightbox: (payload: LightboxPayload, list?: LightboxPayload[]) => void
}

export function DarkroomGallerySection({
  comparisons,
  rows,
  deltas,
  onOpenLightbox,
}: DarkroomGallerySectionProps) {
  const [shotScene, setShotScene] = useState<string>('all')
  const [shotProfile, setShotProfile] = useState<string>('all')
  const [shotProtocol, setShotProtocol] = useState<string>('all')
  const [showAll, setShowAll] = useState(false)

  const parsedPlates = useMemo(() => {
    return comparisons.map((fname) => {
      const meta = parseComparisonFilename(fname)
      // Cross-reference real quantitative rows for this exact (scene, profile, protocol)
      const matchedRows = rows.filter(
        (r) => r.scene === meta.scene && r.profile === meta.profile && r.protocol === meta.protocol,
      )
      const dnRow =
        matchedRows.find((r) => r.method === 'dn') ??
        matchedRows.find((r) => r.method === 'dn-depth') ??
        matchedRows[0]
      const baseRow = matchedRows.find((r) => r.method === '3dgs')
      const matchedDelta = deltas.find(
        (d) =>
          d.scene === meta.scene &&
          d.protocol === meta.protocol &&
          d.baseline === `${meta.profile}/3dgs` &&
          d.candidate === `${meta.profile}/dn`,
      )
      return {
        fname,
        src: `/lab-data/${fname}`,
        ...meta,
        dnPsnr: dnRow ? dnRow.psnr_db : null,
        dnZmae: dnRow ? dnRow.z_mae_m : null,
        baseZmae: baseRow ? baseRow.z_mae_m : null,
        deltaPsnr: matchedDelta ? matchedDelta.delta_psnr_db : null,
        deltaZmae: matchedDelta ? matchedDelta.delta_z_mae_m : null,
      }
    })
  }, [comparisons, rows, deltas])

  const scenes = useMemo(() => Array.from(new Set(parsedPlates.map((p) => p.scene))).sort(), [parsedPlates])
  const profiles = useMemo(() => Array.from(new Set(parsedPlates.map((p) => p.profile))).sort(), [parsedPlates])

  const filteredPlates = useMemo(() => {
    return parsedPlates.filter((p) => {
      if (shotScene !== 'all' && p.scene !== shotScene) return false
      if (shotProfile !== 'all' && p.profile !== shotProfile) return false
      if (shotProtocol !== 'all' && p.protocol !== shotProtocol) return false
      return true
    })
  }, [parsedPlates, shotScene, shotProfile, shotProtocol])

  const visiblePlates = showAll ? filteredPlates : filteredPlates.slice(0, 18)

  const buildLightboxList = (): LightboxPayload[] =>
    filteredPlates.map((p, idx) => ({
      src: p.src,
      caption: `${p.scene} · ${p.profile} · ${p.protocol === 'cross' ? 'Cross-Height 跨高度' : 'Same-Height 同高度'}`,
      subtitle: `ROUND-1 H200 QUALITATIVE PLATE · ${p.fname}`,
      plateIndex: idx,
      metrics: [
        ...(p.dnPsnr !== null ? [{ label: 'DN PSNR', value: `${p.dnPsnr.toFixed(2)} dB`, tone: 'accent' as const }] : []),
        ...(p.dnZmae !== null ? [{ label: 'DN Z-MAE', value: `${(p.dnZmae * 100).toFixed(1)} cm`, tone: 'good' as const }] : []),
        ...(p.deltaZmae !== null
          ? [
              {
                label: 'ΔZ-MAE (vs 3DGS)',
                value: `${p.deltaZmae <= 0 ? '' : '+'}${(p.deltaZmae * 100).toFixed(1)} cm`,
                tone: p.deltaZmae <= 0 ? ('good' as const) : ('warn' as const),
              },
            ]
          : []),
        ...(p.deltaPsnr !== null
          ? [
              {
                label: 'ΔPSNR',
                value: `${p.deltaPsnr >= 0 ? '+' : ''}${p.deltaPsnr.toFixed(2)} dB`,
                tone: p.deltaPsnr >= 0 ? ('good' as const) : ('warn' as const),
              },
            ]
          : []),
      ],
    }))

  return (
    <section className="lb-card space-y-6">
      <div className="lb-sec-head">
        <div>
          <span className="lb-kicker">CABIN 03 · QUALITATIVE DARKROOM &amp; PAPER PLATES</span>
          <h2 className="mt-1.5">论文母版与 54 组定性渲染暗室画廊</h2>
          <p>
            每一张定性对比板均已自动挂载对应切片的实测 PSNR / Z-MAE 增量数据；点击任意图版进入暗室检视器，开启 <b>2.5× 光学放大镜（Loupe）</b> 细查墙角漂浮伪影与薄边保真差异。
          </p>
        </div>
        <div className="inline-flex items-center gap-2 at-mono text-[11px] px-3 py-1.5 rounded-full bg-[var(--lb-accent-soft)] text-[var(--lb-accent)] font-semibold">
          <Search className="w-3.5 h-3.5" /> 支持 2.5× 光学放大镜 + ←/→ 连续翻阅
        </div>
      </div>

      {/* Master Paper Plates */}
      <div className="grid gap-5 md:grid-cols-2">
        <figure
          className="lb-shot"
          onClick={() =>
            onOpenLightbox({
              src: '/lab-data/fig01_quantitative.webp',
              caption: '论文级定量总览图 · Fig 01 Quantitative Summary Matrix',
              subtitle: 'PUBLICATION MASTER PLATE 01 · H200 ROUND-1 EMPIRICAL SUMMARY',
            })
          }
        >
          <div className="lb-shot__img bg-white p-2">
            <img
              src="/lab-data/fig01_quantitative.webp"
              alt="Fig 01 Quantitative"
              style={{ aspectRatio: '16/9', objectFit: 'contain' }}
            />
          </div>
          <figcaption className="lb-shot__meta">
            <div className="flex items-center justify-between">
              <span className="at-mono text-[10.5px] font-semibold text-[var(--lb-accent)]">
                PAPER PLATE 01 · QUANTITATIVE MATRIX
              </span>
              <span className="inline-flex items-center gap-1 at-mono text-[10px] text-[var(--lb-mute)]">
                <Eye className="w-3 h-3" /> 放大精读
              </span>
            </div>
            <div className="text-xs text-[var(--lb-sub)]">
              跨 10 真实房间与 2 双高度仿真场景的系统定量分布总览（含 PSNR / SSIM / Z-MAE 与方法对比）。
            </div>
          </figcaption>
        </figure>

        <figure
          className="lb-shot"
          onClick={() =>
            onOpenLightbox({
              src: '/lab-data/fig02_qualitative.webp',
              caption: '论文级定性对比图 · Fig 02 Qualitative Rendering Comparison',
              subtitle: 'PUBLICATION MASTER PLATE 02 · EDGE & DEPTH ARTIFACT COMPARISON',
            })
          }
        >
          <div className="lb-shot__img bg-white p-2">
            <img
              src="/lab-data/fig02_qualitative.webp"
              alt="Fig 02 Qualitative"
              style={{ aspectRatio: '16/9', objectFit: 'contain' }}
            />
          </div>
          <figcaption className="lb-shot__meta">
            <div className="flex items-center justify-between">
              <span className="at-mono text-[10.5px] font-semibold text-[var(--lb-teal)]">
                PAPER PLATE 02 · QUALITATIVE COMPARISON
              </span>
              <span className="inline-flex items-center gap-1 at-mono text-[10px] text-[var(--lb-mute)]">
                <Eye className="w-3 h-3" /> 放大精读
              </span>
            </div>
            <div className="text-xs text-[var(--lb-sub)]">
              GT / 3DGS / Splatfacto / DN-Splatter 留出视角定性拼版，聚焦薄边拉丝抑制与跨高度几何连续性。
            </div>
          </figcaption>
        </figure>
      </div>

      {/* Multi-Facet Filter Bar for 54 Plates */}
      <div className="rounded-2xl border border-[var(--lb-line)] bg-[var(--lb-bg)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 at-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--lb-mute)]">
              <Layers className="w-3 h-3" /> 场景 SCENE
            </span>
            <div className="lb-seg">
              <button type="button" className={shotScene === 'all' ? 'on' : ''} onClick={() => setShotScene('all')}>
                全部 ({comparisons.length})
              </button>
              {scenes.map((sc) => (
                <button key={sc} type="button" className={shotScene === sc ? 'on' : ''} onClick={() => setShotScene(sc)}>
                  {sc}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--lb-line)]">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="at-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--lb-mute)]">
                PROFILE
              </span>
              <div className="lb-seg">
                <button type="button" className={shotProfile === 'all' ? 'on' : ''} onClick={() => setShotProfile('all')}>
                  全部
                </button>
                {profiles.map((pf) => (
                  <button key={pf} type="button" className={shotProfile === pf ? 'on' : ''} onClick={() => setShotProfile(pf)}>
                    {pf}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="at-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--lb-mute)]">
                PROTOCOL
              </span>
              <div className="lb-seg">
                {[
                  { id: 'all', label: '全部' },
                  { id: 'same', label: 'Same-Height' },
                  { id: 'cross', label: 'Cross-Height' },
                ].map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    className={shotProtocol === pr.id ? 'on' : ''}
                    onClick={() => setShotProtocol(pr.id)}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <span className="at-mono text-[11px] text-[var(--lb-sub)]">
            已筛选 <b className="text-[var(--lb-accent)]">{filteredPlates.length}</b> / {comparisons.length} 组图版
          </span>
        </div>
      </div>

      {/* Data-Enriched Plate Cards */}
      <div className="lb-gallery">
        {visiblePlates.map((p, idx) => (
          <figure
            key={p.fname}
            className="lb-shot"
            onClick={() => {
              const list = buildLightboxList()
              onOpenLightbox(list[idx], list)
            }}
          >
            <div className="lb-shot__img">
              <img src={p.src} alt={`${p.scene} ${p.profile} ${p.protocol}`} loading="lazy" />
              <span className="absolute top-2 left-2 rounded-md bg-slate-950/80 px-2 py-0.5 at-mono text-[9.5px] font-semibold text-sky-200 backdrop-blur-xs">
                {p.profile} · {p.protocol}
              </span>
              {p.deltaZmae !== null && (
                <span
                  className={`absolute top-2 right-2 rounded-md px-2 py-0.5 at-mono text-[9.5px] font-bold backdrop-blur-xs ${
                    p.deltaZmae <= 0
                      ? 'bg-teal-950/85 text-teal-300 border border-teal-400/40'
                      : 'bg-orange-950/85 text-orange-300 border border-orange-400/40'
                  }`}
                >
                  ΔZ {p.deltaZmae <= 0 ? '' : '+'}
                  {(p.deltaZmae * 100).toFixed(1)} cm
                </span>
              )}
            </div>
            <figcaption className="lb-shot__meta">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[13px] text-[var(--lb-ink)] truncate">{p.scene}</span>
                <span className="at-mono text-[10px] text-[var(--lb-accent)] shrink-0">LOUPE ZOOM</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 at-mono text-[10.5px] text-[var(--lb-mute)]">
                {p.dnPsnr !== null && (
                  <span>
                    PSNR <b className="text-[var(--lb-ink)]">{p.dnPsnr.toFixed(2)}</b> dB
                  </span>
                )}
                {p.dnZmae !== null && (
                  <span>
                    Z-MAE <b className="text-[var(--lb-teal)]">{(p.dnZmae * 100).toFixed(1)} cm</b>
                  </span>
                )}
                {p.deltaPsnr !== null && (
                  <span style={{ color: p.deltaPsnr >= 0 ? 'var(--lb-teal)' : 'var(--lb-coral)' }}>
                    Δ{p.deltaPsnr >= 0 ? '+' : ''}
                    {p.deltaPsnr.toFixed(2)} dB
                  </span>
                )}
              </div>
            </figcaption>
          </figure>
        ))}
      </div>

      {filteredPlates.length > 18 && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            className="lb-btn"
            onClick={() => setShowAll((s) => !s)}
          >
            <Grid className="w-3.5 h-3.5" />
            {showAll
              ? '收起至前 18 组精选图版'
              : `展开全部 ${filteredPlates.length} 组定性对比图版（剩余 ${filteredPlates.length - 18} 组）`}
          </button>
        </div>
      )}
    </section>
  )
}
