import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ClipboardCheck, Download, FlaskConical } from 'lucide-react'
import { toast } from 'sonner'
import { benchmarksApi, formatApiError } from '../services/api/client'
import type { BenchmarkComparisonData, PublicBenchmarkItem } from '../services/api/client'
import {
  useCurrentUser,
  useEvaluationReports,
  useShowcaseBenchmarks,
} from '../services/api/hooks'
import { SplitSliderDiff } from '../shared/ui/SplitSliderDiff'
import type { SplitPreset } from '../shared/ui/SplitSliderDiff'
import { useStudioStore } from '../stores/useStudioStore'

export { SplitSliderDiff }

const ABLATION_PRESETS: SplitPreset[] = [
  {
    id: 'dual-height',
    label: '双高度协同 (sim_corner)',
    caption: '同 16 帧采样预算：从全低姿 (0.18m) 切换为低姿/抬头交替 (mixed16)，大幅消除俯视盲区与边缘漂浮',
    leftLabel: 'Baseline · 全低姿 (low16)',
    rightLabel: 'Ours · 双高度 Embodied-NBV (mixed16)',
    deltaSummary: '+6.29 dB PSNR · -79% Edge MAE',
    leftMetrics: [
      { label: '强边缘几何 MAE', value: '0.294 m', emphasis: 'bad' },
      { label: '抬头留出 PSNR', value: '15.90 dB', emphasis: 'bad' },
      { label: '背面结构保真', value: '拉丝 / 伪影', emphasis: 'neutral' },
    ],
    rightMetrics: [
      { label: '强边缘几何 MAE', value: '0.062 m', emphasis: 'good' },
      { label: '整体 / 抬头 PSNR', value: '29.34 dB', emphasis: 'good' },
      { label: '背面 07 徽章', value: '清晰无拖影', emphasis: 'good' },
    ],
  },
  {
    id: 'coverage',
    label: '视角覆盖杠杆 (MuSHRoom 4房)',
    caption: '同样 16 张输入，将连续帧 contiguous16 改为 Embodied-NBV 分散帧 spread16，收益为单纯换算法的 2.9×',
    leftLabel: 'Baseline · 连续帧 (contiguous16)',
    rightLabel: 'Ours · NBV 分散帧 (spread16)',
    deltaSummary: '+2.58 dB PSNR · +27.3 pp 覆盖',
    leftMetrics: [
      { label: '视场空间覆盖', value: '局部重叠冗余', emphasis: 'bad' },
      { label: '留出视角 PSNR', value: '基准基线', emphasis: 'neutral' },
      { label: '未观测盲区', value: '大面积空洞', emphasis: 'bad' },
    ],
    rightMetrics: [
      { label: '深度覆盖提升', value: '+23.9~27.3 pp', emphasis: 'good' },
      { label: 'PSNR 净增益', value: '+2.57~2.58 dB', emphasis: 'good' },
      { label: '共视安全窗', value: '30%–60% 稳定', emphasis: 'good' },
    ],
  },
  {
    id: 'cross-room',
    label: '跨房间保边泛化 (10房确认)',
    caption: '在包含 6 个独立确认房间在内的 10 个真实室内场景上，Edge-Aware DN 在 9/10 房 PSNR 胜出且 10/10 房 zMAE 下降',
    leftLabel: 'Baseline · 3DGS 2023',
    rightLabel: 'Ours · Edge-Aware DN',
    deltaSummary: '+0.94 dB PSNR · -0.333 m zMAE',
    leftMetrics: [
      { label: '几何深度 zMAE', value: '基准偏移', emphasis: 'bad' },
      { label: '结构相似度 SSIM', value: '基准基线', emphasis: 'neutral' },
      { label: '资产紧凑度', value: '1,051 MB 稠密', emphasis: 'neutral' },
    ],
    rightMetrics: [
      { label: '跨房 PSNR 增益', value: '+0.94 ± 0.68 dB', emphasis: 'good' },
      { label: 'SSIM 全胜提升', value: '+0.059 (10/10)', emphasis: 'good' },
      { label: '深度误差下降', value: '-0.333 m zMAE', emphasis: 'good' },
    ],
  },
]

