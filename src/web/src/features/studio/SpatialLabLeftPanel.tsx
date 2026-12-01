import type { RefObject } from 'react'
import {
  Activity,
  Box,
  Compass,
  Eye,
  EyeOff,
  Grid3X3,
  Layers,
  PictureInPicture2,
  RotateCcw,
  Route,
  Ruler,
  Scan,
  ShieldAlert,
  Target,
  Trash2,
} from 'lucide-react'
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type {
  RulerMeasurement,
  VirtualCameraHandle,
  VoxelCoverageReport,
} from '../../engine3d/VirtualCameraCanvas'
import { useStudioStore, type OcclusionMode } from '../../stores/useStudioStore'

interface SpatialLabLeftPanelProps {
  cameraRef: RefObject<VirtualCameraHandle | null>
  voxelReport: VoxelCoverageReport | null
  rulerHistory: RulerMeasurement[]
  activeMeasurement: RulerMeasurement | null
  onClearRulerHistory: () => void
  onFlyToBlindSpot: (azDeg: number, elDeg: number) => void
  onToggleTrajectory: () => void
}

function fovToFocalMm(fovDeg: number): number {
  // 35mm full-frame vertical sensor height = 24mm
  const rad = (fovDeg * Math.PI) / 180
  return Math.round(12 / Math.tan(rad / 2))
}

