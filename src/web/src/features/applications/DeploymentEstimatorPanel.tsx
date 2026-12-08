import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  Compass,
  Cpu,
  HardDrive,
  Layers,
  LogIn,
  SlidersHorizontal,
  Sparkles,
  Target,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { toast } from 'sonner'
import {
  applicationsApi,
  formatApiError,
  type ApplicationScenario,
  type CarrierMode,
  type ComputeMode,
  type DeploymentEstimate,
  type HardwareTier,
} from '../../services/api/client'
import { useCurrentUser } from '../../services/api/hooks'
import { useStudioStore } from '../../stores/useStudioStore'

interface DeploymentEstimatorPanelProps {
  scenarios: ApplicationScenario[]
  initialScenarioId: string
  onPlanSaved: () => void
}

interface ParadigmStage {
  id: string
  step: string
  title: string
  tag: string
  round1Evidence: string
  round2Innovation: string
  metricBadge: string
}

const VALUE_PILLARS = [
  {
    code: 'FINDING 01',
    metric: '+2.57 dB',
    sub: '算法调优收益的 2.9× · 10 房 10/10 SSIM 领先',
    title: '分散覆盖选视打破采集瓶颈',
    detail: '第一轮 91 项 H200 消融证明：同样视角预算下，主动分散选视对最终三维画质的贡献远高于单纯更换 3DGS 训练器。',
  },
  {
    code: 'FINDING 02',
    metric: '+12.59 dB',
    sub: '双高度交替 +6.29 dB · 几何 zMAE 下降 79%',
    title: '双高度与俯仰角解耦顶部盲区',
    detail: '针对两轮平衡小车低机位痛点，引入双高度与抬头俯仰组合后，上方管线与展柜顶部的三维表面召回率显著跃升。',
  },
  {
    code: 'FINDING 03',
    metric: '+3.70 dB',
    sub: '400 步 DA3 保边净化 + Sim3 严格对齐',
    title: 'DA3 几何先验无损注入稀疏视角',
    detail: '过滤深度边缘飞点并做 Sim3 尺度刚体对齐，在弱纹理走廊与稀疏视角下为 3DGS 提供高质量初始三维点云骨架。',
  },
  {
    code: 'FINDING 04',
    metric: '13× 压缩',
    sub: '26.86 MiB → 1.89 MiB · 10 Mb/s 秒级首帧',
    title: '端云协同 SOG 浏览器实时交付',
    detail: '打通「实体小车驻停采图 → 端/云 3DGS 重建 → PlayCanvas SOG 压缩 → 公开展厅交互漫游」完整平台闭环。',
  },
] as const

const PARADIGM_STAGES: ParadigmStage[] = [
  {
    id: 'rover-capture',
    step: 'MODULE 01',
    title: '零齿隙驻停采集',
    tag: 'YuXBai + SJCAM C100+',
    round1Evidence: '第一轮实拍与位姿敏感实验定位了 0.8° / 8 mm 临界误差边界：运动拖影与底盘晃动会直接拖垮 COLMAP 注册率。',
    round2Innovation: '采用万宝至 100 线无刷直驱电机消除减速箱回程间隙，结合 MPU-6050 DMP 稳态窗口触发 4K 独立录影，显著压低废片率。',
    metricBadge: '姿态收敛 < 0.8 s',
  },
  {
    id: 'embodied-nbv',
    step: 'MODULE 02',
    title: 'Embodied-NBV 共视锁控',
    tag: '主动视角规划',
    round1Evidence: '10 房 MuSHRoom 确认集 10/10 证明：分散覆盖选视带来 +2.57 dB 增益，优于单纯训练算法改进（2.9× 倍率）。',
    round2Innovation: '第二轮将信息增益选点与 SfM 30%–60% 共视安全窗联合约束，规划小车蓝牙定步距驻停序列与双高度补拍位。',
    metricBadge: '30%–60% 共视安全窗',
  },
  {
    id: 'se-gate',
    step: 'MODULE 03',
    title: 'B1 SE-Gate 三态证据分流',
    tag: '冻结 DA3 先验 + Opt A 自适应',
    round1Evidence: '纯均匀注入 DA3 在遮挡边界、玻璃/透明水瓶与瓷砖反光处会引入误导性深度监督（放行冲突会导致 -1.98 dB 崩溃）。',
    round2Innovation: '在 0 参数下基于有向对数残差、视差带通与光度一致性实现度量证实/序数约束/冲突否决三态分流，并以 Opt A 解决低重叠饥饿。',
    metricBadge: '反证避坑 +1.98 dB',
  },
  {
    id: 'se-dgs-dmos',
    step: 'MODULE 04',
    title: 'B2 协同退火 + DMOS 3DGS',
    tag: 'SE-DGS v1.5 核心模型层',
    round1Evidence: '第一轮仅依赖单一强度深度监督无法兼顾强遮挡锐度与低重叠房间泛化，且顶部易出现不透明拉丝。',
    round2Innovation: '引入 B2 在线协同退火门控（η_max=0.70）联合度量 Huber + 多步长序数铰链 + 边缘法向（0.01），经 62 组 Pro 6000/T4 实跑定版。',
    metricBadge: '+1.45 dB / -43.2% MAE',
  },
  {
    id: 'sog-delivery',
    step: 'MODULE 05',
    title: 'SOG 13× 轻量化展厅交付',
    tag: 'Track B 云端与域名',
    round1Evidence: '原始 PLY 点云动辄数十 MB 难以在普通浏览器或评审现场流畅打开，成为三维成果应用落地的最后一公里阻力。',
    round2Innovation: '结合 PlayCanvas SOG 压缩（440 KB–1.89 MiB）与 Track B 云端容器 + 正式 HTTPS 域名架构，实现跨终端一键评审与共享。',
    metricBadge: '10 Mb/s 秒级首帧',
  },
]

