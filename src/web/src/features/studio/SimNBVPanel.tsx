import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react'
import { toast } from 'sonner'
import type { VirtualCameraHandle } from '../../engine3d/VirtualCameraCanvas'
import { formatApiError, scenesApi, simApi } from '../../services/api/client'
import type { NBVStep } from '../../services/api/client'
import { useCarriers, useInvalidateScene } from '../../services/api/hooks'
import { useStudioStore } from '../../stores/useStudioStore'

function elevationForStep(step: NBVStep): number {
  if (step.chosen_pose.height_m >= 0.45) return 38
  if (step.chosen_pose.height_m >= 0.3) return 23
  return 10
}

function postureForStep(step: NBVStep): 'low' | 'mid' | 'overhead' | 'raised' {
  if (step.chosen_pose.posture === 'overhead') return 'overhead'
  if (step.chosen_pose.posture === 'raised') return 'raised'
  if (step.chosen_pose.posture === 'mid') return 'mid'
  return 'low'
}

export function SimNBVPanel({
  sceneId,
  disabled,
  cameraRef,
}: {
  sceneId: string
  disabled: boolean
  cameraRef: RefObject<VirtualCameraHandle | null>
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
    }, 1200)
    return () => window.clearInterval(timer)
  }, [playing, nbvPlan, activeStep, setActiveStep, updateSimPose])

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
        `Embodied-NBV 已规划 ${plan.selected_poses.length} 步，表面覆盖 ${(plan.final_surface_recall * 100).toFixed(1)}%`,
      )
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setPlanning(false)
    }
  }

  async function handleSnapAndUpload() {
    if (disabled) return
    setCapturing(true)
    try {
      const blob = await cameraRef.current?.capturePng()
      if (!blob) throw new Error('虚拟相机画布尚未就绪')
      const viewLabel = `${simPose.layoutKey}:${carrier}_${simPose.posture}_az${Math.round(simPose.azimuthDeg)}`
      const form = new FormData()
      form.append(
        'image',
        new File([blob], `${carrier}_az${Math.round(simPose.azimuthDeg)}.png`, { type: 'image/png' }),
      )
      form.append('view_label', viewLabel)
      form.append('origin_kind', carrier === 'arm' ? 'sim_arm' : 'sim_snake')
      form.append('layout_key', simPose.layoutKey)
      form.append('sim_pose_json', JSON.stringify({ carrier, ...simPose }))
      await scenesApi.uploadAsset(sceneId, form)
      invalidate()
      toast.success(`已从 ${carrier} 眼在手相机拍摄并上传：${viewLabel}`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setCapturing(false)
    }
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Carrier Switcher */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900">具身仿真载体</span>
          <span className="rounded border border-teal-200 bg-teal-50 px-2 py-0.5 font-mono text-[10px] font-medium text-teal-800">
            纯视觉 · 无抓取
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setPlaying(false)
              setCarrier('snake')
            }}
            className={`rounded-xl border px-3 py-2 text-left transition ${
              carrier === 'snake'
                ? 'border-teal-600 bg-teal-50/70 text-teal-950'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <div className="font-semibold">仿生蛇形载体</div>
            <div className="font-mono text-[10px] opacity-80">0.18m ↔ 0.36m</div>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false)
              setCarrier('arm')
            }}
            className={`rounded-xl border px-3 py-2 text-left transition ${
              carrier === 'arm'
                ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <div className="font-semibold">6-DoF 机械臂</div>
            <div className="font-mono text-[10px] opacity-80">low / mid / overhead</div>
          </button>
        </div>
        {activeCarrierMeta && (
          <p className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 text-[11px] leading-relaxed text-slate-600">
            {activeCarrierMeta.description}
          </p>
        )}
      </div>

      {/* Camera & Posture Controls */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900">机位与布景位姿</span>
          <button
            type="button"
            onClick={() => cameraRef.current?.resetCamera()}
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
          >
            <RotateCcw className="h-3 w-3" />
            重置观察视角
          </button>
        </div>

        <label className="block space-y-1">
          <div className="flex justify-between text-slate-600">
            <span>环绕方位角</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {simPose.azimuthDeg}°
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={345}
            step={15}
            value={simPose.azimuthDeg}
            onChange={(e) => updateSimPose({ azimuthDeg: Number(e.target.value) })}
            className="w-full accent-teal-700"
          />
        </label>

        <label className="block space-y-1">
          <div className="flex justify-between text-slate-600">
            <span>机位高度角 / 抬头仰角</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {simPose.elevationDeg}°
            </span>
          </div>
          <input
            type="range"
            min={6}
            max={55}
            step={1}
            value={simPose.elevationDeg}
            onChange={(e) =>
              updateSimPose({
                elevationDeg: Number(e.target.value),
                posture:
                  carrier === 'snake'
                    ? Number(e.target.value) >= 24
                      ? 'raised'
                      : 'low'
                    : Number(e.target.value) >= 35
                      ? 'overhead'
                      : Number(e.target.value) >= 20
                        ? 'mid'
                        : 'low',
              })
            }
            className="w-full accent-teal-700"
          />
        </label>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <div>
            <label className="block text-[11px] text-slate-500">采集布局批次</label>
            <select
              value={simPose.layoutKey}
              onChange={(e) =>
                updateSimPose({
                  layoutKey: e.target.value,
                  exhibitYawDeg: e.target.value === 'layout_b' ? 45 : 0,
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
            >
              <option value="layout_a">layout_a (初始)</option>
              <option value="layout_b">layout_b (移位后)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500">
              展品旋转 ({simPose.exhibitYawDeg}°)
            </label>
            <input
              type="range"
              min={-180}
              max={180}
              step={15}
              value={simPose.exhibitYawDeg}
              onChange={(e) => updateSimPose({ exhibitYawDeg: Number(e.target.value) })}
              className="mt-2.5 w-full accent-teal-700"
            />
          </div>
        </div>

        <label className="block pt-1">
          <span className="text-[11px] text-slate-500">外挂标准 GLB 载体模型 URL</span>
          <input
            type="text"
            value={customRobotGlbUrl ?? ''}
            onChange={(e) => setCustomRobotGlbUrl(e.target.value.trim() || null)}
            placeholder="留空使用内置多关节机械臂/蛇形几何"
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px]"
          />
        </label>
      </div>

      {/* Capture Action */}
      <button
        type="button"
        disabled={disabled || capturing}
        onClick={() => void handleSnapAndUpload()}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
      >
        <Camera className="h-3.5 w-3.5" />
        {capturing ? '正在拍摄并上传…' : '从虚拟载体视角拍摄并上传'}
      </button>

      {/* Embodied-NBV Planner */}
      <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/40 p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1 font-semibold text-teal-950">
            <Compass className="h-3.5 w-3.5 text-teal-700" />
            Embodied-NBV 规划
          </span>
          <label className="flex items-center gap-1 text-[11px] text-slate-600">
            预算
            <input
              type="number"
              min={2}
              max={24}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-12 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-center font-mono"
            />
          </label>
        </div>

        <button
          type="button"
          disabled={planning}
          onClick={() => void handlePlanNbv()}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 py-1.5 font-medium text-white transition hover:bg-teal-800 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {planning ? '正在计算体素信息增益…' : '运行 NBV 轨迹规划'}
        </button>

        {nbvPlan && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[11px] tabular-nums">
              <div className="rounded-lg border border-slate-200/80 bg-white p-1.5">
                <div className="text-[10px] text-slate-500">表面覆盖</div>
                <div className="font-semibold text-teal-700">
                  {(nbvPlan.final_surface_recall * 100).toFixed(1)}%
                </div>
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-white p-1.5">
                <div className="text-[10px] text-slate-500">背面 07 徽章</div>
                <div className="font-semibold text-amber-700">
                  {(nbvPlan.final_badge_recall * 100).toFixed(1)}%
                </div>
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-white p-1.5">
                <div className="text-[10px] text-slate-500">运动代价</div>
                <div className="font-semibold text-slate-800">
                  {nbvPlan.total_motion_cost.toFixed(2)}
                </div>
              </div>
            </div>

            {/* 30%-60% SfM Co-Visibility Safe Window Gauge */}
            {overlapPct !== null && (
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-700">SfM 共视安全窗 (30%–60%)</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                      overlapPct >= 30 && overlapPct <= 60
                        ? 'bg-emerald-50 text-emerald-700'
                        : overlapPct < 30
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {overlapPct}% ·{' '}
                    {overlapPct >= 30 && overlapPct <= 60
                      ? '安全窗内'
                      : overlapPct < 30
                        ? '断链风险'
                        : '视角冗余'}
                  </span>
                </div>
                <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  {/* 30% - 60% safe band */}
                  <div
                    className="absolute inset-y-0 bg-teal-500/25 ring-1 ring-teal-500/40"
                    style={{ left: '30%', width: '30%' }}
                  />
                  {/* Current pointer */}
                  <div
                    className="absolute top-0 bottom-0 w-1.5 -translate-x-1/2 rounded-full bg-slate-900"
                    style={{ left: `${Math.max(2, Math.min(98, overlapPct))}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between font-mono text-[9px] text-slate-400">
                  <span>0%</span>
                  <span className="text-teal-700">30% ── 安全区 ── 60%</span>
                  <span>100%</span>
                </div>
              </div>
            )}

            {/* Playback Stepper Controls */}
            {nbvPlan.steps.length > 0 && (
              <div className="flex items-center justify-between gap-1 rounded-lg border border-slate-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false)
                    jumpToStep(activeStep - 1)
                  }}
                  className="inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  上一步
                </button>
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    playing
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-slate-900 text-white hover:bg-teal-800'
                  }`}
                >
                  {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  {playing ? '暂停' : '步进播放'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false)
                    jumpToStep(activeStep + 1)
                  }}
                  className="inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                >
                  下一步
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="thin-scrollbar max-h-40 space-y-1 overflow-y-auto pr-1">
              {nbvPlan.steps.map((st, idx) => (
                <button
                  key={st.step}
                  type="button"
                  onClick={() => {
                    setPlaying(false)
                    jumpToStep(idx)
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[11px] transition ${
                    idx === activeStep
                      ? 'bg-teal-700 text-white'
                      : 'bg-white text-slate-700 hover:bg-slate-100'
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