export function SpatialLabLeftPanel({
  cameraRef,
  voxelReport,
  rulerHistory,
  activeMeasurement,
  onClearRulerHistory,
  onFlyToBlindSpot,
  onToggleTrajectory,
}: SpatialLabLeftPanelProps) {
  const leftLabTab = useStudioStore((s) => s.leftLabTab)
  const setLeftLabTab = useStudioStore((s) => s.setLeftLabTab)
  const carrier = useStudioStore((s) => s.carrier)
  const setCarrier = useStudioStore((s) => s.setCarrier)
  const showVoxels = useStudioStore((s) => s.showVoxels)
  const setShowVoxels = useStudioStore((s) => s.setShowVoxels)
  const showGrid = useStudioStore((s) => s.showGrid)
  const setShowGrid = useStudioStore((s) => s.setShowGrid)
  const showFrustum = useStudioStore((s) => s.showFrustum)
  const setShowFrustum = useStudioStore((s) => s.setShowFrustum)
  const showTrajectory = useStudioStore((s) => s.showTrajectory)
  const pipVisible = useStudioStore((s) => s.pipVisible)
  const setPipVisible = useStudioStore((s) => s.setPipVisible)
  const occlusionMode = useStudioStore((s) => s.occlusionMode)
  const setOcclusionMode = useStudioStore((s) => s.setOcclusionMode)
  const cameraFov = useStudioStore((s) => s.cameraFov)
  const setCameraFov = useStudioStore((s) => s.setCameraFov)
  const rulerActive = useStudioStore((s) => s.rulerActive)
  const setRulerActive = useStudioStore((s) => s.setRulerActive)

  const chartData =
    voxelReport && voxelReport.history.length > 0
      ? voxelReport.history
      : [{ step: 0, label: '初始', coveragePct: 0, multiViewPct: 0, motionCost: 0 }]

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Top 3-Tab Switcher */}
      <div className="border-b border-[var(--st-line)] p-2.5">
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--st-input)] p-1 text-[10.5px] font-medium">
          <button
            type="button"
            onClick={() => setLeftLabTab('coverage')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${
              leftLabTab === 'coverage'
                ? 'st-pill-active'
                : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
            }`}
          >
            <Activity className="h-3 w-3" />
            覆盖诊断
          </button>
          <button
            type="button"
            onClick={() => setLeftLabTab('outliner')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${
              leftLabTab === 'outliner'
                ? 'st-pill-active'
                : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
            }`}
          >
            <Layers className="h-3 w-3" />
            实体大纲
          </button>
          <button
            type="button"
            onClick={() => setLeftLabTab('ruler')}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${
              leftLabTab === 'ruler'
                ? 'st-pill-active'
                : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
            }`}
          >
            <Ruler className="h-3 w-3" />
            激光测距
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="st-scroll flex-1 space-y-3 overflow-y-auto p-3 text-xs text-[var(--st-ink)]">
        {leftLabTab === 'coverage' && (
          <>
            {/* Live Voxel Coverage KPI Grid */}
            <div className="st-card space-y-2.5 p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-sub)]">
                  ORBITAL COVERAGE DIAL
                </span>
                <button
                  type="button"
                  onClick={() => setShowVoxels(!showVoxels)}
                  className={`st-btn-ghost inline-flex items-center gap-1 px-2 py-0.5 font-mono text-[9.5px] ${
                    showVoxels ? 'is-active' : ''
                  }`}
                >
                  {showVoxels ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
                  {showVoxels ? '光环开' : '光环关'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-center font-mono tabular-nums">
                <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] px-1.5 py-2">
                  <div className="text-[9px] text-[var(--st-sub)]">扇区覆盖</div>
                  <div className="mt-0.5 text-sm font-bold text-[var(--st-lime)]">
                    {voxelReport ? `${voxelReport.coveragePct.toFixed(0)}%` : '0%'}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] px-1.5 py-2">
                  <div className="text-[9px] text-[var(--st-sub)]">多视高置信</div>
                  <div className="mt-0.5 text-sm font-bold text-[var(--st-ice)]">
                    {voxelReport ? `${voxelReport.multiViewPct.toFixed(0)}%` : '0%'}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] px-1.5 py-2">
                  <div className="text-[9px] text-[var(--st-sub)]">盲区扇段</div>
                  <div className="mt-0.5 text-sm font-bold text-[var(--st-danger)]">
                    {voxelReport ? voxelReport.blindSpotCount : 0}
                  </div>
                </div>
              </div>

              {/* Coverage Ring Color Legend + Rear 07 Target Status */}
              <div className="flex items-center justify-between font-mono text-[9.5px] text-[var(--st-sub)]">
                <span className="inline-flex items-center gap-1">
                  <i className="h-2 w-2 rounded-full bg-[#e85d6c]" /> 盲区
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="h-2 w-2 rounded-full bg-[#e5a13e]" /> 单视
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="h-2 w-2 rounded-full bg-[#2ec4b6]" /> 多视
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                    voxelReport?.rearBadgeObserved
                      ? 'bg-[var(--st-lime-soft)] text-[var(--st-lime)]'
                      : 'bg-[var(--st-danger-soft)] text-[var(--st-danger)]'
                  }`}
                >
                  {voxelReport?.rearBadgeObserved ? '07靶已见' : '07靶盲区'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => cameraRef.current?.commitObservation()}
                  className="st-btn-ghost inline-flex items-center justify-center gap-1 py-1.5 text-[10.5px] font-medium"
                >
                  <Scan className="h-3 w-3 text-[var(--st-ice)]" />
                  扫描当前视域
                </button>
                <button
                  type="button"
                  onClick={() => cameraRef.current?.resetVoxels()}
                  className="st-btn-ghost inline-flex items-center justify-center gap-1 py-1.5 text-[10.5px] font-medium"
                >
                  <RotateCcw className="h-3 w-3 text-[var(--st-sub)]" />
                  重置覆盖环
                </button>
              </div>
            </div>

            {/* Real-Time Coverage Gain Curve */}
            <div className="st-card space-y-2 p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-sub)]">
                  INFORMATION GAIN CURVE
                </span>
                <span className="font-mono text-[9.5px] text-[var(--st-mute)]">
                  {chartData.length} 步
                </span>
              </div>
              <div className="h-[116px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
                    <defs>
                      <linearGradient id="stCovGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#6ee76a" stopOpacity={0.45} />
                        <stop offset="100%" stopColor="#6ee76a" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="step"
                      tick={{ fontSize: 9, fill: 'var(--st-mute)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 9, fill: 'var(--st-mute)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: 'var(--st-glass-strong)',
                        border: '1px solid var(--st-line-strong)',
                        borderRadius: 8,
                        fontSize: 10,
                        fontFamily: 'var(--mono)',
                        color: 'var(--st-ink)',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="coveragePct"
                      name="总覆盖率 %"
                      stroke="#6ee76a"
                      strokeWidth={2}
                      fill="url(#stCovGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="multiViewPct"
                      name="多视高置信 %"
                      stroke="#8fd3ff"
                      strokeWidth={1.5}
                      fill="none"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Smart Blind-Spot Advisor */}
            {voxelReport && (
              <div className="st-card space-y-2 p-3">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-accent-ink)]">
                  <Target className="h-3.5 w-3.5" />
                  BLIND-SPOT DIAGNOSTIC
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--st-sub)]">
                  {voxelReport.blindSectorLabel}
                </p>
                {voxelReport.blindSpotCount > 4 && (
                  <button
                    type="button"
                    onClick={() =>
                      onFlyToBlindSpot(voxelReport.suggestedAzimuthDeg, voxelReport.suggestedElevationDeg)
                    }
                    className="st-btn-primary flex w-full items-center justify-center gap-1.5 py-1.5 text-[11px]"
                  >
                    <Compass className="h-3.5 w-3.5" />
                    一键飞跃至补盲推荐位 ({voxelReport.suggestedAzimuthDeg}°)
                  </button>
                )}
              </div>
            )}

            {/* Occlusion Stress Test Module */}
            <div className="st-card space-y-2 p-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-sub)]">
                  <ShieldAlert className="h-3.5 w-3.5 text-[var(--st-accent)]" />
                  OCCLUSION STRESS TEST
                </span>
              </div>
              <p className="text-[10.5px] leading-relaxed text-[var(--st-sub)]">
                投放模拟遮挡障碍物，验证双载体如何通过绕障巡航与高空俯拍消除盲区。
              </p>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['none', '无遮挡'],
                    ['wall', '单侧挡板'],
                    ['pillars', '双柱遮挡'],
                  ] as [OcclusionMode, string][]
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setOcclusionMode(m)}
                    className={`rounded-lg border py-1.5 text-[10.5px] font-medium transition ${
                      occlusionMode === m
                        ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)] text-[var(--st-accent-ink)]'
                        : 'border-[var(--st-line)] bg-[var(--st-input)] text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {leftLabTab === 'outliner' && (
          <>
            {/* Optical Camera Sensor Parameters */}
            <div className="st-card space-y-2.5 p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-ice)]">
                  OPTICAL SENSOR · 相机内参
                </span>
                <span className="rounded bg-[var(--st-ice-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--st-ice)] tabular-nums">
                  {fovToFocalMm(cameraFov)}mm
                </span>
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-[var(--st-sub)]">
                  <span>视场角 FOV</span>
                  <span className="font-mono text-[var(--st-ink)] tabular-nums">{cameraFov}°</span>
                </div>
                <input
                  type="range"
                  min={28}
                  max={75}
                  step={1}
                  value={cameraFov}
                  onChange={(e) => setCameraFov(Number(e.target.value))}
                  className="st-slider"
                />
              </label>
              <div className="flex justify-between font-mono text-[9.5px] text-[var(--st-mute)]">
                <span>28° 长焦微距</span>
                <span>50° 标准</span>
                <span>75° 广角</span>
              </div>
            </div>

            {/* Rerun-Style Blueprint Entity Tree */}
            <div className="st-card space-y-1.5 p-3">
              <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-sub)]">
                SCENE BLUEPRINT · 空间实体树
              </div>

              <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-2">
                <div className="flex items-center justify-between text-[11px] font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <Box className="h-3.5 w-3.5 text-[var(--st-accent)]" />
                    双载体硬件平台
                  </span>
                  <span className="font-mono text-[9.5px] text-[var(--st-ice)]">
                    {carrier === 'arm' ? '6-DoF ARM' : 'STM32 ROVER'}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setCarrier('rover')}
                    className={`rounded-md py-1 text-[10px] font-medium transition ${
                      carrier === 'rover'
                        ? 'st-pill-active'
                        : 'bg-[var(--st-card)] text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                    }`}
                  >
                    STM32 平衡小车
                  </button>
                  <button
                    type="button"
                    onClick={() => setCarrier('arm')}
                    className={`rounded-md py-1 text-[10px] font-medium transition ${
                      carrier === 'arm'
                        ? 'st-pill-active'
                        : 'bg-[var(--st-card)] text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                    }`}
                  >
                    6-DoF 机械臂
                  </button>
                </div>
              </div>

              {[
                { label: '地面 360° 覆盖热力环', icon: Box, on: showVoxels, toggle: () => setShowVoxels(!showVoxels) },
                { label: '光学相机视锥体', icon: Scan, on: showFrustum, toggle: () => setShowFrustum(!showFrustum) },
                { label: 'NBV 轨迹与节点', icon: Route, on: showTrajectory, toggle: onToggleTrajectory },
                { label: '工程网格与方位盘', icon: Grid3X3, on: showGrid, toggle: () => setShowGrid(!showGrid) },
                { label: '眼在手 PiP 取景器', icon: PictureInPicture2, on: pipVisible, toggle: () => setPipVisible(!pipVisible) },
              ].map((item) => {
                const Icon = item.icon
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.toggle}
                    className="flex w-full items-center justify-between rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] px-2.5 py-2 text-left text-[11px] transition hover:border-[var(--st-line-strong)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon className={`h-3.5 w-3.5 ${item.on ? 'text-[var(--st-ice)]' : 'text-[var(--st-mute)]'}`} />
                      <span className={item.on ? 'text-[var(--st-ink)]' : 'text-[var(--st-mute)] line-through'}>
                        {item.label}
                      </span>
                    </span>
                    {item.on ? (
                      <Eye className="h-3.5 w-3.5 text-[var(--st-lime)]" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 text-[var(--st-mute)]" />
                    )}
                  </button>
                )
              })}
            </div>
          </>
        )}

        {leftLabTab === 'ruler' && (
          <>
            <div className="st-card space-y-2.5 p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-lime)]">
                  3D LASER RULER · 空间测距
                </span>
                <span className="font-mono text-[9.5px] text-[var(--st-mute)]">MM PRECISION</span>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--st-sub)]">
                开启测距后，在 3D 视口内依次点击任意两个表面点（A → B），即可实时标出空间欧氏距离与三轴分量。
              </p>

              <button
                type="button"
                onClick={() => setRulerActive(!rulerActive)}
                className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                  rulerActive ? 'st-btn-danger' : 'st-btn-primary'
                }`}
              >
                <Ruler className="h-3.5 w-3.5" />
                {rulerActive ? '退出激光测距模式（点击画布中…）' : '开启 3D 激光测距模式'}
              </button>
            </div>

            {activeMeasurement ? (
              <div className="st-card space-y-2.5 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-[var(--st-sub)]">当前测距 #{activeMeasurement.id}</span>
                  <button
                    type="button"
                    onClick={() => cameraRef.current?.clearRuler()}
                    className="font-mono text-[10px] text-[var(--st-danger)] hover:underline"
                  >
                    清除标线
                  </button>
                </div>
                <div className="rounded-xl border border-[var(--st-lime)]/35 bg-[var(--st-lime-soft)] px-3 py-2.5 text-center font-mono tabular-nums">
                  <div className="text-xl font-bold text-[var(--st-lime)]">
                    {activeMeasurement.distanceMm.toFixed(1)} <span className="text-xs font-normal">mm</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-[var(--st-sub)]">
                    {(activeMeasurement.distanceMm / 10).toFixed(2)} cm · 欧氏空间直距
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10px] tabular-nums">
                  <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] py-1.5">
                    <div className="text-[9px] text-[var(--st-mute)]">ΔX</div>
                    <div>{activeMeasurement.dxMm.toFixed(1)}</div>
                  </div>
                  <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] py-1.5">
                    <div className="text-[9px] text-[var(--st-mute)]">ΔY</div>
                    <div>{activeMeasurement.dyMm.toFixed(1)}</div>
                  </div>
                  <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] py-1.5">
                    <div className="text-[9px] text-[var(--st-mute)]">ΔZ</div>
                    <div>{activeMeasurement.dzMm.toFixed(1)}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[var(--st-line)] p-4 text-center font-mono text-[10.5px] text-[var(--st-mute)]">
                {rulerActive ? '请在三维画布中点击第 1 个端点 A，再点击第 2 个端点 B…' : '尚未进行空间测距'}
              </div>
            )}

            {rulerHistory.length > 0 && (
              <div className="st-card space-y-2 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-[var(--st-sub)]">
                    测距记录 ({rulerHistory.length})
                  </span>
                  <button
                    type="button"
                    onClick={onClearRulerHistory}
                    className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--st-sub)] hover:text-[var(--st-danger)]"
                  >
                    <Trash2 className="h-3 w-3" />
                    清空
                  </button>
                </div>
                <div className="space-y-1 font-mono text-[10.5px] tabular-nums">
                  {rulerHistory.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] px-2.5 py-1.5"
                    >
                      <span className="text-[var(--st-sub)]">#{m.id} A→B</span>
                      <span className="font-semibold text-[var(--st-lime)]">{m.distanceMm.toFixed(1)} mm</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