const CARRIER_OPTIONS: Array<{ id: CarrierMode; label: string; desc: string }> = [
  { id: 'rover_physical', label: '实体平衡小车（主力落地）', desc: '无刷直驱底盘 + MPU-6050 稳态驻停 + 独立 4K 视觉载荷' },
  { id: 'hybrid_coop', label: '实采数据与消融对照', desc: '冻结多视角实拍与留出帧，横向评测初始化与新范式模块' },
  { id: 'arm_virtual', label: '六轴机械臂虚拟工位（拓展）', desc: '零硬件投入在工作台内预演 6-DoF 眼在手视角规划与轨迹' },
]

const TIER_OPTIONS: Array<{ id: HardwareTier; label: string }> = [
  { id: 'edu_budget', label: '基础无刷平衡车 + SJCAM C100+ 4K 单目套件' },
  { id: 'standard_rover', label: '展厅文博进阶套件（偏振滤镜 + 俯仰云台）' },
  { id: 'pro_panoramic', label: '受限走廊双高度碳杆 + 超广角运维套件' },
  { id: 'virtual_sim_only', label: '6-DoF 纯虚拟仿真工位（平台内置解析 IK）' },
]

export function DeploymentEstimatorPanel({
  scenarios,
  initialScenarioId,
  onPlanSaved,
}: DeploymentEstimatorPanelProps) {
  const { data: user } = useCurrentUser()
  const openAuth = useStudioStore((s) => s.openAuth)

  const [activeStageId, setActiveStageId] = useState<string>(PARADIGM_STAGES[2].id)
  const [scenarioId, setScenarioId] = useState(initialScenarioId)
  const [carrierMode, setCarrierMode] = useState<CarrierMode>('rover_physical')
  const [hardwareTier, setHardwareTier] = useState<HardwareTier>('standard_rover')
  const [computeMode, setComputeMode] = useState<ComputeMode>('local_4060')
  const [areaSqm, setAreaSqm] = useState(36)
  const [targetViews, setTargetViews] = useState(32)
  const [hasPanoramic, setHasPanoramic] = useState(true)

  const [estimate, setEstimate] = useState<DeploymentEstimate | null>(null)
  const [estimating, setEstimating] = useState(false)
  const [estimateError, setEstimateError] = useState('')
  const [retryCount, setRetryCount] = useState(0)

  const [planTitle, setPlanTitle] = useState('')
  const [planNotes, setPlanNotes] = useState('')
  const [saving, setSaving] = useState(false)

  const activeStage = PARADIGM_STAGES.find((s) => s.id === activeStageId) ?? PARADIGM_STAGES[0]

  // Sync defaults when scenario switches from parent blueprint
  useEffect(() => {
    const matched = scenarios.find((s) => s.scenario_id === initialScenarioId)
    if (!matched) return
    setScenarioId(matched.scenario_id)
    setCarrierMode(matched.carrier_mode)
    setHardwareTier(matched.recommended_tier)
    setComputeMode(matched.recommended_compute)
    setAreaSqm(Math.round(matched.recommended_area_sqm))
    setTargetViews(matched.recommended_views)
    setHasPanoramic(matched.recommended_tier === 'pro_panoramic')
    setPlanTitle(`${matched.code} ${matched.title.slice(0, 18)}验证任务`)
  }, [initialScenarioId, scenarios])

  // Query backend engineering simulator on parameter changes
  useEffect(() => {
    if (!scenarioId) return
    let cancelled = false
    setEstimating(true)
    setEstimate(null)
    setEstimateError('')
    const timer = window.setTimeout(() => {
      applicationsApi
        .estimate({
          scenario_id: scenarioId,
          carrier_mode: carrierMode,
          hardware_tier: hardwareTier,
          compute_mode: computeMode,
          area_sqm: areaSqm,
          target_views: targetViews,
          has_panoramic_camera: hasPanoramic,
        })
        .then((res) => {
          if (!cancelled) setEstimate(res)
        })
        .catch((err) => {
          if (!cancelled) setEstimateError(formatApiError(err))
        })
        .finally(() => {
          if (!cancelled) setEstimating(false)
        })
    }, 120)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [scenarioId, carrierMode, hardwareTier, computeMode, areaSqm, targetViews, hasPanoramic, retryCount])

  const handleCarrierSwitch = (mode: CarrierMode) => {
    setCarrierMode(mode)
    if (mode === 'arm_virtual') {
      setHardwareTier('virtual_sim_only')
      setHasPanoramic(false)
    } else if (hardwareTier === 'virtual_sim_only') {
      setHardwareTier('standard_rover')
    }
  }

  const handleSavePlan = async () => {
    if (!user) {
      openAuth('login')
      return
    }
    const cleanTitle = planTitle.trim()
    if (cleanTitle.length < 2) {
      toast.error('请填写至少 2 个字的任务名称')
      return
    }
    setSaving(true)
    try {
      await applicationsApi.createPlan({
        scenario_id: scenarioId,
        title: cleanTitle,
        carrier_mode: carrierMode,
        hardware_tier: hardwareTier,
        compute_mode: computeMode,
        area_sqm: areaSqm,
        target_views: targetViews,
        has_panoramic_camera: hasPanoramic,
        notes: planNotes.trim(),
      })
      toast.success('已保存至团队验证任务，可在路线面板一键创建工作台场景')
      setPlanNotes('')
      onPlanSaved()
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setSaving(false)
    }
  }

  const scenarioCompareData = scenarios.map((item) => ({
    scenario_id: item.scenario_id,
    title: item.title,
    recommended_views: item.recommended_views,
    recommended_area_sqm: item.recommended_area_sqm,
  }))

  return (
    <div className="space-y-6">
      {/* ── PART A: Round-1 Verified Value & Round-2 Active-Purified-GS New Paradigm ── */}
      <section className="ap-card p-6 sm:p-7 space-y-6" aria-label="首轮消融价值与第二轮新范式结构">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--ap-line)' }}>
          <div>
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider" style={{ color: 'var(--ap-accent)' }}>
              <Sparkles className="h-4 w-4" />
              PLATFORM VALUE & ROUND-2 PARADIGM · 核心技术价值与新范式重组
            </div>
            <h3 className="mt-1 text-xl font-semibold" style={{ color: 'var(--ap-ink)' }}>
              从第一轮 91 项消融实证走向「Active-Purified-GS」新范式
            </h3>
            <p className="mt-1 text-xs leading-relaxed max-w-3xl" style={{ color: 'var(--ap-sub)' }}>
              平台并非单点算法堆砌，而是基于第一轮 H200 对照实验的量化归因，将主动选视、几何先验净化、位姿精修与轻量化流式压缩重组为一套面向实体小车的通用三维感知范式。
            </p>
          </div>
          <span className="ap-badge ap-badge--hybrid">
            Round-1 实证驱动 → Round-2 模块重组
          </span>
        </div>

        {/* 4 Verified Breakthrough Pillars */}
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {VALUE_PILLARS.map((pillar) => (
            <article
              key={pillar.code}
              className="rounded-2xl p-4 border flex flex-col justify-between gap-2.5"
              style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}
            >
              <div>
                <div className="font-mono text-[10px] font-semibold tracking-wider" style={{ color: 'var(--ap-mute)' }}>
                  {pillar.code}
                </div>
                <div className="mt-1 font-mono text-2xl font-bold tracking-tight" style={{ color: 'var(--ap-accent)' }}>
                  {pillar.metric}
                </div>
                <div className="mt-0.5 text-[11px] font-medium" style={{ color: 'var(--ap-emerald)' }}>
                  {pillar.sub}
                </div>
                <h4 className="mt-2.5 text-sm font-semibold" style={{ color: 'var(--ap-ink)' }}>
                  {pillar.title}
                </h4>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--ap-sub)' }}>
                  {pillar.detail}
                </p>
              </div>
            </article>
          ))}
        </div>

        {/* Interactive 5-Module New Paradigm Pipeline */}
        <div className="rounded-2xl p-4 sm:p-5 border space-y-4" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--ap-ink)' }}>
              <Layers className="h-4 w-4" style={{ color: 'var(--ap-accent)' }} />
              Active-Purified-GS 五段重组新范式（点击任一模块查看第一轮依据与第二轮创新）
            </div>
            <span className="font-mono text-[11px]" style={{ color: 'var(--ap-mute)' }}>
              {activeStage.step} · {activeStage.metricBadge}
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5" role="group" aria-label="新范式模块切换">
            {PARADIGM_STAGES.map((stage) => {
              const selected = stage.id === activeStageId
              return (
                <button
                  key={stage.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setActiveStageId(stage.id)}
                  className="text-left rounded-xl p-3 border transition cursor-pointer"
                  style={{
                    borderColor: selected ? 'var(--ap-accent)' : 'var(--ap-line)',
                    background: selected ? 'var(--ap-accent-soft)' : 'var(--ap-surface)',
                  }}
                >
                  <div className="font-mono text-[10px] font-bold" style={{ color: 'var(--ap-accent)' }}>
                    {stage.step}
                  </div>
                  <div className="mt-1 text-xs font-semibold leading-snug" style={{ color: 'var(--ap-ink)' }}>
                    {stage.title}
                  </div>
                  <div className="mt-1 text-[11px] truncate" style={{ color: 'var(--ap-sub)' }}>
                    {stage.tag}
                  </div>
                </button>
              )
            })}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl p-3.5 border" style={{ background: 'var(--ap-surface)', borderColor: 'var(--ap-line)' }}>
              <div className="text-[11px] font-mono font-semibold uppercase tracking-wider" style={{ color: 'var(--ap-mute)' }}>
                ROUND-1 ABLATION BASIS · 第一轮消融实证依据
              </div>
              <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--ap-sub)' }}>
                {activeStage.round1Evidence}
              </p>
            </div>
            <div className="rounded-xl p-3.5 border" style={{ background: 'var(--ap-surface)', borderColor: 'var(--ap-line-strong)' }}>
              <div className="text-[11px] font-mono font-semibold uppercase tracking-wider" style={{ color: 'var(--ap-accent)' }}>
                ROUND-2 RECOMBINATION · 第二轮模块重组创新
              </div>
              <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--ap-ink)' }}>
                {activeStage.round2Innovation}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── PART B: Capture & 3DGS Reconstruction Task Planner (Pure Engineering — Zero Pricing) ── */}
      <section className="grid gap-6 lg:grid-cols-12" aria-label="空间采集与重建任务规划器">
        {/* Left: Configuration Form */}
        <div className="ap-card p-6 lg:col-span-5 flex flex-col gap-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider" style={{ color: 'var(--ap-accent)' }}>
              <SlidersHorizontal className="h-4 w-4" />
              RECONSTRUCTION MISSION PLANNER
            </div>
            <h3 className="mt-1 text-lg font-semibold" style={{ color: 'var(--ap-ink)' }}>
              采集与重建任务参数模拟器
            </h3>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--ap-sub)' }}>
              按应用场景、载体形态、视角预算与算力节点预演预期画质（PSNR / SSIM）、覆盖率、SOG 体积与端到端耗时，并可保存为团队验证任务直接进入空间工作台。
            </p>
          </div>

          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--ap-sub)' }}>
                目标应用场景模板
              </span>
              <select
                aria-label="目标应用场景模板"
                className="ap-input"
                value={scenarioId}
                onChange={(e) => {
                  const next = scenarios.find((s) => s.scenario_id === e.target.value)
                  setScenarioId(e.target.value)
                  if (next) {
                    setCarrierMode(next.carrier_mode)
                    setHardwareTier(next.recommended_tier)
                    setComputeMode(next.recommended_compute)
                    setAreaSqm(Math.round(next.recommended_area_sqm))
                    setTargetViews(next.recommended_views)
                    setHasPanoramic(next.recommended_tier === 'pro_panoramic')
                    setPlanTitle(`${next.code} ${next.title.slice(0, 18)}验证任务`)
                  }
                }}
              >
                {scenarios.map((s) => (
                  <option key={s.scenario_id} value={s.scenario_id}>
                    {s.code} · {s.title}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--ap-sub)' }}>
                载体作业形态
              </span>
              <div className="grid gap-2">
                {CARRIER_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleCarrierSwitch(opt.id)}
                    aria-pressed={carrierMode === opt.id}
                    className="text-left rounded-xl px-3.5 py-2.5 border transition cursor-pointer"
                    style={{
                      borderColor: carrierMode === opt.id ? 'var(--ap-accent)' : 'var(--ap-line)',
                      background: carrierMode === opt.id ? 'var(--ap-accent-soft)' : 'var(--ap-bg)',
                    }}
                  >
                    <div className="text-xs font-semibold" style={{ color: 'var(--ap-ink)' }}>
                      {opt.label}
                    </div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'var(--ap-sub)' }}>
                      {opt.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium" style={{ color: 'var(--ap-sub)' }}>
                  采集载荷套件配置
                </span>
                <select
                  aria-label="采集载荷套件配置"
                  className="ap-input"
                  value={hardwareTier}
                  onChange={(e) => setHardwareTier(e.target.value as HardwareTier)}
                >
                  {TIER_OPTIONS.filter((opt) => (opt.id === 'virtual_sim_only') === (carrierMode === 'arm_virtual')).map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium" style={{ color: 'var(--ap-sub)' }}>
                  重建算力后端
                </span>
                <select
                  aria-label="重建算力后端"
                  className="ap-input"
                  value={computeMode}
                  onChange={(e) => setComputeMode(e.target.value as ComputeMode)}
                >
                  <option value="local_4060">本机 RTX 4060 (8 GB)</option>
                  <option value="cloud_h200">云端 H200 Worker</option>
                </select>
              </label>
            </div>

            <div className="space-y-3 rounded-xl p-3.5 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span style={{ color: 'var(--ap-sub)' }}>作业空间面积</span>
                  <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--ap-accent)' }}>
                    {areaSqm} m²
                  </span>
                </div>
                <input
                  aria-label="作业空间面积"
                  type="range"
                  min={2}
                  max={200}
                  step={2}
                  value={areaSqm}
                  onChange={(e) => setAreaSqm(Number(e.target.value))}
                  className="ap-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span style={{ color: 'var(--ap-sub)' }}>目标采集视角数</span>
                  <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--ap-accent)' }}>
                    {targetViews} 帧
                  </span>
                </div>
                <input
                  aria-label="目标采集视角数"
                  type="range"
                  min={12}
                  max={160}
                  step={4}
                  value={targetViews}
                  onChange={(e) => setTargetViews(Number(e.target.value))}
                  className="ap-slider"
                />
              </div>

              <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
                <span className="text-xs" style={{ color: 'var(--ap-sub)' }}>
                  启用广角 / 全景视场增强（提升走廊回环与共视覆盖）
                </span>
                <input
                  type="checkbox"
                  checked={hasPanoramic}
                  disabled={carrierMode === 'arm_virtual'}
                  onChange={(e) => setHasPanoramic(e.target.checked)}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>
            </div>
          </div>

          {/* Save Task Section */}
          <div className="pt-4 border-t space-y-2.5" style={{ borderColor: 'var(--ap-line)' }}>
            <div className="text-xs font-semibold" style={{ color: 'var(--ap-ink)' }}>
              保存为团队验证任务（可一键生成空间工作台场景）
            </div>
            <input
              aria-label="方案名称"
              className="ap-input"
              placeholder="例如：图书馆二层小车首轮巡检验证任务"
              value={planTitle}
              onChange={(e) => setPlanTitle(e.target.value)}
            />
            <textarea
              aria-label="工程备注"
              className="ap-input min-h-[64px] resize-y"
              placeholder="补充现场光照、通道净空、初始化对照目标等备注（可选）"
              value={planNotes}
              onChange={(e) => setPlanNotes(e.target.value)}
            />
            <button
              type="button"
              className="ap-btn-primary w-full"
              onClick={handleSavePlan}
              disabled={saving || estimating || !estimate}
            >
              {user ? <BookmarkPlus className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
              {saving
                ? '正在持久化保存…'
                : user
                  ? '保存至团队验证任务'
                  : '登录 / 一键演示登录后保存任务'}
            </button>
          </div>
        </div>

        {/* Right: Computed Reconstruction Quality & Turnaround Forecast */}
        <div className="ap-card p-6 lg:col-span-7 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider" style={{ color: 'var(--ap-mute)' }}>
                RECONSTRUCTION QUALITY & PROTOCOL FORECAST
              </div>
              <h3 className="mt-0.5 text-lg font-semibold" style={{ color: 'var(--ap-ink)' }}>
                {scenarios.find((item) => item.scenario_id === scenarioId)?.title ?? '场景重建预演'}
              </h3>
            </div>
            {estimate && (
              <span
                className={
                  estimate.feasibility_level === 'ready_now'
                    ? 'ap-badge ap-badge--physical'
                    : estimate.feasibility_level === 'sim_first'
                      ? 'ap-badge ap-badge--virtual'
                      : 'ap-badge ap-badge--warn'
                }
              >
                {estimate.feasibility_label}
              </span>
            )}
          </div>

          {estimate ? (
            <>
              {/* 4 Pure Technical KPI Tiles (ZERO Pricing / Cost Cards) */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl p-3.5 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
                  <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--ap-mute)' }}>
                    <Target className="h-3.5 w-3.5" style={{ color: 'var(--ap-accent)' }} />
                    经验估算画质范围（非实测）
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--ap-accent)' }}>
                    约 {(estimate.expected_psnr_db - 1.0).toFixed(1)}–{(estimate.expected_psnr_db + 1.0).toFixed(1)} dB
                  </div>
                  <div className="text-[11px] font-mono" style={{ color: 'var(--ap-sub)' }}>
                    估算 SSIM ≈ {estimate.expected_ssim.toFixed(2)}（按视角密度换算）
                  </div>
                </div>

                <div className="rounded-xl p-3.5 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
                  <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--ap-mute)' }}>
                    <Compass className="h-3.5 w-3.5" style={{ color: 'var(--ap-emerald)' }} />
                    表面覆盖与 NBV
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--ap-emerald)' }}>
                    {estimate.expected_coverage_pct}%
                  </div>
                  <div className="text-[11px] font-mono" style={{ color: 'var(--ap-sub)' }}>
                    NBV 关键位 {estimate.recommended_nbv_budget} 帧
                  </div>
                </div>

                <div className="rounded-xl p-3.5 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
                  <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--ap-mute)' }}>
                    <Clock className="h-3.5 w-3.5" style={{ color: 'var(--ap-violet)' }} />
                    端到端作业周期
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--ap-ink)' }}>
                    {estimate.total_turnaround_minutes} min
                  </div>
                  <div className="text-[11px] font-mono" style={{ color: 'var(--ap-sub)' }}>
                    采集 {estimate.capture_minutes}m · 重建 {estimate.recon_minutes}m
                  </div>
                </div>

                <div className="rounded-xl p-3.5 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
                  <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--ap-mute)' }}>
                    <HardDrive className="h-3.5 w-3.5" style={{ color: 'var(--ap-accent-2)' }} />
                    SOG 轻量化资产
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--ap-ink)' }}>
                    {estimate.estimated_sog_mb} MB
                  </div>
                  <div className="text-[11px] font-mono" style={{ color: 'var(--ap-sub)' }}>
                    10Mb/s 首帧 {estimate.first_frame_load_sec_10mbps}s
                  </div>
                </div>
              </div>

              {/* Multi-Scenario View Budget & Spatial Coverage Chart (Pure Technical Metrics) */}
              <div className="rounded-xl p-4 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="text-xs font-semibold" style={{ color: 'var(--ap-ink)' }}>
                    各典型应用场景推荐采集视角规模对比
                  </div>
                  <div className="text-xs font-mono" style={{ color: 'var(--ap-accent)' }}>
                    推荐视角数（帧）· 高亮为当前选中场景
                  </div>
                </div>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={scenarioCompareData}
                      layout="vertical"
                      margin={{ top: 6, right: 24, left: 12, bottom: 6 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 11, fill: 'var(--ap-sub)' }}
                        tickFormatter={(v) => `${Number(v)} 帧`}
                      />
                      <YAxis
                        type="category"
                        dataKey="title"
                        width={118}
                        tick={{ fontSize: 11, fill: 'var(--ap-ink)' }}
                      />
                      <Tooltip
                        formatter={(val) => [`${Number(val)} 帧`, '推荐采集视角']}
                        contentStyle={{
                          background: 'var(--ap-surface)',
                          border: '1px solid var(--ap-line-strong)',
                          borderRadius: '10px',
                          color: 'var(--ap-ink)',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="recommended_views" radius={[0, 8, 8, 0]} barSize={16}>
                        {scenarioCompareData.map((entry) => (
                          <Cell
                            key={entry.scenario_id}
                            fill={entry.scenario_id === scenarioId ? 'var(--ap-accent)' : '#94a3b8'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Technical Protocol Specs */}
              <div className="grid gap-3 sm:grid-cols-3 text-xs">
                <div className="rounded-xl p-3 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
                  <div style={{ color: 'var(--ap-mute)' }}>建议 Embodied-NBV 预算</div>
                  <div className="mt-1 font-mono font-semibold" style={{ color: 'var(--ap-ink)' }}>
                    {estimate.recommended_nbv_budget} 关键补拍位
                  </div>
                </div>
                <div className="rounded-xl p-3 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
                  <div style={{ color: 'var(--ap-mute)' }}>SfM 共视安全窗锁定</div>
                  <div className="mt-1 font-mono font-semibold" style={{ color: 'var(--ap-ink)' }}>
                    {estimate.sfm_overlap_window}
                  </div>
                </div>
                <div className="rounded-xl p-3 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
                  <div style={{ color: 'var(--ap-mute)' }}>DA3 几何先验预览延迟</div>
                  <div className="mt-1 font-mono font-semibold" style={{ color: 'var(--ap-ink)' }}>
                    {estimate.da3_seconds} s ({estimate.compute_mode === 'cloud_h200' ? 'H200' : 'RTX 4060'})
                  </div>
                </div>
              </div>

              {/* Recommendations & Warnings */}
              <div className="space-y-2.5">
                {estimate.warnings.map((warn, idx) => (
                  <div
                    key={`w-${idx}`}
                    className="flex items-start gap-2.5 rounded-xl p-3 text-xs leading-relaxed border"
                    style={{
                      background: 'var(--ap-amber-soft)',
                      borderColor: 'var(--ap-amber)',
                      color: 'var(--ap-ink)',
                    }}
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--ap-amber)' }} />
                    <span>{warn}</span>
                  </div>
                ))}
                {estimate.recommendations.map((rec, idx) => (
                  <div
                    key={`r-${idx}`}
                    className="flex items-start gap-2.5 rounded-xl p-3 text-xs leading-relaxed border"
                    style={{
                      background: 'var(--ap-bg)',
                      borderColor: 'var(--ap-line)',
                      color: 'var(--ap-sub)',
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--ap-emerald)' }} />
                    <span>{rec}</span>
                  </div>
                ))}
              </div>
            </>
          ) : estimateError ? (
            <div role="alert" className="py-10 space-y-4">
              <p>本次重建参数预演失败。{estimateError}</p>
              <button type="button" className="ap-btn-ghost" onClick={() => setRetryCount((count) => count + 1)}>重新预演</button>
            </div>
          ) : (
            <div role="status" className="flex flex-1 items-center justify-center py-12 text-sm" style={{ color: 'var(--ap-mute)' }}>
              <Cpu className="h-4 w-4 mr-2 animate-pulse" />
              正在从后端加载重建预演指标…
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
