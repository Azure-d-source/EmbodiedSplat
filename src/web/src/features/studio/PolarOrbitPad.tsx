import { useRef, useState } from 'react'
import type { NBVStep } from '../../services/api/client'
import type { CarrierKind } from '../../stores/useStudioStore'

interface PolarOrbitPadProps {
  azimuthDeg: number
  elevationDeg: number
  distanceM: number
  exhibitYawDeg: number
  carrier: CarrierKind
  nbvSteps?: NBVStep[]
  activeStepIndex?: number
  onChangePose: (azDeg: number, elDeg: number) => void
  onSelectStep?: (idx: number) => void
}

const MIN_EL = 6
const MAX_EL = 55
const CX = 100
const CY = 100
const MAX_R = 78

function poseToXY(azDeg: number, elDeg: number): [number, number] {
  const normEl = Math.min(1, Math.max(0, (elDeg - MIN_EL) / (MAX_EL - MIN_EL)))
  const r = MAX_R * (1 - normEl * 0.72)
  const rad = (azDeg * Math.PI) / 180
  return [CX + Math.sin(rad) * r, CY + Math.cos(rad) * r]
}

function elForStep(step: NBVStep): number {
  const dy = Math.max(0.06, Math.max(0.24, step.chosen_pose.height_m) - 0.16)
  const r = Math.max(0.35, step.chosen_pose.radius_m)
  const deg = Math.round((Math.atan2(dy, r) * 180) / Math.PI)
  return Math.min(MAX_EL, Math.max(MIN_EL, deg))
}

function elevationToHeightCm(elDeg: number, distanceM: number): number {
  const rad = (elDeg * Math.PI) / 180
  const y = Math.max(0.24, distanceM * Math.sin(rad) + 0.16)
  return Math.round(y * 100)
}

