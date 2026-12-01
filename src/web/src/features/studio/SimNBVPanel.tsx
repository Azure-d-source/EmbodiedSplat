import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
} from 'lucide-react'
import { toast } from 'sonner'
import type { SimLiveTelemetry, VirtualCameraHandle } from '../../engine3d/VirtualCameraCanvas'
import { formatApiError, scenesApi, simApi } from '../../services/api/client'
import type { NBVStep } from '../../services/api/client'
import { useCarriers, useInvalidateScene } from '../../services/api/hooks'
import { useStudioStore } from '../../stores/useStudioStore'
import { PolarOrbitPad } from './PolarOrbitPad'

export function elevationForStep(step: NBVStep): number {
  const dy = Math.max(0.06, Math.max(0.22, step.chosen_pose.height_m) - 0.16)
  const r = Math.max(0.35, step.chosen_pose.radius_m)
  const deg = Math.round((Math.atan2(dy, r) * 180) / Math.PI)
  return Math.min(55, Math.max(6, deg))
}

export function postureForStep(step: NBVStep): 'low' | 'mid' | 'overhead' | 'raised' {
  if (step.chosen_pose.posture === 'overhead') return 'overhead'
  if (step.chosen_pose.posture === 'raised' || step.chosen_pose.posture === 'lift') return 'raised'
  if (step.chosen_pose.posture === 'mid') return 'mid'
  return 'low'
}

const JOINT_NAMES = ['J1 底座', 'J2 肩俯', 'J3 肘折', 'J4 腕滚', 'J5 腕俯', 'J6 法兰']
const ROVER_TELE_LABELS = ['HDG 航向', 'PID 倾角', 'MAST 桅高', 'SPD 轮速', 'IMU 横滚', 'FOV 视场']
const ROVER_TELE_UNITS = ['°', '°', 'cm', 'cm/s', '°', '°']
const ROVER_TELE_RANGES: [number, number][] = [
  [-180, 180],
  [-20, 20],
  [18, 42],
  [0, 120],
  [-10, 10],
  [25, 85],
]

