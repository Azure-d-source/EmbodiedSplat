import { ArrowRight, Box, Camera, Orbit, ScanLine, Sparkles } from 'lucide-react'
import type { CuratedAsset } from './catalog'

export type StageMode = 'splat' | 'point_cloud' | 'capture' | 'sim'

interface ShowcaseEvolutionBarProps {
  asset: CuratedAsset
  stageMode: StageMode
  onSelectMode: (mode: StageMode) => void
  onQuickSwapCoffee?: (targetId: 'coffee-dn' | 'coffee-splatfacto') => void
}

export function ShowcaseEvolutionBar({
  asset,
  stageMode,
  onSelectMode,
  onQuickSwapCoffee,
}: ShowcaseEvolutionBarProps) {
  const isCoffeePair = asset.id === 'coffee-dn' || asset.id === 'coffee-splatfacto'

  const stages: {
    id: StageMode
    step: string
    title: string
    sub: string
    icon: typeof Box
    available: boolean
  }[] = [
    {
      id: 'capture',
      step: '01',
      title: asset.supportsCapture === 'r7' ? '24 帧环拍序列' : '26 帧原始影像',
      sub: asset.supportsCapture ? '多视角原始采集输入' : '该藏品为预训权重直出',
      icon: Camera,
      available: Boolean(asset.supportsCapture),
    },
    {
      id: 'point_cloud',
      step: '02',
      title: '保边净化点云 (.GLB)',
      sub: asset.pointCloudUrl ? 'DA3 / SfM 三维真彩几何骨架' : '该藏品仅含 3DGS 高斯场',
      icon: ScanLine,
      available: Boolean(asset.pointCloudUrl),
    },
    {
      id: 'splat',
      step: '03',
      title: '实时 3DGS 高斯场 (.SOG)',
      sub: `${asset.gaussians} GS · ${asset.plySize} → ${asset.sogSize} (${asset.compressionRatio})`,
      icon: Box,
      available: Boolean(asset.splatUrl),
    },
    ...(asset.supportsSim
      ? [
          {
            id: 'sim' as StageMode,
            step: '04',
            title: '具身双载体仿真',
            sub: '小车 / 机械臂主动补盲预演',
            icon: Orbit,
            available: true,
          },
        ]
      : []),
  ]

  return (
    <div className="rounded-2xl border border-[var(--sh-line)] bg-[var(--sh-surface)] p-4 shadow-[var(--sh-shadow)] backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--sh-gold)]">
            SPATIAL RECONSTRUCTION EVOLUTION · 空间演化滑轨
          </span>
          <h3 className="mt-0.5 text-sm font-semibold text-[var(--sh-ink)]">
            一键切换「原始影像 → 净化点云 → 3DGS 实景」，直观感知三维重建全链路
          </h3>
        </div>

        {isCoffeePair && onQuickSwapCoffee && (
          <div className="flex items-center gap-1 rounded-full border border-[var(--sh-line-2)] bg-[var(--sh-hud-bg)] p-1">
            <span className="hidden items-center gap-1 px-2 font-mono text-[10px] text-[var(--sh-sub)] sm:inline-flex">
              <Sparkles className="h-3 w-3 text-[var(--sh-gold)]" /> 同场景实时 3DGS 对照：
            </span>
            <button
              type="button"
              onClick={() => onQuickSwapCoffee('coffee-dn')}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                asset.id === 'coffee-dn'
                  ? 'bg-[var(--sh-hud-active-bg)] text-[var(--sh-hud-active-ink)]'
                  : 'text-[var(--sh-sub)] hover:text-[var(--sh-ink)]'
              }`}
            >
              DN-Splatter 几何版 (4.57cm)
            </button>
            <button
              type="button"
              onClick={() => onQuickSwapCoffee('coffee-splatfacto')}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                asset.id === 'coffee-splatfacto'
                  ? 'bg-[var(--sh-hud-active-bg)] text-[var(--sh-hud-active-ink)]'
                  : 'text-[var(--sh-sub)] hover:text-[var(--sh-ink)]'
              }`}
            >
              Splatfacto 纹理版 (22.60dB)
            </button>
          </div>
        )}
      </div>

      <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {stages.map((st, idx) => {
          const Icon = st.icon
          const active = stageMode === st.id
          return (
            <button
              key={st.id}
              type="button"
              disabled={!st.available}
              onClick={() => onSelectMode(st.id)}
              className={`group relative flex items-center gap-3 rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                active
                  ? 'border-[var(--sh-gold)] bg-[var(--sh-gold-soft)] shadow-sm'
                  : 'border-[var(--sh-line)] bg-[var(--sh-card)] hover:border-[var(--sh-line-2)] hover:bg-[var(--sh-card-hover)]'
              }`}
            >
              <span
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
                  active
                    ? 'bg-[var(--sh-hud-active-bg)] text-[var(--sh-hud-active-ink)]'
                    : 'bg-[var(--sh-surface-2)] text-[var(--sh-gold)]'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] font-bold text-[var(--sh-gold)]">
                    {st.step}
                  </span>
                  <span className="truncate text-xs font-semibold text-[var(--sh-ink)]">
                    {st.title}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[10.5px] text-[var(--sh-sub)]">{st.sub}</div>
              </div>
              {idx < stages.length - 1 && (
                <ArrowRight className="hidden h-3.5 w-3.5 shrink-0 text-[var(--sh-mute)] lg:block" />
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
