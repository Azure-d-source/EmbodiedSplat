import { useEffect, useMemo } from 'react'
import { ArrowUpRight, Box, Cpu, Eye, Layers, Sparkles, X } from 'lucide-react'
import {
  METHOD_COLORS,
  METHOD_LABELS,
  SCENE_TO_VAULT_ASSET,
  parseComparisonFilename,
  type DeltaRow,
  type LightboxPayload,
  type SummaryRow,
} from './types'

interface SpecimenDrawerProps {
  row: SummaryRow | null
  allRows: SummaryRow[]
  deltas: DeltaRow[]
  comparisons: string[]
  onClose: () => void
  onOpenLightbox: (payload: LightboxPayload) => void
  onOpenVaultAsset: (assetId: string) => void
}

export function SpecimenDrawer({
  row,
  allRows,
  deltas,
  comparisons,
  onClose,
  onOpenLightbox,
  onOpenVaultAsset,
}: SpecimenDrawerProps) {
  useEffect(() => {
    if (!row) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [row, onClose])

  const peers = useMemo(() => {
    if (!row) return []
    return allRows
      .filter((r) => r.scene === row.scene && r.profile === row.profile && r.protocol === row.protocol)
      .sort((a, b) => b.psnr_db - a.psnr_db)
  }, [row, allRows])

  const matchedDeltas = useMemo(() => {
    if (!row) return []
    return deltas
      .filter(
        (d) =>
          d.scene === row.scene &&
          (d.protocol === row.protocol || d.protocol === 'all') &&
          (d.baseline.includes(row.profile) || d.candidate.includes(row.profile)),
      )
      .slice(0, 6)
  }, [row, deltas])

  const matchedPlates = useMemo(() => {
    if (!row) return []
    return comparisons
      .map((fname) => ({ fname, ...parseComparisonFilename(fname) }))
      .filter((p) => p.scene === row.scene)
      .sort((a, b) => {
        const aExact = a.profile === row.profile ? 1 : 0
        const bExact = b.profile === row.profile ? 1 : 0
        return bExact - aExact
      })
      .slice(0, 4)
  }, [row, comparisons])

  if (!row) return null

  const vaultAssetId = SCENE_TO_VAULT_ASSET[row.scene]

  return (
    <div
      className="lb-drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label="实验资产深度解剖抽屉"
    >
      <aside className="lb-drawer">
        {/* Header */}
        <header className="flex items-start justify-between gap-4 border-b border-[var(--lb-line)] bg-[var(--lb-bg)] px-6 py-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="inline-block h-2.5 w-2.5 rounded-xs"
                style={{ background: METHOD_COLORS[row.method] ?? '#2563eb' }}
              />
              <span className="at-mono text-[10.5px] font-semibold uppercase tracking-widest text-[var(--lb-accent)]">
                SPECIMEN DOSSIER · 实验切片深度解剖
              </span>
            </div>
            <h3 className="font-serif text-2xl font-semibold text-[var(--lb-ink)] mt-1 truncate">
              {row.scene} · {METHOD_LABELS[row.method] ?? row.method}
            </h3>
            <p className="at-mono text-[11px] text-[var(--lb-mute)] mt-1">
              PROFILE: {row.profile} · PROTOCOL: {row.protocol} · {row.views} HOLDOUT VIEWS
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭解剖抽屉"
            className="lb-btn !h-8 !w-8 !p-0 justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Scroll Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Direct 3DGS Vault CTA if available */}
          {vaultAssetId && (
            <button
              type="button"
              onClick={() => {
                onClose()
                onOpenVaultAsset(vaultAssetId)
              }}
              className="w-full rounded-2xl border border-[var(--lb-accent)] bg-[var(--lb-accent-soft)] px-4 py-3.5 text-left transition hover:shadow-md cursor-pointer flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--lb-accent)] text-white shrink-0">
                  <Box className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-[var(--lb-ink)]">
                    该场景已挂载真实可交互 3DGS (.SOG) 资产
                  </div>
                  <div className="at-mono text-[10.5px] text-[var(--lb-sub)]">
                    点击立即跳转至「多模态 3D 资产金库」360° 实景漫游
                  </div>
                </div>
              </div>
              <ArrowUpRight className="w-4 h-4 text-[var(--lb-accent)] shrink-0" />
            </button>
          )}

          {/* 8-Metric Complete Telemetry Grid */}
          <div>
            <div className="at-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--lb-mute)] mb-2.5 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[var(--lb-accent)]" /> 全维度定量实测指标
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: 'PSNR', val: `${row.psnr_db.toFixed(2)} dB`, color: 'var(--lb-accent)' },
                { label: 'SSIM', val: row.ssim.toFixed(4), color: 'var(--lb-ink)' },
                { label: 'Z-MAE 深度', val: `${(row.z_mae_m * 100).toFixed(2)} cm`, color: 'var(--lb-teal)' },
                { label: '5cm 命中率', val: `${((row.z_hit_rate_5cm ?? 0) * 100).toFixed(1)}%`, color: 'var(--lb-teal)' },
                { label: '深度覆盖率', val: `${((row.z_coverage ?? 0) * 100).toFixed(1)}%`, color: 'var(--lb-accent-2)' },
                { label: '强边缘 MAE', val: row.strong_edge_mae.toFixed(4), color: 'var(--lb-violet)' },
                { label: '训练耗时', val: row.train_seconds > 0 ? `${Math.round(row.train_seconds)} s` : '—', color: 'var(--lb-ink)' },
                { label: '峰值显存', val: `${Math.round(row.peak_gpu_mib_sampled)} MiB`, color: 'var(--lb-coral)' },
              ].map((k) => (
                <div key={k.label} className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-bg)] p-3">
                  <div className="at-mono text-[9.5px] text-[var(--lb-mute)]">{k.label}</div>
                  <div className="mt-1 at-mono text-sm font-bold" style={{ color: k.color }}>
                    {k.val}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Same-Slice Peer Method Leaderboard */}
          {peers.length > 1 && (
            <div>
              <div className="at-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--lb-mute)] mb-2.5 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[var(--lb-accent)]" /> 同切片跨方法横向对照（{row.profile} · {row.protocol}）
              </div>
              <div className="space-y-1.5">
                {peers.map((p) => {
                  const isSelf = p.method === row.method
                  return (
                    <div
                      key={p.method}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                        isSelf
                          ? 'border-[var(--lb-accent)] bg-[var(--lb-accent-soft)] font-semibold'
                          : 'border-[var(--lb-line)] bg-[var(--lb-bg)]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 at-mono">
                        <span
                          className="inline-block h-2 w-2 rounded-xs"
                          style={{ background: METHOD_COLORS[p.method] ?? '#2563eb' }}
                        />
                        {p.method}
                        {isSelf && <span className="text-[9.5px] text-[var(--lb-accent)]">(当前)</span>}
                      </span>
                      <div className="flex items-center gap-3 at-mono text-[11px]">
                        <span>{p.psnr_db.toFixed(2)} dB</span>
                        <span className="text-[var(--lb-teal)]">{(p.z_mae_m * 100).toFixed(1)} cm</span>
                        <span className="text-[var(--lb-mute)]">{((p.z_hit_rate_5cm ?? 0) * 100).toFixed(0)}%</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Matched Paired Deltas */}
          {matchedDeltas.length > 0 && (
            <div>
              <div className="at-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--lb-mute)] mb-2.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--lb-teal)]" /> 关联配对消融增量（Paired Deltas）
              </div>
              <div className="space-y-2">
                {matchedDeltas.map((d, i) => (
                  <div key={i} className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-bg)] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2 at-mono text-[11px] font-semibold text-[var(--lb-ink)]">
                      <span>{d.baseline} → {d.candidate}</span>
                      <span className="text-[9.5px] text-[var(--lb-mute)]">{d.protocol}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-3 at-mono text-[10.5px]">
                      <span style={{ color: d.delta_psnr_db >= 0 ? 'var(--lb-teal)' : 'var(--lb-coral)' }}>
                        ΔPSNR {d.delta_psnr_db >= 0 ? '+' : ''}{d.delta_psnr_db.toFixed(2)} dB
                      </span>
                      <span style={{ color: d.delta_z_mae_m <= 0 ? 'var(--lb-teal)' : 'var(--lb-coral)' }}>
                        ΔZ-MAE {d.delta_z_mae_m <= 0 ? '' : '+'}{(d.delta_z_mae_m * 100).toFixed(1)} cm
                      </span>
                      <span style={{ color: d.delta_ssim >= 0 ? 'var(--lb-teal)' : 'var(--lb-coral)' }}>
                        ΔSSIM {d.delta_ssim >= 0 ? '+' : ''}{d.delta_ssim.toFixed(3)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Matched Qualitative Plates */}
          {matchedPlates.length > 0 && (
            <div>
              <div className="at-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--lb-mute)] mb-2.5 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-[var(--lb-accent)]" /> 关联定性渲染对比图版（点击放大检视）
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {matchedPlates.map((p) => (
                  <button
                    key={p.fname}
                    type="button"
                    onClick={() =>
                      onOpenLightbox({
                        src: `/lab-data/${p.fname}`,
                        caption: `${p.scene} · ${p.profile} · ${p.protocol}`,
                        subtitle: `MATCHED FROM SPECIMEN DRAWER · ${p.fname}`,
                      })
                    }
                    className="group overflow-hidden rounded-xl border border-[var(--lb-line)] bg-[var(--lb-bg)] text-left cursor-zoom-in transition hover:border-[var(--lb-accent)]"
                  >
                    <img
                      src={`/lab-data/${p.fname}`}
                      alt={p.fname}
                      loading="lazy"
                      className="w-full aspect-[16/10] object-cover transition group-hover:scale-105"
                    />
                    <div className="px-2.5 py-1.5 at-mono text-[10px] text-[var(--lb-sub)] flex justify-between">
                      <span>{p.profile} · {p.protocol}</span>
                      <span className="text-[var(--lb-accent)]">ZOOM</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}