export function PolarOrbitPad({
  azimuthDeg,
  elevationDeg,
  distanceM,
  exhibitYawDeg,
  carrier,
  nbvSteps = [],
  activeStepIndex = 0,
  onChangePose,
  onSelectStep,
}: PolarOrbitPadProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const [draggingRail, setDraggingRail] = useState(false)

  const updateFromPointer = (clientX: number, clientY: number) => {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const nx = ((clientX - rect.left) / rect.width) * 200
    const ny = ((clientY - rect.top) / rect.height) * 200
    const dx = nx - CX
    const dy = ny - CY
    const dist = Math.min(MAX_R, Math.hypot(dx, dy))
    const azRad = Math.atan2(dx, dy)
    const az = Math.round(((azRad * 180) / Math.PI + 360) % 360)
    const normEl = Math.min(1, Math.max(0, (1 - dist / MAX_R) / 0.72))
    const el = Math.round(MIN_EL + normEl * (MAX_EL - MIN_EL))
    onChangePose(az, el)
  }

  const updateHeightFromRail = (clientY: number) => {
    const rail = railRef.current
    if (!rail) return
    const rect = rail.getBoundingClientRect()
    const norm = 1 - Math.min(1, Math.max(0, (clientY - rect.top) / rect.height))
    const el = Math.round(MIN_EL + norm * (MAX_EL - MIN_EL))
    // Keep azimuth completely locked while smoothly extending/retracting mast or arm height!
    onChangePose(Math.round(azimuthDeg), el)
  }

  const [px, py] = poseToXY(azimuthDeg, elevationDeg)
  const angleToCenter = Math.atan2(CY - py, CX - px)
  const fovSpread = 0.34
  const fovLen = 30
  const fovP1x = px + Math.cos(angleToCenter - fovSpread) * fovLen
  const fovP1y = py + Math.sin(angleToCenter - fovSpread) * fovLen
  const fovP2x = px + Math.cos(angleToCenter + fovSpread) * fovLen
  const fovP2y = py + Math.sin(angleToCenter + fovSpread) * fovLen

  const stepCoords = nbvSteps.map((s) => poseToXY(s.chosen_pose.azimuth_deg, elForStep(s)))
  const polyPath = stepCoords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

  const elNormPct = Math.min(100, Math.max(0, ((elevationDeg - MIN_EL) / (MAX_EL - MIN_EL)) * 100))
  const heightCm = elevationToHeightCm(elevationDeg, distanceM)
  const detents =
    carrier === 'arm'
      ? [
          { label: '俯拍', el: 44 },
          { label: '中位', el: 24 },
          { label: '低位', el: 9 },
        ]
      : [
          { label: '高桅', el: 40 },
          { label: '中升', el: 24 },
          { label: '低姿', el: 8 },
        ]

  return (
    <div className="st-card relative overflow-hidden p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="truncate whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--st-sub)]">
          POLAR RADAR · 方位 × 高度
        </span>
        <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-[var(--st-ice)] tabular-nums">
          AZ {Math.round(azimuthDeg)}° · H {heightCm}cm
        </span>
      </div>

      {/* Unified Cylindrical Coordinate Instrument: 2D Azimuth Radar + Vertical Telescopic Height Vernier */}
      <div className="flex items-stretch gap-2.5">
        {/* Left: 2D Polar Azimuth Radar */}
        <div className="relative aspect-square flex-1 max-w-[192px] select-none">
          <svg
            ref={svgRef}
            viewBox="0 0 200 200"
            className="h-full w-full touch-none cursor-crosshair"
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).dataset.stepIdx !== undefined) return
              setDragging(true)
              e.currentTarget.setPointerCapture(e.pointerId)
              updateFromPointer(e.clientX, e.clientY)
            }}
            onPointerMove={(e) => {
              if (dragging) updateFromPointer(e.clientX, e.clientY)
            }}
            onPointerUp={() => setDragging(false)}
            onPointerCancel={() => setDragging(false)}
          >
            <defs>
              <radialGradient id="st-radar-bg" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(143, 211, 255, 0.14)" />
                <stop offset="70%" stopColor="rgba(143, 211, 255, 0.03)" />
                <stop offset="100%" stopColor="rgba(0, 0, 0, 0)" />
              </radialGradient>
            </defs>

            <circle cx={CX} cy={CY} r={MAX_R + 4} fill="url(#st-radar-bg)" />

            {[MAX_R, MAX_R * 0.65, MAX_R * 0.34].map((r, i) => (
              <circle
                key={r}
                cx={CX}
                cy={CY}
                r={r}
                fill="none"
                stroke="var(--st-line-strong)"
                strokeWidth={i === 0 ? 1.1 : 0.7}
                strokeDasharray={i === 1 ? '3 3' : undefined}
              />
            ))}

            <line x1={CX} y1={CY - MAX_R} x2={CX} y2={CY + MAX_R} stroke="var(--st-line)" strokeWidth="0.8" />
            <line x1={CX - MAX_R} y1={CY} x2={CX + MAX_R} y2={CY} stroke="var(--st-line)" strokeWidth="0.8" />

            <text x={CX} y={13} textAnchor="middle" fill="var(--st-sub)" fontSize="8.5" fontFamily="var(--mono)">
              180° REAR
            </text>
            <text x={CX} y={195} textAnchor="middle" fill="var(--st-accent-ink)" fontSize="8.5" fontFamily="var(--mono)">
              0° FRONT
            </text>
            <text x={190} y={CY + 3} textAnchor="end" fill="var(--st-sub)" fontSize="8" fontFamily="var(--mono)">
              90°
            </text>
            <text x={10} y={CY + 3} textAnchor="start" fill="var(--st-sub)" fontSize="8" fontFamily="var(--mono)">
              270°
            </text>

            <g transform={`translate(${CX}, ${CY}) rotate(${-exhibitYawDeg})`}>
              <rect
                x={-11}
                y={-9}
                width={22}
                height={18}
                rx={3}
                fill="var(--st-card-hover)"
                stroke="var(--st-line-strong)"
                strokeWidth="1"
              />
              <line x1={-8} y1={-9} x2={8} y2={-9} stroke="#eab308" strokeWidth="2.5" />
              <circle cx={0} cy={9} r={2.2} fill="var(--st-ice)" />
            </g>

            {stepCoords.length > 1 && (
              <polyline
                points={polyPath}
                fill="none"
                stroke="var(--st-ice)"
                strokeWidth="1.3"
                strokeDasharray="3 2.5"
                opacity="0.7"
              />
            )}

            {stepCoords.map(([sx, sy], idx) => {
              const active = idx === activeStepIndex
              return (
                <g
                  key={idx}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelectStep?.(idx)
                  }}
                >
                  <circle
                    data-step-idx={idx}
                    cx={sx}
                    cy={sy}
                    r={active ? 6 : 4.2}
                    fill={active ? 'var(--st-accent)' : 'var(--st-ice)'}
                    fillOpacity={active ? 0.95 : 0.72}
                    stroke="var(--st-canvas)"
                    strokeWidth="1.2"
                  />
                  <text
                    data-step-idx={idx}
                    x={sx}
                    y={sy - 7.5}
                    textAnchor="middle"
                    fill={active ? 'var(--st-accent-ink)' : 'var(--st-sub)'}
                    fontSize="7.5"
                    fontFamily="var(--mono)"
                  >
                    #{idx + 1}
                  </text>
                </g>
              )
            })}

            <polygon
              points={`${px},${py} ${fovP1x},${fovP1y} ${fovP2x},${fovP2y}`}
              fill={carrier === 'arm' ? 'rgba(255, 106, 43, 0.26)' : 'rgba(143, 211, 255, 0.24)'}
            />
            <line
              x1={px}
              y1={py}
              x2={CX}
              y2={CY}
              stroke={carrier === 'arm' ? 'var(--st-accent)' : 'var(--st-ice)'}
              strokeWidth="1.2"
              strokeDasharray="2.5 2.5"
              opacity="0.85"
            />

            <circle
              cx={px}
              cy={py}
              r={dragging ? 9.5 : 7.5}
              fill={carrier === 'arm' ? 'var(--st-accent)' : 'var(--st-ice)'}
              fillOpacity="0.25"
            />
            <circle
              cx={px}
              cy={py}
              r={4.8}
              fill={carrier === 'arm' ? 'var(--st-accent)' : 'var(--st-ice)'}
              stroke="#ffffff"
              strokeWidth="1.5"
            />
          </svg>
        </div>

        {/* Right: Vertical Telescopic Height Vernier Bar (locks Azimuth while raising/lowering Mast or Arm) */}
        <div className="flex w-[86px] shrink-0 flex-col justify-between rounded-xl border border-[var(--st-line)] bg-[var(--st-input)] px-2 py-2 select-none">
          <div className="text-center font-mono text-[9px] uppercase tracking-wider text-[var(--st-sub)]">
            {carrier === 'arm' ? '机械臂高度' : '桅杆伸缩'}
          </div>

          <div className="my-1.5 flex flex-1 items-stretch justify-between gap-1.5">
            {/* Tactile vertical track */}
            <div
              ref={railRef}
              role="slider"
              aria-label={carrier === 'arm' ? '机械臂垂直高度伸缩条' : '小车桅杆高度伸缩条'}
              aria-valuemin={MIN_EL}
              aria-valuemax={MAX_EL}
              aria-valuenow={Math.round(elevationDeg)}
              tabIndex={0}
              onPointerDown={(e) => {
                setDraggingRail(true)
                e.currentTarget.setPointerCapture(e.pointerId)
                updateHeightFromRail(e.clientY)
              }}
              onPointerMove={(e) => {
                if (draggingRail) updateHeightFromRail(e.clientY)
              }}
              onPointerUp={() => setDraggingRail(false)}
              onPointerCancel={() => setDraggingRail(false)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  onChangePose(Math.round(azimuthDeg), Math.min(MAX_EL, Math.round(elevationDeg) + 2))
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  onChangePose(Math.round(azimuthDeg), Math.max(MIN_EL, Math.round(elevationDeg) - 2))
                }
              }}
              className="relative mx-auto w-5 cursor-ns-resize touch-none"
            >
              {/* Rail groove */}
              <div className="absolute inset-y-1 left-1/2 w-1.5 -translate-x-1/2 rounded-full bg-[var(--st-line-strong)]" />

              {/* Filled active mast height bar */}
              <div
                className="absolute right-auto bottom-1 left-1/2 w-1.5 -translate-x-1/2 rounded-full transition-[height] duration-75"
                style={{
                  height: `calc(${elNormPct}% - 4px)`,
                  background: carrier === 'arm' ? 'var(--st-accent)' : 'var(--st-ice)',
                }}
              />

              {/* Draggable optical thumb */}
              <div
                className="absolute left-1/2 h-3.5 w-3.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white shadow-md transition-transform"
                style={{
                  bottom: `calc(4px + ${elNormPct}% * 0.92)`,
                  background: carrier === 'arm' ? 'var(--st-accent)' : 'var(--st-ice)',
                  transform: `translate(-50%, 50%) scale(${draggingRail ? 1.2 : 1})`,
                }}
              />
            </div>

            {/* 3 Quick-Height Detent Buttons */}
            <div className="flex flex-col justify-between py-0.5">
              {detents.map((d) => {
                const near = Math.abs(elevationDeg - d.el) <= 6
                return (
                  <button
                    key={d.label}
                    type="button"
                    onClick={() => onChangePose(Math.round(azimuthDeg), d.el)}
                    className={`rounded-md border px-1.5 py-0.5 font-mono text-[9px] leading-tight transition ${
                      near
                        ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)] font-semibold text-[var(--st-accent-ink)]'
                        : 'border-[var(--st-line)] bg-[var(--st-card)] text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                    }`}
                  >
                    {d.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="text-center font-mono text-[9.5px] font-semibold text-[var(--st-ink)] tabular-nums">
            {heightCm}cm · {Math.round(elevationDeg)}°
          </div>
        </div>
      </div>
    </div>
  )
}
