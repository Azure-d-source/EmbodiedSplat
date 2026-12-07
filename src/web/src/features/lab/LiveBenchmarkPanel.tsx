import { useMemo, useState } from 'react'
import { ClipboardCheck, Download, FlaskConical } from 'lucide-react'
import { toast } from 'sonner'
import { benchmarksApi, formatApiError } from '../../services/api/client'
import type { BenchmarkComparisonData } from '../../services/api/client'
import {
  useCurrentUser,
  useEvaluationReports,
  useShowcaseBenchmarks,
} from '../../services/api/hooks'
import { SplitSliderDiff } from '../../shared/ui/SplitSliderDiff'
import type { SplitPreset } from '../../shared/ui/SplitSliderDiff'
import { useStudioStore } from '../../stores/useStudioStore'

const REAL_SPLIT_PRESETS: SplitPreset[] = [
  {
    id: 'r7-nbv-curtain',
    label: 'Embodied-NBV 24v vs 前视 9v (真实渲染)',
    caption: 'R7 样件 172.5° 留出背面视角实测对比：主动环拍 24 机位彻底消除了前视 9 机位的背面坍塌与拉丝',
    leftLabel: '前视 9 机位基线 · 13.24 dB',
    rightLabel: 'Embodied-NBV 24 机位 · 30.43 dB',
    deltaSummary: '+17.19 dB PSNR',
    leftImageUrl: '/showcase-media/r7/comparison-front.webp',
    rightImageUrl: '/showcase-media/r7/comparison-orbit.webp',
    leftMetrics: [
      { label: '留出视角 PSNR', value: '13.24 dB', emphasis: 'bad' },
      { label: '背面 R7 徽章', value: '严重坍塌', emphasis: 'bad' },
      { label: 'SOG 体积', value: '—', emphasis: 'neutral' },
    ],
    rightMetrics: [
      { label: '留出视角 PSNR', value: '30.43 dB (+17.19)', emphasis: 'good' },
      { label: '背面 R7 徽章', value: '锐利复原', emphasis: 'good' },
      { label: 'SOG 交付', value: '256 KB', emphasis: 'good' },
    ],
  },
]

