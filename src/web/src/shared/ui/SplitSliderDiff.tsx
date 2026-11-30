import { useRef, useState } from 'react'
import { MoveHorizontal, SlidersHorizontal } from 'lucide-react'

export interface SplitMetric {
  label: string
  value: string
  emphasis?: 'good' | 'bad' | 'neutral'
}

export interface SplitPreset {
  id: string
  label: string
  caption: string
  leftLabel: string
  rightLabel: string
  deltaSummary: string
  leftMetrics: SplitMetric[]
  rightMetrics: SplitMetric[]
  leftImageUrl?: string | null
  rightImageUrl?: string | null
}

const DEFAULT_LEFT_METRICS: SplitMetric[] = [
  { label: '强边缘几何 MAE', value: '0.294 m', emphasis: 'bad' },
  { label: '抬头留出 PSNR', value: '15.90 dB', emphasis: 'bad' },
  { label: '背面结构保真', value: '拉丝 / 伪影', emphasis: 'neutral' },
]

const DEFAULT_RIGHT_METRICS: SplitMetric[] = [
  { label: '强边缘几何 MAE', value: '0.062 m', emphasis: 'good' },
  { label: '抬头留出 PSNR', value: '28.49 dB', emphasis: 'good' },
  { label: '背面 07 徽章', value: '清晰无拖影', emphasis: 'good' },
]