function rankTopTwo(values: number[], higherIsBetter: boolean): { best: number; second: number } {
  const unique = Array.from(new Set(values.map((v) => Number(v.toFixed(4))))).sort((a, b) =>
    higherIsBetter ? b - a : a - b,
  )
  return {
    best: unique[0] ?? Number.NaN,
    second: unique[1] ?? Number.NaN,
  }
}

function shortenLabel(sceneName: string, methodName: string): string {
  const s = sceneName.includes('MuSHRoom')
    ? 'MuSHRoom'
    : sceneName.includes('sim_corner')
      ? 'sim_corner'
      : sceneName.split(/[\s(（]/)[0].slice(0, 10)
  const m = methodName
    .replace('DN-Splatter + 几何监督', 'DN + 几何')
    .replace('DN-Splatter (low16)', 'DN (low16)')
    .replace('DN-Splatter', 'DN')
    .replace('3DGS Baseline', '3DGS 基线')
    .replace('Edge-Aware', 'EA')
    .replace('双高度交替 (mixed16)', '双高度 mixed16')
    .slice(0, 14)
  return `${s} · ${m}`
}

function AcademicTooltip({
  active,
  payload,
}: {
  active?: boolean
  payload?: Array<{
    payload: {
      fullLabel: string
      PSNR: number
      SSIM: number
      EdgeMAE: number
    }
  }>
}) {
  if (!active || !payload || payload.length === 0) return null
  const row = payload[0].payload
  return (
    <div className="rounded-lg border border-slate-300 bg-white/95 px-3 py-2 text-xs shadow-md backdrop-blur-xs">
      <div className="font-semibold text-slate-900">{row.fullLabel}</div>
      <div className="mt-1.5 space-y-0.5 font-mono text-[11px] tabular-nums">
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">PSNR ↑</span>
          <span className="font-semibold text-teal-800">{row.PSNR.toFixed(2)} dB</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">SSIM ↑</span>
          <span className="font-semibold text-indigo-700">{row.SSIM.toFixed(3)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Edge MAE ↓</span>
          <span className="font-semibold text-amber-700">{row.EdgeMAE.toFixed(3)} m</span>
        </div>
      </div>
    </div>
  )
}

export function BenchmarkLabPage() {
  const { data: user } = useCurrentUser()
  const setAuthModalOpen = useStudioStore((s) => s.setAuthModalOpen)
  const { data: publicBenchmarks = [] } = useShowcaseBenchmarks()
  const { data: teamReports = [] } = useEvaluationReports(undefined, Boolean(user))

  const [tableFilter, setTableFilter] = useState<'all' | 'mushroom' | 'sim'>('all')
  const [chartMetricMode, setChartMetricMode] = useState<'quality' | 'geometry'>('quality')
  const [selectedJobIds, setSelectedJobIds] = useState<string[]>([])
  const [baselineId, setBaselineId] = useState<string>('')
  const [comparison, setComparison] = useState<BenchmarkComparisonData | null>(null)
  const [copiedMsg, setCopiedMsg] = useState('')
  const [errMsg, setErrMsg] = useState('')

  const effectiveIds = useMemo(() => {
    if (selectedJobIds.length > 0) return selectedJobIds
    return teamReports.slice(0, 4).map((r) => r.job_id)
  }, [selectedJobIds, teamReports])

  const effectiveBaseline = baselineId || effectiveIds[0] || ''

  const filteredBenchmarks = useMemo(() => {
    if (tableFilter === 'all') return publicBenchmarks
    return publicBenchmarks.filter((row: PublicBenchmarkItem) => {
      const hay = `${row.scene_name} ${row.carrier_type} ${row.notes}`.toLowerCase()
      if (tableFilter === 'sim') {
        return hay.includes('sim') || hay.includes('仿真') || hay.includes('rover') || hay.includes('arm')
      }
      return hay.includes('mushroom') || hay.includes('真实') || hay.includes('dl3dv')
    })
  }, [publicBenchmarks, tableFilter])

  const psnrRanks = useMemo(
    () => rankTopTwo(filteredBenchmarks.map((r) => r.psnr_mean), true),
    [filteredBenchmarks],
  )
  const ssimRanks = useMemo(
    () => rankTopTwo(filteredBenchmarks.map((r) => r.ssim_mean), true),
    [filteredBenchmarks],
  )
  const maeRanks = useMemo(
    () => rankTopTwo(filteredBenchmarks.map((r) => r.edge_mae_mean), false),
    [filteredBenchmarks],
  )

  const chartData = useMemo(() => {
    if (comparison) {
      return comparison.rows.map((r) => ({
        shortName: r.method_name.slice(0, 16),
        fullLabel: `${r.method_name} (${r.recipe_version})`,
        PSNR: Number(r.psnr_mean.toFixed(2)),
        SSIM: Number(r.ssim_mean.toFixed(3)),
        SSIMx30: Number((r.ssim_mean * 30).toFixed(2)),
        EdgeMAE: Number(r.edge_mae_mean.toFixed(3)),
      }))
    }
    return filteredBenchmarks.map((b) => ({
      shortName: shortenLabel(b.scene_name, b.method_name),
      fullLabel: `${b.scene_name} · ${b.method_name}`,
      PSNR: Number(b.psnr_mean.toFixed(2)),
      SSIM: Number(b.ssim_mean.toFixed(3)),
      SSIMx30: Number((b.ssim_mean * 30).toFixed(2)),
      EdgeMAE: Number(b.edge_mae_mean.toFixed(3)),
    }))
  }, [comparison, filteredBenchmarks])

  async function handleRunCompare() {
    if (effectiveIds.length === 0) return
    setErrMsg('')
    try {
      const data = await benchmarksApi.compare({
        job_ids: effectiveIds,
        baseline_job_id: effectiveBaseline || undefined,
      })
      setComparison(data)
      toast.success(`已完成 ${data.rows.length} 组配方消融增益矩阵计算`)
    } catch (err) {
      const msg = formatApiError(err)
      setErrMsg(msg)
      toast.error(msg)
    }
  }

  async function handleExport(fmt: 'markdown' | 'csv' | 'json') {
    if (effectiveIds.length === 0) return
    setErrMsg('')
    setCopiedMsg('')
    try {
      const content = await benchmarksApi.exportTable(
        { job_ids: effectiveIds, baseline_job_id: effectiveBaseline || undefined },
        fmt,
      )
      if (fmt === 'markdown') {
        await navigator.clipboard?.writeText(content).catch(() => undefined)
        setCopiedMsg('已生成 Markdown 论文对比表格（已尝试复制至剪贴板）')
        toast.success('已复制 Markdown 论文三线表')
      } else {
        const blob = new Blob([content], {
          type: fmt === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
        })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `embodiedsplat-benchmark.${fmt}`
        a.click()
        URL.revokeObjectURL(url)
        toast.success(`已导出 ${fmt.toUpperCase()} 评测数据`)
      }
    } catch (err) {
      const msg = formatApiError(err)
      setErrMsg(msg)
      toast.error(msg)
    }
  }

  function rankCellClass(val: number, ranks: { best: number; second: number }) {
    const rounded = Number(val.toFixed(4))
    if (rounded === ranks.best) return 'bg-teal-50/90 font-bold text-teal-900'
    if (rounded === ranks.second) return 'font-semibold text-slate-900 underline decoration-slate-400 underline-offset-4'
    return 'text-slate-700'
  }

  return (
    <div className="space-y-10 pb-8">
      {/* Academic Editorial Masthead */}
      <header className="border-b border-slate-200 pb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl space-y-2.5">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-widest text-teal-800">
              <FlaskConical className="h-3.5 w-3.5" />
              行视棱境 Benchmark Lab · 学术评测与消融实验室
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-950">
              定量留出评测、系统消融矩阵与论文三线表生成
            </h1>
            <p className="text-xs leading-relaxed text-slate-600">
              严格在固定留出视角（Holdout Views）下评估 PSNR、SSIM 与强边缘深度/法向 MAE，定量隔离「视角覆盖策略」「双高度协同」与「保边几何先验」各自贡献（ΔPSNR / ΔSSIM / ΔEdge MAE）。
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px] text-slate-600">
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5">
                Protocol: Fixed Holdout Views
              </span>
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5">
                Matrix: 91 / 91 H200 Jobs
              </span>
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5">
                Metrics: PSNR ↑ · SSIM ↑ · Edge MAE ↓
              </span>
            </div>
          </div>
          {!user && (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-teal-800"
            >
              登录解锁团队私有消融实验
            </button>
          )}
        </div>
      </header>

      {/* Fig. 1 + Fig. 2 Side-by-Side Academic Evidence */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-2">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Fig. 1 · Interactive Holdout Visual Comparison
          </div>
          <SplitSliderDiff
            title="同留出视角视觉质量滑杆对比（Split-View Diff）"
            leftLabel="Baseline · 低姿均匀 (low16)"
            rightLabel="Ours · 双高度 Embodied-NBV + Edge-Aware"
            presets={ABLATION_PRESETS}
          />
        </div>

        <div className="space-y-2">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Fig. 2 · Quantitative Ablation Profile
          </div>
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {chartMetricMode === 'quality'
                    ? 'PSNR (dB) 与 SSIM (×30) 柱状对照'
                    : '强边缘几何精度 Edge MAE (m) ↓'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {comparison ? '当前展示：团队自选消融对比矩阵' : '当前展示：公开 H200 Round 1 基准'}
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setChartMetricMode('quality')}
                  className={`rounded-md px-2.5 py-1 transition ${
                    chartMetricMode === 'quality'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  画质 (PSNR/SSIM)
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetricMode('geometry')}
                  className={`rounded-md px-2.5 py-1 transition ${
                    chartMetricMode === 'geometry'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  几何误差 (Edge MAE)
                </button>
              </div>
            </div>

            <div className="h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  layout="vertical"
                  margin={{ top: 8, right: 20, left: 8, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortName"
                    width={176}
                    interval={0}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <Tooltip content={<AcademicTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11, paddingTop: 6 }} />
                  {chartMetricMode === 'quality' ? (
                    <>
                      <Bar dataKey="PSNR" name="PSNR (dB) ↑" fill="#0f766e" radius={[0, 3, 3, 0]} />
                      <Bar dataKey="SSIMx30" name="SSIM × 30 ↑" fill="#4338ca" radius={[0, 3, 3, 0]} />
                    </>
                  ) : (
                    <Bar dataKey="EdgeMAE" name="Edge MAE (m) ↓" fill="#b45309" radius={[0, 3, 3, 0]} />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      </section>

      {/* Table 1: Publication Booktabs Three-Line Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Table 1 · Public Benchmark Matrix
            </div>
            <h2 className="text-base font-bold text-slate-950">
              公开系统消融基准（H200 Round 1 · 10 MuSHRoom 房 + 2 双高度仿真）
            </h2>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            {(
              [
                ['all', '全部基准'],
                ['mushroom', '真实室内 (MuSHRoom)'],
                ['sim', '双高度仿真'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTableFilter(k)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  tableFilter === k
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="academic-table text-xs">
            <thead>
              <tr className="text-slate-700">
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">实验场景</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">重建方法 / 策略</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">采样载体</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">PSNR (dB) ↑</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">SSIM ↑</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">Edge MAE ↓</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-semibold">关键发现</th>
              </tr>
            </thead>
            <tbody>
              {filteredBenchmarks.map((row) => (
                <tr key={row.benchmark_id}>
                  <td className="px-3 py-2.5 font-medium text-slate-900">{row.scene_name}</td>
                  <td className="px-3 py-2.5 text-slate-800">{row.method_name}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                    {row.carrier_type}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono tabular-nums ${rankCellClass(
                      row.psnr_mean,
                      psnrRanks,
                    )}`}
                  >
                    {row.psnr_mean.toFixed(2)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono tabular-nums ${rankCellClass(
                      row.ssim_mean,
                      ssimRanks,
                    )}`}
                  >
                    {row.ssim_mean.toFixed(3)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono tabular-nums ${rankCellClass(
                      row.edge_mae_mean,
                      maeRanks,
                    )}`}
                  >
                    {row.edge_mae_mean.toFixed(3)}
                  </td>
                  <td className="px-3 py-2.5 text-slate-500">{row.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="font-mono text-[10px] text-slate-400">
          注：表格高亮规则遵循顶会论文习惯 — 浅青加粗为当前筛选范围内最优值（Best），下划线为次优值（Second-Best）。
        </p>
      </section>

      {/* Table 2: Authenticated Team Ablation Comparison Workbench */}
      {user && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                Table 2 · Team Ablation Matrix
              </div>
              <h2 className="text-base font-semibold text-slate-950">
                团队实验消融对比台（共 {teamReports.length} 条评测报告）
              </h2>
              <p className="text-xs text-slate-500">
                勾选多个已完成的评测/云端直导作业并指定基线，一键计算相对增益与导出论文三线表
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={effectiveIds.length === 0}
                onClick={() => void handleRunCompare()}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-teal-800 disabled:opacity-40"
              >
                计算对比矩阵
              </button>
              <button
                type="button"
                disabled={effectiveIds.length === 0}
                onClick={() => void handleExport('markdown')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Markdown 表格
              </button>
              <button
                type="button"
                disabled={effectiveIds.length === 0}
                onClick={() => void handleExport('csv')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
            </div>
          </div>

          {copiedMsg && (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{copiedMsg}</p>
          )}
          {errMsg && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{errMsg}</p>
          )}

          {teamReports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white py-8 text-center text-xs text-slate-400">
              团队尚无评测报告；请在工作台提交评测作业或直导带 evaluation.json 的云端产物。
            </div>
          ) : (
            <div className="overflow-x-auto bg-white">
              <table className="academic-table text-xs">
                <thead>
                  <tr className="text-slate-600">
                    <th className="whitespace-nowrap px-3 py-2">对比</th>
                    <th className="whitespace-nowrap px-3 py-2">基线</th>
                    <th className="whitespace-nowrap px-3 py-2">方法 / 配方</th>
                    <th className="whitespace-nowrap px-3 py-2">版本</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">PSNR ↑</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">SSIM ↑</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">Edge MAE ↓</th>
                  </tr>
                </thead>
                <tbody>
                  {teamReports.map((r) => {
                    const checked = effectiveIds.includes(r.job_id)
                    return (
                      <tr key={r.eval_id}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedJobIds((prev) =>
                                prev.includes(r.job_id)
                                  ? prev.filter((id) => id !== r.job_id)
                                  : [...prev, r.job_id],
                              )
                            }
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="radio"
                            name="baseline"
                            checked={effectiveBaseline === r.job_id}
                            onChange={() => setBaselineId(r.job_id)}
                          />
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900">{r.method_name}</td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                          {r.recipe_version}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {r.psnr_mean.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {r.ssim_mean.toFixed(3)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {r.edge_mae_mean.toFixed(3)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {comparison && (
            <div className="rounded-xl border border-teal-200 bg-white p-4">
              <div className="mb-2 font-mono text-xs font-semibold text-teal-900">
                消融增益对比矩阵（Δ vs Baseline）
              </div>
              <div className="overflow-x-auto">
                <table className="academic-table text-xs">
                  <thead>
                    <tr className="text-slate-600">
                      <th className="px-2 py-1.5">方法</th>
                      <th className="px-2 py-1.5 text-right">PSNR</th>
                      <th className="px-2 py-1.5 text-right">ΔPSNR</th>
                      <th className="px-2 py-1.5 text-right">SSIM</th>
                      <th className="px-2 py-1.5 text-right">ΔSSIM</th>
                      <th className="px-2 py-1.5 text-right">Edge MAE</th>
                      <th className="px-2 py-1.5 text-right">ΔMAE</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums">
                    {comparison.rows.map((row) => (
                      <tr key={row.job_id}>
                        <td className="px-2 py-1.5 font-sans font-medium text-slate-900">
                          {row.method_name}
                          {row.is_baseline && (
                            <span className="ml-1.5 rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px]">
                              Baseline
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-1.5 text-right">{row.psnr_mean.toFixed(2)}</td>
                        <td
                          className={`px-2 py-1.5 text-right ${
                            row.delta_psnr > 0 ? 'font-semibold text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {row.delta_psnr >= 0 ? `+${row.delta_psnr.toFixed(2)}` : row.delta_psnr.toFixed(2)}
                        </td>
                        <td className="px-2 py-1.5 text-right">{row.ssim_mean.toFixed(3)}</td>
                        <td
                          className={`px-2 py-1.5 text-right ${
                            row.delta_ssim > 0 ? 'font-semibold text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {row.delta_ssim >= 0 ? `+${row.delta_ssim.toFixed(3)}` : row.delta_ssim.toFixed(3)}
                        </td>
                        <td className="px-2 py-1.5 text-right">{row.edge_mae_mean.toFixed(3)}</td>
                        <td
                          className={`px-2 py-1.5 text-right ${
                            row.delta_edge_mae < 0 ? 'font-semibold text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {row.delta_edge_mae >= 0
                            ? `+${row.delta_edge_mae.toFixed(3)}`
                            : row.delta_edge_mae.toFixed(3)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