export function SimNBVPanel({
  sceneId,
  disabled,
  cameraRef,
  telemetry,
  onShutterFlash,
}: {
  sceneId: string
  disabled: boolean
  cameraRef: RefObject<VirtualCameraHandle | null>
  telemetry?: SimLiveTelemetry | null
  onShutterFlash?: () => void
}) {
  const invalidate = useInvalidateScene(sceneId)
  const { data: carriers = [] } = useCarriers(true)

  const carrier = useStudioStore((s) => s.carrier)
  const simPose = useStudioStore((s) => s.simPose)
  const nbvPlan = useStudioStore((s) => s.nbvPlan)
  const activeStep = useStudioStore((s) => s.activeNbvStepIndex)
  const customRobotGlbUrl = useStudioStore((s) => s.customRobotGlbUrl)
  const setCarrier = useStudioStore((s) => s.setCarrier)
  const updateSimPose = useStudioStore((s) => s.updateSimPose)
  const setNbvPlan = useStudioStore((s) => s.setNbvPlan)
  const setActiveStep = useStudioStore((s) => s.setActiveNbvStepIndex)
  const setCustomRobotGlbUrl = useStudioStore((s) => s.setCustomRobotGlbUrl)

  const [budget, setBudget] = useState(6)
  const [planning, setPlanning] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [autoProgress, setAutoProgress] = useState<{ current: number; total: number } | null>(null)
  const cancelAutoRef = useRef(false)

  const activeCarrierMeta = carriers.find((c) => c.carrier_id === carrier)
  const activeNbvStep = nbvPlan?.steps[activeStep]
  const overlapPct = activeNbvStep ? Math.round(activeNbvStep.sfm_overlap_ratio * 100) : null

  function jumpToStep(idx: number) {
    if (!nbvPlan || nbvPlan.steps.length === 0) return
    const bounded = ((idx % nbvPlan.steps.length) + nbvPlan.steps.length) % nbvPlan.steps.length
    const st = nbvPlan.steps[bounded]
    setActiveStep(bounded)
    updateSimPose({
      azimuthDeg: st.chosen_pose.azimuth_deg,
      distanceM: st.chosen_pose.radius_m,
      elevationDeg: elevationForStep(st),
      posture: postureForStep(st),
    })
  }

  useEffect(() => {
    if (!playing || !nbvPlan || nbvPlan.steps.length <= 1) return
    const timer = window.setInterval(() => {
      const nextIdx = (activeStep + 1) % nbvPlan.steps.length
      const st = nbvPlan.steps[nextIdx]
      setActiveStep(nextIdx)
      updateSimPose({
        azimuthDeg: st.chosen_pose.azimuth_deg,
        distanceM: st.chosen_pose.radius_m,
        elevationDeg: elevationForStep(st),
        posture: postureForStep(st),
      })
    }, 1250)
    return () => window.clearInterval(timer)
  }, [playing, nbvPlan, activeStep, setActiveStep, updateSimPose])

  useEffect(() => {
    return () => {
      cancelAutoRef.current = true
    }
  }, [])

  async function handlePlanNbv() {
    setPlanning(true)
    setPlaying(false)
    try {
      const plan = await simApi.planNbv({
        carrier,
        total_budget: budget,
        plan_stride: 4,
      })
      setNbvPlan(plan)
      if (plan.steps.length > 0) {
        const first = plan.steps[0]
        updateSimPose({
          azimuthDeg: first.chosen_pose.azimuth_deg,
          distanceM: first.chosen_pose.radius_m,
          elevationDeg: elevationForStep(first),
          posture: postureForStep(first),
        })
      }
      toast.success(
        `Embodied-NBV 已规划 ${plan.selected_poses.length} 步 · 预计表面覆盖 ${(plan.final_surface_recall * 100).toFixed(1)}%`,
      )
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setPlanning(false)
    }
  }

  async function captureCurrentPose(poseOverride?: {
    azimuthDeg: number
    elevationDeg: number
    distanceM: number
    posture: 'low' | 'mid' | 'overhead' | 'raised'
  }) {
    const pose = poseOverride ? { ...simPose, ...poseOverride } : simPose
    onShutterFlash?.()
    const blob = await cameraRef.current?.capturePng()
    if (!blob) throw new Error('虚拟相机画布尚未就绪')
    const viewLabel = `${pose.layoutKey}:${carrier}_${pose.posture}_az${Math.round(pose.azimuthDeg)}`
    const form = new FormData()
    form.append(
      'image',
      new File([blob], `${carrier}_az${Math.round(pose.azimuthDeg)}.png`, { type: 'image/png' }),
    )
    form.append('view_label', viewLabel)
    form.append('origin_kind', carrier === 'arm' ? 'sim_arm' : 'sim_rover')
    form.append('layout_key', pose.layoutKey)
    form.append('sim_pose_json', JSON.stringify({ carrier, ...pose }))
    await scenesApi.uploadAsset(sceneId, form)
    invalidate()
    return viewLabel
  }

  async function handleSnapAndUpload() {
    if (disabled || capturing) return
    setCapturing(true)
    try {
      const label = await captureCurrentPose()
      toast.success(`快门已捕获并入库：${label}`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setCapturing(false)
    }
  }

  async function handleAutoCaptureSequence() {
    if (disabled || !nbvPlan || nbvPlan.steps.length === 0 || autoProgress) return
    setPlaying(false)
    cancelAutoRef.current = false
    const total = nbvPlan.steps.length
    setAutoProgress({ current: 0, total })

    let capturedCount = 0
    try {
      for (let i = 0; i < total; i++) {
        if (cancelAutoRef.current) break
        const st = nbvPlan.steps[i]
        const nextPose = {
          azimuthDeg: st.chosen_pose.azimuth_deg,
          distanceM: st.chosen_pose.radius_m,
          elevationDeg: elevationForStep(st),
          posture: postureForStep(st),
        }
        setActiveStep(i)
        updateSimPose(nextPose)
        setAutoProgress({ current: i + 1, total })
        // Wait for smooth kinematic damping to settle on target station
        await new Promise((r) => window.setTimeout(r, 680))
        if (cancelAutoRef.current) break
        await captureCurrentPose(nextPose)
        capturedCount++
      }
      if (cancelAutoRef.current) {
        toast.info(`已中止自动巡检连拍，共完成 ${capturedCount}/${total} 帧`)
      } else {
        toast.success(`NBV 自动巡检连拍完成：${capturedCount} 帧已全部加入底部胶片坞`)
      }
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setAutoProgress(null)
    }
  }

  const jointLabels = carrier === 'arm' ? JOINT_NAMES : ROVER_TELE_LABELS
  const jointValues = telemetry?.joints ?? [0, 0, 0, 0, 0, 0]

  return (
    <div className="space-y-3.5 text-xs text-[var(--st-ink)]">
      {/* Carrier Switcher */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--st-sub)]">
            01 · EMBODIED CARRIER
          </span>
          <span className="rounded-full border border-[var(--st-ice)]/30 bg-[var(--st-ice-soft)] px-2 py-0.5 font-mono text-[9.5px] text-[var(--st-ice)]">
            纯视觉 · 无抓取
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setPlaying(false)
              setCarrier('rover')
            }}
            className={`rounded-xl border px-3 py-2.5 text-left transition ${
              carrier === 'rover'
                ? 'border-[var(--st-ice)] bg-[var(--st-ice-soft)] text-[var(--st-ink)] shadow-[0_0_24px_-10px_var(--st-ice)]'
                : 'border-[var(--st-line)] bg-[var(--st-card)] text-[var(--st-sub)] hover:bg-[var(--st-card-hover)]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold">小车</span>
              <span className={`h-1.5 w-1.5 rounded-full ${carrier === 'rover' ? 'bg-[var(--st-ice)]' : 'bg-[var(--st-mute)]'}`} />
            </div>
            <div className="mt-0.5 font-mono text-[10px] opacity-80">STM32 2WD · 0.18↔0.36m</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setPlaying(false)
              setCarrier('arm')
            }}
            className={`rounded-xl border px-3 py-2.5 text-left transition ${
              carrier === 'arm'
                ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)] text-[var(--st-ink)] shadow-[0_0_24px_-10px_var(--st-accent)]'
                : 'border-[var(--st-line)] bg-[var(--st-card)] text-[var(--st-sub)] hover:bg-[var(--st-card-hover)]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold">6-DoF 机械臂</span>
              <span className={`h-1.5 w-1.5 rounded-full ${carrier === 'arm' ? 'bg-[var(--st-accent)]' : 'bg-[var(--st-mute)]'}`} />
            </div>
            <div className="mt-0.5 font-mono text-[10px] opacity-80">ANALYTIC IK · TITANIUM</div>
          </button>
        </div>

        {activeCarrierMeta && (
          <p className="rounded-lg border border-[var(--st-line)] bg-[var(--st-card)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--st-sub)]">
            {activeCarrierMeta.description}
          </p>
        )}
      </div>

      {/* Interactive 2D Polar Orbit Radar Pad */}
      <PolarOrbitPad
        azimuthDeg={simPose.azimuthDeg}
        elevationDeg={simPose.elevationDeg}
        distanceM={simPose.distanceM}
        exhibitYawDeg={simPose.exhibitYawDeg}
        carrier={carrier}
        nbvSteps={nbvPlan?.steps}
        activeStepIndex={activeStep}
        onChangePose={(az, el) =>
          updateSimPose({
            azimuthDeg: az,
            elevationDeg: el,
            posture:
              carrier === 'rover'
                ? el >= 24
                  ? 'raised'
                  : 'low'
                : el >= 35
                  ? 'overhead'
                  : el >= 20
                    ? 'mid'
                    : 'low',
          })
        }
        onSelectStep={(idx) => {
          setPlaying(false)
          jumpToStep(idx)
        }}
      />

      {/* Precision Vernier Sliders & Exhibit Pose */}
      <div className="st-card space-y-2.5 p-3">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--st-sub)]">
            02 · KINEMATIC VERNIER
          </span>
          <button
            type="button"
            onClick={() => cameraRef.current?.resetCamera()}
            className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--st-sub)] transition hover:text-[var(--st-ink)]"
          >
            <RotateCcw className="h-3 w-3" />
            重置视口 (R)
          </button>
        </div>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-[var(--st-sub)]">
            <span>环绕方位角 AZ</span>
            <span className="font-mono text-[var(--st-ink)] tabular-nums">{Math.round(simPose.azimuthDeg)}°</span>
          </div>
          <input
            type="range"
            min={0}
            max={359}
            step={1}
            value={Math.round(simPose.azimuthDeg)}
            onChange={(e) => updateSimPose({ azimuthDeg: Number(e.target.value) })}
            className="st-slider"
          />
        </label>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] text-[var(--st-sub)]">
              <span>仰角 EL</span>
              <span className="font-mono text-[var(--st-ink)] tabular-nums">{Math.round(simPose.elevationDeg)}°</span>
            </div>
            <input
              type="range"
              min={6}
              max={55}
              step={1}
              value={Math.round(simPose.elevationDeg)}
              onChange={(e) => {
                const v = Number(e.target.value)
                updateSimPose({
                  elevationDeg: v,
                  posture:
                    carrier === 'rover'
                      ? v >= 24
                        ? 'raised'
                        : 'low'
                      : v >= 35
                        ? 'overhead'
                        : v >= 20
                          ? 'mid'
                          : 'low',
                })
              }}
              className="st-slider"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] text-[var(--st-sub)]">
              <span>工作距 R</span>
              <span className="font-mono text-[var(--st-ink)] tabular-nums">{simPose.distanceM.toFixed(2)}m</span>
            </div>
            <input
              type="range"
              min={0.55}
              max={1.35}
              step={0.02}
              value={simPose.distanceM}
              onChange={(e) => updateSimPose({ distanceM: Number(e.target.value) })}
              className="st-slider"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <div>
            <label className="block font-mono text-[10px] text-[var(--st-sub)]">布景批次</label>
            <select
              value={simPose.layoutKey}
              onChange={(e) =>
                updateSimPose({
                  layoutKey: e.target.value,
                  exhibitYawDeg: e.target.value === 'layout_b' ? 45 : 0,
                })
              }
              className="st-input mt-1 w-full px-2 py-1 text-[11px]"
            >
              <option value="layout_a">layout_a (初始)</option>
              <option value="layout_b">layout_b (移位 45°)</option>
            </select>
          </div>
          <div>
            <label className="block font-mono text-[10px] text-[var(--st-sub)]">
              展品旋转 ({simPose.exhibitYawDeg}°)
            </label>
            <input
              type="range"
              min={-180}
              max={180}
              step={5}
              value={simPose.exhibitYawDeg}
              onChange={(e) => updateSimPose({ exhibitYawDeg: Number(e.target.value) })}
              className="st-slider mt-3"
            />
          </div>
        </div>

        {/* Live 6-Axis Joint Telemetry Micro-Grid */}
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          {jointLabels.map((lbl, idx) => {
            const deg = jointValues[idx] ?? 0
            const unit = carrier === 'arm' ? '°' : (ROVER_TELE_UNITS[idx] ?? '')
            const [min, max] = carrier === 'arm' ? [-180, 180] : (ROVER_TELE_RANGES[idx] ?? [-180, 180])
            const pct = Math.min(100, Math.max(8, ((deg - min) / Math.max(max - min, 1e-3)) * 100))
            return (
              <div key={lbl} className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] px-2 py-1">
                <div className="flex items-center justify-between font-mono text-[9px] text-[var(--st-sub)]">
                  <span>{lbl.split(' ')[0]}</span>
                  <span className="text-[var(--st-ink)] tabular-nums">{deg.toFixed(0)}{unit}</span>
                </div>
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[var(--st-line)]">
                  <div
                    className="h-full rounded-full transition-all duration-150"
                    style={{
                      width: `${pct}%`,
                      background: carrier === 'arm' ? 'var(--st-accent)' : 'var(--st-ice)',
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>

        <label className="block pt-0.5">
          <span className="font-mono text-[10px] text-[var(--st-sub)]">外挂自定义 GLB 载体 URL（可选）</span>
          <input
            type="text"
            value={customRobotGlbUrl ?? ''}
            onChange={(e) => setCustomRobotGlbUrl(e.target.value.trim() || null)}
            placeholder="留空启用内置精密 PBR 机械臂/小车载体"
            className="st-input mt-1 w-full px-2.5 py-1 font-mono text-[10.5px]"
          />
        </label>
      </div>

      {/* Primary Shutter Capture CTA */}
      <button
        type="button"
        disabled={disabled || capturing || Boolean(autoProgress)}
        onClick={() => void handleSnapAndUpload()}
        className="st-btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-xs tracking-wide"
      >
        <Camera className="h-3.5 w-3.5" />
        {capturing ? '正在捕获光学帧并上传…' : '眼在手快门拍摄并入库 (Space)'}
      </button>

      {/* Embodied-NBV Planner & Auto-Capture Sequence */}
      <div className="st-card space-y-3 p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--st-accent-ink)]">
            <Compass className="h-3.5 w-3.5" />
            03 · EMBODIED-NBV PLANNER
          </span>
          <label className="flex items-center gap-1.5 font-mono text-[10.5px] text-[var(--st-sub)]">
            预算
            <input
              type="number"
              min={2}
              max={24}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="st-input w-12 px-1.5 py-0.5 text-center font-mono text-[11px]"
            />
          </label>
        </div>

        <button
          type="button"
          disabled={planning || Boolean(autoProgress)}
          onClick={() => void handlePlanNbv()}
          className="st-btn-ghost flex w-full items-center justify-center gap-1.5 py-2 font-medium text-[var(--st-ink)]"
        >
          <Sparkles className="h-3.5 w-3.5 text-[var(--st-accent)]" />
          {planning ? '正在计算体素信息增益…' : '计算 NBV 主动观测轨迹'}
        </button>

        {nbvPlan && (
          <div className="space-y-2.5">
            {/* Key NBV Metrics */}
            <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[11px] tabular-nums">
              <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-1.5">
                <div className="text-[9.5px] text-[var(--st-sub)]">表面覆盖</div>
                <div className="mt-0.5 font-semibold text-[var(--st-lime)]">
                  {(nbvPlan.final_surface_recall * 100).toFixed(1)}%
                </div>
              </div>
              <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-1.5">
                <div className="text-[9.5px] text-[var(--st-sub)]">背面 07 靶</div>
                <div className="mt-0.5 font-semibold text-[var(--st-accent-ink)]">
                  {(nbvPlan.final_badge_recall * 100).toFixed(1)}%
                </div>
              </div>
              <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-1.5">
                <div className="text-[9.5px] text-[var(--st-sub)]">运动代价</div>
                <div className="mt-0.5 font-semibold text-[var(--st-ice)]">
                  {nbvPlan.total_motion_cost.toFixed(2)}
                </div>
              </div>
            </div>

            {/* One-Click Auto-Capture Along NBV Trajectory */}
            {nbvPlan.steps.length > 0 && (
              <div className="space-y-1.5">
                {autoProgress ? (
                  <button
                    type="button"
                    onClick={() => {
                      cancelAutoRef.current = true
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 py-2 font-mono text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/25"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    中止连拍 ({autoProgress.current}/{autoProgress.total} 拍摄中…)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void handleAutoCaptureSequence()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--st-lime)]/40 bg-[var(--st-lime-soft)] py-2 text-[11px] font-semibold text-[var(--st-lime)] transition hover:brightness-110 disabled:opacity-40"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    沿轨迹一键自动巡检连拍 ({nbvPlan.steps.length} 帧)
                  </button>
                )}

                {autoProgress && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--st-line)]">
                    <div
                      className="h-full rounded-full bg-[var(--st-lime)] transition-all duration-300"
                      style={{ width: `${(autoProgress.current / autoProgress.total) * 100}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* 30%-60% SfM Co-Visibility Safe Window Gauge */}
            {overlapPct !== null && (
              <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-2.5">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="text-[var(--st-sub)]">SfM 共视安全窗 (30–60%)</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                      overlapPct >= 30 && overlapPct <= 60
                        ? 'bg-[var(--st-lime-soft)] text-[var(--st-lime)]'
                        : overlapPct < 30
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-[var(--st-accent-soft)] text-[var(--st-accent-ink)]'
                    }`}
                  >
                    {overlapPct}% ·{' '}
                    {overlapPct >= 30 && overlapPct <= 60 ? '安全窗' : overlapPct < 30 ? '断链风险' : '冗余'}
                  </span>
                </div>
                <div className="relative mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--st-line)]">
                  <div
                    className="absolute inset-y-0 bg-[var(--st-lime)]/35 ring-1 ring-[var(--st-lime)]/60"
                    style={{ left: '30%', width: '30%' }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-1.5 -translate-x-1/2 rounded-full bg-[var(--st-ink)]"
                    style={{ left: `${Math.max(2, Math.min(98, overlapPct))}%` }}
                  />
                </div>
              </div>
            )}

            {/* Playback Stepper Controls */}
            {nbvPlan.steps.length > 0 && (
              <div className="flex items-center justify-between gap-1 rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false)
                    jumpToStep(activeStep - 1)
                  }}
                  className="inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-[11px] text-[var(--st-sub)] hover:bg-[var(--st-card-hover)] hover:text-[var(--st-ink)]"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  上一步
                </button>
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    playing
                      ? 'bg-[var(--st-accent-soft)] text-[var(--st-accent-ink)]'
                      : 'bg-[var(--st-card-hover)] text-[var(--st-ink)]'
                  }`}
                >
                  {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  {playing ? '暂停巡航' : '轨迹巡航'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false)
                    jumpToStep(activeStep + 1)
                  }}
                  className="inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-[11px] text-[var(--st-sub)] hover:bg-[var(--st-card-hover)] hover:text-[var(--st-ink)]"
                >
                  下一步
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="st-scroll max-h-36 space-y-1 overflow-y-auto pr-1">
              {nbvPlan.steps.map((st, idx) => (
                <button
                  key={st.step}
                  type="button"
                  onClick={() => {
                    setPlaying(false)
                    jumpToStep(idx)
                  }}
                  className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition ${
                    idx === activeStep
                      ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)] text-[var(--st-ink)]'
                      : 'border-transparent bg-[var(--st-input)] text-[var(--st-sub)] hover:border-[var(--st-line)] hover:text-[var(--st-ink)]'
                  }`}
                >
                  <span className="truncate font-medium">
                    #{st.step} {st.action}
                  </span>
                  <span className="ml-2 shrink-0 font-mono text-[10px] opacity-85 tabular-nums">
                    SfM {(st.sfm_overlap_ratio * 100).toFixed(0)}%
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
