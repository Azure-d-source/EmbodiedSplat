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

function BaselineVisualSvg() {
  return (
    <svg viewBox="0 0 640 240" className="h-full w-full" aria-hidden="true">
      <defs>
        <filter id="blur-floater" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
      </defs>
      {/* Calibration floor perspective */}
      <path d="M90 215 L175 148 L465 148 L550 215 Z" fill="#1e293b" opacity="0.65" />
      <line x1="120" y1="190" x2="520" y2="190" stroke="#334155" strokeWidth="1" />
      {/* Blurred geometry & sparse floaters */}
      <g filter="url(#blur-floater)" opacity="0.88">
        <rect x="235" y="76" width="170" height="96" rx="8" fill="#9a3412" opacity="0.7" />
        <rect x="262" y="96" width="116" height="54" rx="4" fill="#a16207" opacity="0.55" />
        <ellipse cx="320" cy="68" rx="34" ry="12" fill="#0f766e" opacity="0.6" />
        <circle cx="195" cy="95" r="11" fill="#fb7185" opacity="0.45" />
        <circle cx="448" cy="112" r="14" fill="#94a3b8" opacity="0.4" />
        <path d="M210 135 Q250 110 278 140" stroke="#cbd5e1" strokeWidth="5" fill="none" opacity="0.45" />
        <path d="M380 84 Q425 60 445 96" stroke="#fda4af" strokeWidth="4" fill="none" opacity="0.5" />
      </g>
      <text x="24" y="216" fill="#94a3b8" fontSize="11" fontFamily="monospace">
        SPARSE / UNPURIFIED BASELINE · FLOATER &amp; EDGE BLUR
      </text>
    </svg>
  )
}

function EdgeAwareVisualSvg() {
  return (
    <svg viewBox="0 0 640 240" className="h-full w-full" aria-hidden="true">
      {/* Calibration floor perspective */}
      <path d="M90 215 L175 148 L465 148 L550 215 Z" fill="#0f172a" stroke="#1e293b" strokeWidth="1" />
      <line x1="120" y1="190" x2="520" y2="190" stroke="#1e293b" strokeWidth="1" />
      {/* Crisp Edge-Aware Reconstruction */}
      <rect x="228" y="156" width="184" height="22" rx="3" fill="#475569" stroke="#64748b" strokeWidth="1.2" />
      <rect x="240" y="76" width="160" height="82" rx="4" fill="#c2410c" stroke="#fb923c" strokeWidth="1.5" />
      {/* Crisp dome */}
      <path d="M288 76 A32 22 0 0 1 352 76 Z" fill="#0d9488" stroke="#5eead4" strokeWidth="1.5" />
      {/* Rear 07 / R7 sharp badge */}
      <rect x="276" y="96" width="88" height="44" rx="2" fill="#eab308" stroke="#0f172a" strokeWidth="2.5" />
      <text x="320" y="125" textAnchor="middle" fill="#0f172a" fontSize="24" fontWeight="bold" fontFamily="monospace">
        07
      </text>
      {/* Sharp edge contour ticks */}
      <path d="M236 82 L236 72 L246 72" stroke="#2dd4bf" strokeWidth="2" fill="none" />
      <path d="M404 82 L404 72 L394 72" stroke="#2dd4bf" strokeWidth="2" fill="none" />
      <text x="616" y="216" textAnchor="end" fill="#5eead4" fontSize="11" fontFamily="monospace">
        EDGE-AWARE PRIOR · HIGH-FREQUENCY SHARPNESS
      </text>
    </svg>
  )
}

export function SplitSliderDiff({
  leftLabel,
  rightLabel,
  title = '同留出视角视觉质量滑杆对比（Split-View Diff）',
  subtitle,
  leftImageUrl,
  rightImageUrl,
  presets,
  frameSize,
}: {
  leftLabel: string
  rightLabel: string
  title?: string
  subtitle?: string
  leftImageUrl?: string | null
  rightImageUrl?: string | null
  presets?: SplitPreset[]
  frameSize?: { width: number; height: number }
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
  const frameWidth = frameSize ? { width: '100%', maxWidth: frameSize.width } : undefined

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
          <h3 className="text-sm font-semibold tracking-tight text-slate-900">{title}</h3>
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
        className="relative mx-auto h-56 cursor-ew-resize overflow-hidden rounded-xl border border-slate-800 bg-[#0b1017] select-none touch-none"
        style={frameSize ? { ...frameWidth, height: 'auto', aspectRatio: frameSize.width / frameSize.height } : undefined}
      >
        {/* Right Layer (Ours) */}
        <div className="viewport-grid-bg absolute inset-0 flex items-center justify-center">
          {resolvedRightImg ? (
            <img
              src={resolvedRightImg}
              alt={resolvedRightLabel}
              className="h-full w-full object-cover"
              draggable={false}
            />
          ) : (
            <EdgeAwareVisualSvg />
          )}
        </div>

        {/* Left Layer (Baseline clipped by splitPct) */}
        <div
          className="absolute inset-0 flex items-center justify-center bg-[#151b26]"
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
            <BaselineVisualSvg />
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

      <div className="mx-auto flex items-center gap-3" style={frameWidth}>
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

      {/* Unobstructed Before / After Metric Comparison Footer */}
      <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
          <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Baseline · 基线对照组
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center">
            {leftMetrics.map((m) => (
              <div key={m.label} className="rounded border border-slate-200/80 bg-white px-1.5 py-1.5">
                <div className="text-[10px] leading-tight text-slate-500">{m.label}</div>
                <div
                  className={`mt-0.5 font-mono text-xs font-semibold tabular-nums ${
                    m.emphasis === 'bad' ? 'text-rose-700' : 'text-slate-700'
                  }`}
                >
                  {m.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-2.5">
          <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-teal-800">
            Ours · 具身保边方案
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center">
            {rightMetrics.map((m) => (
              <div key={m.label} className="rounded border border-teal-200/80 bg-white px-1.5 py-1.5">
                <div className="text-[10px] leading-tight text-slate-500">{m.label}</div>
                <div
                  className={`mt-0.5 font-mono text-xs font-semibold tabular-nums ${
                    m.emphasis === 'good' ? 'text-teal-700' : 'text-slate-900'
                  }`}
                >
                  {m.value}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