export function SplitSliderDiff({
  leftLabel,
  rightLabel,
  title = '同留出视角视觉质量滑杆对比（Split-View Diff）',
  subtitle,
  leftImageUrl,
  rightImageUrl,
  presets,
}: {
  leftLabel: string
  rightLabel: string
  title?: string
  subtitle?: string
  leftImageUrl?: string | null
  rightImageUrl?: string | null
  presets?: SplitPreset[]
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [splitPct, setSplitPct] = useState(50)
  const [dragging, setDragging] = useState(false)
  const [activePresetId, setActivePresetId] = useState<string>(presets?.[0]?.id ?? '')

  const activePreset = presets?.find((p) => p.id === activePresetId) ?? presets?.[0]
  const resolvedLeftLabel = activePreset ? activePreset.leftLabel : leftLabel
  const resolvedRightLabel = activePreset ? activePreset.rightLabel : rightLabel
  const resolvedLeftImg = activePreset?.leftImageUrl ?? leftImageUrl ?? null
  const resolvedRightImg = activePreset?.rightImageUrl ?? rightImageUrl ?? null
  const leftMetrics = activePreset?.leftMetrics ?? DEFAULT_LEFT_METRICS
  const rightMetrics = activePreset?.rightMetrics ?? DEFAULT_RIGHT_METRICS

  function updateFromClientX(clientX: number) {
    const el = stageRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    const raw = Math.round(((clientX - rect.left) / rect.width) * 100)
    setSplitPct(Math.max(5, Math.min(95, raw)))
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold tracking-tight text-slate-900">{title}</div>
          <p className="mt-0.5 text-xs text-slate-500">
            {activePreset?.caption ??
              subtitle ??
              '左右拖动中轴滑杆，实时对照基线方案与具身保边方案在留出视角下的几何与边缘锐度差异'}
          </p>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs text-slate-600 tabular-nums">
          {activePreset?.deltaSummary ? (
            <span className="rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
              {activePreset.deltaSummary}
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px]">
            <SlidersHorizontal className="h-3 w-3 text-teal-700" />
            {splitPct}%
          </span>
        </div>
      </div>

      {presets && presets.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => {
            const active = preset.id === activePreset?.id
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setActivePresetId(preset.id)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {preset.label}
              </button>
            )
          })}
        </div>
      )}

      <div
        ref={stageRef}
        onPointerDown={(e) => {
          setDragging(true)
          e.currentTarget.setPointerCapture?.(e.pointerId)
          updateFromClientX(e.clientX)
        }}
        onPointerMove={(e) => {
          if (!dragging) return
          updateFromClientX(e.clientX)
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        className="relative h-64 cursor-ew-resize overflow-hidden rounded-xl border border-slate-800 bg-[#0b1017] select-none touch-none"
      >
        {/* Right Layer (Ours) */}
        <div className="viewport-grid-bg absolute inset-0 flex items-center justify-center p-5">
          {resolvedRightImg ? (
            <img
              src={resolvedRightImg}
              alt={resolvedRightLabel}
              className="h-full w-full object-cover"
              draggable={false}
            />
          ) : (
            <div className="relative flex w-full max-w-lg flex-col items-center gap-3">
              <div className="flex items-center gap-2 font-mono text-[10px] tracking-widest uppercase text-teal-300/90">
                <span className="h-1.5 w-1.5 rounded-full bg-teal-400" />
                Edge-Aware Geometric Prior · High-Frequency Sharpness
              </div>
              <div className="grid w-full grid-cols-3 gap-2.5 text-center">
                {rightMetrics.map((m) => (
                  <div
                    key={m.label}
                    className="rounded-lg border border-teal-400/30 bg-slate-950/75 px-3 py-2.5 backdrop-blur-xs"
                  >
                    <div className="text-[10px] text-slate-400">{m.label}</div>
                    <div
                      className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                        m.emphasis === 'good' ? 'text-teal-300' : 'text-white'
                      }`}
                    >
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Left Layer (Baseline clipped by splitPct) */}
        <div
          className="absolute inset-0 flex items-center justify-center bg-[#151b26] p-5"
          style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
        >
          {resolvedLeftImg ? (
            <img
              src={resolvedLeftImg}
              alt={resolvedLeftLabel}
              className="h-full w-full object-cover"
              draggable={false}
            />
          ) : (
            <div className="relative flex w-full max-w-lg flex-col items-center gap-3 opacity-90">
              <div className="flex items-center gap-2 font-mono text-[10px] tracking-widest uppercase text-slate-400">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                Sparse / Unpurified Baseline · Floater &amp; Edge Blur
              </div>
              <div className="grid w-full grid-cols-3 gap-2.5 text-center">
                {leftMetrics.map((m) => (
                  <div
                    key={m.label}
                    className="rounded-lg border border-slate-600/50 bg-slate-900/80 px-3 py-2.5"
                  >
                    <div className="text-[10px] text-slate-400">{m.label}</div>
                    <div
                      className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                        m.emphasis === 'bad' ? 'text-rose-300' : 'text-slate-200'
                      }`}
                    >
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Split Hairline & Drag Handle */}
        <div
          className="pointer-events-none absolute inset-y-0 z-10 w-px bg-white/90 shadow-[0_0_12px_rgba(255,255,255,0.6)]"
          style={{ left: `${splitPct}%` }}
        >
          <div className="absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/80 bg-slate-950/90 text-white shadow-md">
            <MoveHorizontal className="h-3.5 w-3.5" />
          </div>
        </div>

        <span className="pointer-events-none absolute top-3 left-3 z-10 rounded-md border border-white/15 bg-slate-950/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 backdrop-blur-xs">
          {resolvedLeftLabel}
        </span>
        <span className="pointer-events-none absolute top-3 right-3 z-10 rounded-md border border-teal-400/30 bg-teal-950/85 px-2.5 py-1 text-[11px] font-medium text-teal-100 backdrop-blur-xs">
          {resolvedRightLabel}
        </span>
      </div>

      <div className="flex items-center gap-3">
        <span className="text-[11px] font-mono text-slate-400">5%</span>
        <input
          type="range"
          min={5}
          max={95}
          value={splitPct}
          onChange={(e) => setSplitPct(Number(e.target.value))}
          aria-label="对比滑杆比例"
          className="h-1.5 flex-1 cursor-pointer accent-teal-700"
        />
        <span className="text-[11px] font-mono text-slate-400">95%</span>
      </div>
    </div>
  )
}