export function LiveBenchmarkPanel() {
  const { data: user } = useCurrentUser()
  const openAuth = useStudioStore((s) => s.openAuth)
  const { data: publicBenchmarks = [], isLoading: loadingPublic } = useShowcaseBenchmarks()
  const { data: reports = [], isLoading: loadingReports } = useEvaluationReports(undefined, Boolean(user))

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [baselineJobId, setBaselineJobId] = useState<string>('')
  const [comparison, setComparison] = useState<BenchmarkComparisonData | null>(null)
  const [comparing, setComparing] = useState(false)

  const toggleReport = (jobId: string) => {
    setSelectedIds((prev) =>
      prev.includes(jobId) ? prev.filter((id) => id !== jobId) : [...prev, jobId],
    )
  }

  const effectiveSelected = useMemo(() => {
    if (selectedIds.length > 0) return selectedIds
    return reports.slice(0, 4).map((r) => r.job_id)
  }, [selectedIds, reports])

  async function handleCompare() {
    if (effectiveSelected.length === 0) return
    setComparing(true)
    try {
      const res = await benchmarksApi.compare({
        job_ids: effectiveSelected,
        baseline_job_id: baselineJobId || undefined,
      })
      setComparison(res)
      toast.success(`已完成 ${res.rows.length} 组团队实跑评测对比`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setComparing(false)
    }
  }

  async function handleExport(fmt: 'markdown' | 'csv') {
    if (effectiveSelected.length === 0) return
    try {
      const text = await benchmarksApi.exportTable(
        {
          job_ids: effectiveSelected,
          baseline_job_id: baselineJobId || undefined,
        },
        fmt,
      )
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fmt === 'csv' ? 'sedgs-live-benchmarks.csv' : 'sedgs-live-benchmarks.md'
      a.click()
      URL.revokeObjectURL(url)
      toast.success(`已导出团队实跑评测 ${fmt.toUpperCase()} 报告`)
    } catch (err) {
      toast.error(formatApiError(err))
    }
  }

  return (
    <div className="space-y-6">
      {/* Real Render Split Curtain */}
      <SplitSliderDiff
        leftLabel="前视 9 机位"
        rightLabel="Embodied-NBV 24 机位"
        title="真实留出渲染图滑杆精比（非示意图）"
        presets={REAL_SPLIT_PRESETS}
      />

      {/* Backend Public Benchmarks (/api/v1/showcase/benchmarks) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[10.5px] uppercase tracking-wider text-teal-700">
              LIVE BACKEND API · /api/v1/showcase/benchmarks
            </div>
            <h3 className="text-base font-bold">后端数据库公开基线与 SE-DGS v1.5 实测登记表</h3>
          </div>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-600">
            {publicBenchmarks.length} 条记录
          </span>
        </div>

        {loadingPublic ? (
          <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-mono text-[10.5px] text-slate-500">
                  <th className="py-2 pr-3">场景</th>
                  <th className="py-2 pr-3">方法 / 配方</th>
                  <th className="py-2 pr-3 text-right">PSNR (dB)</th>
                  <th className="py-2 pr-3 text-right">SSIM</th>
                  <th className="py-2 pr-3 text-right">Edge MAE</th>
                  <th className="py-2">实测说明</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {publicBenchmarks.map((row) => {
                  const isSeDgs = row.recipe_version.includes('se-dgs') || row.method_name.includes('SE-DGS')
                  return (
                    <tr key={row.benchmark_id} className={isSeDgs ? 'bg-teal-50/45 font-medium' : ''}>
                      <td className="py-2 pr-3 font-mono text-[11px]">{row.scene_name}</td>
                      <td className="py-2 pr-3">
                        <span className={isSeDgs ? 'text-teal-900 font-semibold' : ''}>{row.method_name}</span>
                        <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-500">
                          {row.recipe_version}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums">{row.psnr_mean.toFixed(3)}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums">{row.ssim_mean.toFixed(4)}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums">{row.edge_mae_mean.toFixed(4)}</td>
                      <td className="py-2 text-[11px] text-slate-600">{row.notes}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Live Team Evaluation Reports (/api/v1/benchmarks/*) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[10.5px] uppercase tracking-wider text-indigo-700">
              LIVE EVALUATION REPORTS · /api/v1/benchmarks/compare
            </div>
            <h3 className="text-base font-bold">团队工作台实跑留出评测对比与导出</h3>
          </div>
          {!user ? (
            <button
              type="button"
              onClick={() => openAuth('login')}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
            >
              登录后对比团队实跑作业
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={comparing || effectiveSelected.length === 0}
                onClick={() => void handleCompare()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                {comparing ? '计算中…' : `对比已选 (${effectiveSelected.length})`}
              </button>
              <button
                type="button"
                disabled={effectiveSelected.length === 0}
                onClick={() => void handleExport('markdown')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" /> Markdown
              </button>
              <button
                type="button"
                disabled={effectiveSelected.length === 0}
                onClick={() => void handleExport('csv')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
            </div>
          )}
        </div>

        {user && (
          <>
            {loadingReports ? (
              <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ) : reports.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-500">
                当前团队尚无已落库的实跑评测报告。前往「空间工作台 /studio」提交 SE-DGS 作业后，留出视角指标会自动写入此处。
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 font-mono text-[10.5px] text-slate-500">
                      <th className="py-2 pr-2">对比</th>
                      <th className="py-2 pr-2">基线</th>
                      <th className="py-2 pr-3">方法 / 版本</th>
                      <th className="py-2 pr-3 text-right">PSNR</th>
                      <th className="py-2 pr-3 text-right">SSIM</th>
                      <th className="py-2 text-right">Edge MAE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reports.map((rep) => (
                      <tr key={rep.eval_id}>
                        <td className="py-2 pr-2">
                          <input
                            type="checkbox"
                            checked={effectiveSelected.includes(rep.job_id)}
                            onChange={() => toggleReport(rep.job_id)}
                          />
                        </td>
                        <td className="py-2 pr-2">
                          <input
                            type="radio"
                            name="baseline-report"
                            checked={baselineJobId === rep.job_id}
                            onChange={() => setBaselineJobId(rep.job_id)}
                          />
                        </td>
                        <td className="py-2 pr-3 font-medium">
                          {rep.method_name} <span className="font-mono text-[10px] text-slate-500">({rep.recipe_version})</span>
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{rep.psnr_mean.toFixed(2)} dB</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{rep.ssim_mean.toFixed(4)}</td>
                        <td className="py-2 text-right font-mono tabular-nums">{rep.edge_mae_mean.toFixed(4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {comparison && (
              <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3 space-y-2">
                <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-teal-900">
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  对比增益矩阵（vs Baseline {comparison.baseline_job_id ?? '首项'}）
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {comparison.rows.map((r) => (
                    <div key={r.job_id} className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
                      <div className="font-semibold truncate">{r.method_name}</div>
                      <div className="mt-1 font-mono text-[11px] text-slate-600 tabular-nums">
                        PSNR {r.psnr_mean.toFixed(2)} ({r.delta_psnr >= 0 ? '+' : ''}
                        {r.delta_psnr.toFixed(2)} dB) · Edge Δ{' '}
                        {r.delta_edge_mae.toFixed(4)}
                      </div>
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
