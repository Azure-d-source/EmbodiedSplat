import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  BarChart3,
  Box,
  Copy,
  Download,
  FlaskConical,
  LayoutGrid,
  Sparkles,
  Table2,
} from 'lucide-react'
import { toast } from 'sonner'
import { useStudioStore, type LabTheme } from '../stores/useStudioStore'
import { AnalyticsMatrixSection } from '../features/lab/AnalyticsMatrixSection'
import { DarkroomGallerySection } from '../features/lab/DarkroomGallerySection'
import { AcademicTableSection } from '../features/lab/AcademicTableSection'
import { SeDgsPro6000Section } from '../features/lab/SeDgsPro6000Section'
import { LocalGpuLiveProofCard } from '../features/lab/LocalGpuLiveProofCard'
import { LiveBenchmarkPanel } from '../features/lab/LiveBenchmarkPanel'
import { SpecimenDrawer } from '../features/lab/SpecimenDrawer'
import { LoupeLightbox } from '../features/lab/LoupeLightbox'
import { LabResearchOverview, useLabReplication } from '../features/lab/LabResearchOverview'
import {
  type DeltaRow,
  type LightboxPayload,
  type MetricKey,
  type Round2Highlights,
  type SummaryRow,
} from '../features/lab/types'
import '../styles/lab.css'

type PaperWorkspaceId = 'research' | 'sedgs' | 'analytics' | 'archive'

const LAB_THEMES: { id: LabTheme; label: string; dot: string }[] = [
  { id: 'glacial', label: '冰瓷蓝白', dot: 'linear-gradient(135deg, #ffffff 35%, #93c5fd 100%)' },
  { id: 'paper', label: '典藏纸白', dot: '#f2efe7' },
  { id: 'darkroom', label: '暗室曜夜', dot: '#0c162b' },
]

export function LabPage() {
  const labTheme = useStudioStore((s) => s.labTheme)
  const setLabTheme = useStudioStore((s) => s.setLabTheme)
  const replication = useLabReplication()

  const [rows, setRows] = useState<SummaryRow[]>([])
  const [deltas, setDeltas] = useState<DeltaRow[]>([])
  const [comparisons, setComparisons] = useState<string[]>([])
  const [round2, setRound2] = useState<Round2Highlights | null>(null)
  const [loading, setLoading] = useState(true)

  const [activeWorkspace, setActiveWorkspace] = useState<PaperWorkspaceId>('research')
  const [panoramaMode, setPanoramaMode] = useState(false)
  const [scrollTarget, setScrollTarget] = useState<string | null>(null)

  // Shared cross-workspace filter state
  const [protocol, setProtocol] = useState<string>('all')
  const [profile, setProfile] = useState<string>('spread16')
  const [metric, setMetric] = useState<MetricKey>('psnr_db')
  const [deltaFocus, setDeltaFocus] = useState<'all' | 'geometry' | 'coverage' | 'dualheight'>(
    'geometry',
  )
  const [methods, setMethods] = useState<Record<string, boolean>>({
    '3dgs': true,
    dn: true,
    'dn-depth': true,
    'dn-normal': true,
    'dn-rgb': true,
    splatfacto: true,
  })

  // Inspector drawer & Loupe Lightbox
  const [inspectRow, setInspectRow] = useState<SummaryRow | null>(null)
  const [lightboxItem, setLightboxItem] = useState<LightboxPayload | null>(null)
  const [lightboxList, setLightboxList] = useState<LightboxPayload[]>([])

  useEffect(() => {
    Promise.all([
      fetch('/lab-data/summary.json').then((r) => r.json()),
      fetch('/lab-data/deltas.json').then((r) => r.json()),
      fetch('/lab-data/comparisons.json').then((r) => r.json()),
      fetch('/lab-data/round2-highlights.json')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([s, d, c, r2]) => {
        setRows(s)
        setDeltas(d)
        setComparisons(c)
        setRound2(r2)
      })
      .catch(() => toast.error('科研资产数据加载失败'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!scrollTarget) return
    const target = document.getElementById(scrollTarget)
    if (!target) return
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    target.scrollIntoView({ behavior, block: 'start' })
    setScrollTarget(null)
  }, [scrollTarget, activeWorkspace, loading])

  const kpis = useMemo(() => {
    const allRows = rows.filter((r) => r.protocol === 'all')
    const totalSec = allRows.reduce((acc, r) => acc + (Number(r.train_seconds) || 0), 0)
    return {
      jobs: allRows.length,
      gpuHours: totalSec / 3600,
      slices: rows.length,
    }
  }, [rows])

  const coveragePairs = useMemo(
    () => deltas.filter(
      (row) => row.protocol === 'all'
        && row.baseline.startsWith('contiguous16/')
        && row.candidate.startsWith('spread16/')
        && Number.isFinite(row.delta_psnr_db),
    ),
    [deltas],
  )
  const coverageDelta = coveragePairs.length
    ? coveragePairs.reduce((total, row) => total + row.delta_psnr_db, 0) / coveragePairs.length
    : null

  const filteredForTable = useMemo(
    () =>
      rows.filter(
        (r) => r.protocol === protocol && r.profile === profile && methods[r.method],
      ),
    [rows, protocol, profile, methods],
  )

  const toggleMethod = (m: string) => {
    setMethods((prev) => {
      const next = { ...prev, [m]: !prev[m] }
      if (!Object.values(next).some(Boolean)) return prev
      return next
    })
  }

  const openLightbox = (payload: LightboxPayload, list?: LightboxPayload[]) => {
    setLightboxItem(payload)
    setLightboxList(list ?? [payload])
  }

  const jumpToWorkspace = (ws: PaperWorkspaceId, reveal = false, section?: string) => {
    setActiveWorkspace(ws)
    setScrollTarget(section ?? (panoramaMode || reveal ? `lab-ws-${ws}` : null))
  }

  const exportAllSummaryCsv = () => {
    if (rows.length === 0) return
    const header = [
      'scene',
      'profile',
      'method',
      'protocol',
      'views',
      'psnr_db',
      'ssim',
      'z_mae_m',
      'z_hit_rate_5cm',
      'z_coverage',
      'strong_edge_mae',
      'train_seconds',
      'peak_gpu_mib_sampled',
    ]
    const lines = [
      header.join(','),
      ...rows.map((r) => header.map((k) => r[k as keyof SummaryRow]).join(',')),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'embodiedsplat-nvidia-h200-295-slices.csv'
    a.click()
    URL.revokeObjectURL(a.href)
    toast.success(`已导出全部 ${rows.length} 条 NVIDIA H200 实测切片 CSV`)
  }

  const copyLatexTable = async () => {
    const tex = [
      '\\begin{table}[t]',
      '\\centering',
      '\\caption{SE-DGS v1.5 Main Ablation on NVIDIA RTX PRO 6000 (sim\\_corner 8v / sim\\_r7 8v).}',
      '\\begin{tabular}{lcccc}',
      '\\toprule',
      'Method & Corner PSNR$\\uparrow$ & Corner MAE$\\downarrow$ & R7 PSNR$\\uparrow$ & R7 MAE$\\downarrow$ \\\\',
      '\\midrule',
      'G0 RGB-Only 3DGS & 22.36 & 0.1328 & 25.30 & 0.0160 \\\\',
      'G1 Uniform DA3 Depth & 22.20 & 0.1091 & 25.40 & 0.0105 \\\\',
      'G4 SE-Gate Only (B1+B2) & 22.12 & 0.1286 & 25.51 & 0.0112 \\\\',
      '\\textbf{G5 SE-DGS v1.5 (surf=0.01)} & \\textbf{23.66} & \\textbf{0.0620} & \\textbf{25.51} & \\textbf{0.0083} \\\\',
      '\\bottomrule',
      '\\end{tabular}',
      '\\end{table}',
    ].join('\n')
    try {
      await navigator.clipboard.writeText(tex)
      toast.success('已复制论文级 LaTeX 三线表代码至剪贴板')
    } catch {
      toast.error('剪贴板不可用，请手动复制')
    }
  }

  const isDark = labTheme === 'darkroom'

  const workspaces: { id: PaperWorkspaceId; label: string; count: string; icon: typeof Sparkles }[] = [
    { id: 'research', label: '研究资料', count: '', icon: FlaskConical },
    { id: 'sedgs', label: 'SE-DGS 消融', count: '62 组', icon: Sparkles },
    { id: 'analytics', label: 'H200 基准', count: kpis.slices ? `${kpis.slices} 切片` : '', icon: BarChart3 },
    { id: 'archive', label: '表格与图版', count: comparisons.length ? `${comparisons.length + 2} 图版` : '', icon: Table2 },
  ]

  return (
    <div className="lb-root">
      <div className="lb-atmosphere" aria-hidden="true" />

      <div className="lb-container">
        <header className="lb-masthead">
          <div className="lb-masthead__toolbar">
            <span className="lb-kicker">行视棱境 · SE-DGS v1.5</span>
          </div>

          <div className="lb-masthead__grid">
            <div className="lb-masthead__intro">
              <h1>科研<em>评测台</em></h1>
              <p className="lb-masthead__desc">
                从主动视点采集到几何监督，验证重建质量、失效边界和可复现实验条件。
              </p>
              <div className="lb-masthead__actions">
                <button type="button" className="lb-btn lb-btn--primary"
                  onClick={() => jumpToWorkspace('research', true, 'lab-replication')}>
                  查看三种子复验 <ArrowUpRight size={15} aria-hidden="true" />
                </button>
                <button type="button" className="lb-btn"
                  onClick={() => jumpToWorkspace('research', true, 'lab-core-assets')}>
                  浏览科研资产
                </button>
              </div>
            </div>
            <figure className="lb-masthead-figure">
              <div className="lb-masthead-figure__image">
                <img src="/showcase-media/r7/poster.webp" alt="R7 主动环拍得到的三维高斯重建" width={601} height={516} fetchPriority="high" />
              </div>
              <figcaption>
                <div>
                  <span className="lb-kicker">Embodied-NBV · R7</span>
                  <h2>24 机位主动环拍</h2>
                  <p>在 172.5° 的背面留出视角复核重建。</p>
                </div>
                <button type="button" className="lb-btn"
                  onClick={() => jumpToWorkspace('sedgs', true, 'lab-nbv-comparison')}>
                  查看留出对照 <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              </figcaption>
            </figure>
          </div>

          <dl className="lb-provenance" aria-label="实验平台与范围">
            {[
              ['主消融 · RTX PRO 6000', '56', '组', '主消融与单因素对照'],
              ['候选扩展 · Colab T4', '6', '组', 'Opt A / B 与组合对照'],
              [
                '随机种子复验',
                replication.data ? String(replication.data.completed) : '—',
                '次',
                replication.data
                  ? `${Object.keys(replication.data.scenes).length} 场景 · 2 方法 · ${replication.data.seeds.length} 种子`
                  : '配对复验记录',
              ],
              [
                '重建基准 · 4× H200 SXM',
                kpis.slices ? String(kpis.jobs) : '—',
                '项作业',
                kpis.slices ? `${kpis.slices} 个切片 · ${kpis.gpuHours.toFixed(1)} GPU·h` : '归档基准数据',
              ],
            ].map(([label, value, unit, desc]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd><strong>{value}</strong> {unit}<small>{desc}</small></dd>
              </div>
            ))}
          </dl>
          <div className="lb-masthead__tools">
            <div className="lb-themes" role="group" aria-label="切换实验台主题">
              {LAB_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`lb-theme-btn ${labTheme === t.id ? 'on' : ''}`}
                  aria-pressed={labTheme === t.id}
                  onClick={() => setLabTheme(t.id)}
                >
                  <i aria-hidden="true" style={{ background: t.dot }} />
                  {t.label}
                </button>
              ))}
            </div>

            <div className="lb-masthead__actions">
              <button type="button" className="lb-btn" onClick={() => void copyLatexTable()}>
                <Copy className="h-3.5 w-3.5" /> 复制 LaTeX 表
              </button>
              <button type="button" className="lb-btn" onClick={exportAllSummaryCsv} disabled={!rows.length}>
                <Download className="h-3.5 w-3.5" /> 导出 H200 CSV
              </button>
            </div>
          </div>
        </header>

        <nav className="lb-tabs-bar" aria-label="研究工作区导航">
          <div className="lb-tabs">
            {workspaces.map((ws) => {
              const Icon = ws.icon
              const isActive = !panoramaMode && activeWorkspace === ws.id
              return (
                <button
                  key={ws.id}
                  type="button"
                  className={`lb-tab ${isActive ? 'on' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => jumpToWorkspace(ws.id)}
                >
                  <Icon className="h-4 w-4" />
                  <span>{ws.label}</span>
                  {ws.count && <span className="lb-tab__count">{ws.count}</span>}
                </button>
              )
            })}
          </div>

          <div className="lb-tabs-actions">
            <Link to="/showcase" className="lb-btn hidden sm:inline-flex">
              <Box className="h-3.5 w-3.5" /> 3D 展品漫游
            </Link>
            <button
              type="button"
              onClick={() => setPanoramaMode((v) => !v)}
              className={`lb-btn ${panoramaMode ? 'lb-btn--primary' : ''}`}
              aria-pressed={panoramaMode}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              {panoramaMode ? '已全景展开' : '全景展开'}
            </button>
          </div>
        </nav>

        <div id="lab-workspaces" className="lb-workspaces space-y-6" aria-busy={loading}>
          {(panoramaMode || activeWorkspace === 'research') && (
            <div id="lab-ws-research" className="space-y-5">
              <LabResearchOverview
                report={replication.data}
                reportUnavailable={replication.isError}
                onOpenPlate={openLightbox}
              />
              <section className="lb-findings" aria-label="代表性实验结果">
                <button
                  type="button"
                  className="lb-finding lb-finding--method"
                  onClick={() => jumpToWorkspace('sedgs', true)}
                >
                  <div className="lb-finding__kicker">
                    <span>强遮挡场景重建</span>
                    <ArrowUpRight className="h-4 w-4" />
                  </div>
                  <div className="lb-finding__num">
                    +1.45<small>dB PSNR</small>
                  </div>
                  <p className="lb-finding__desc">
                    sim_corner · 8 个训练视角<br />
                    G5（表面权重 0.01）对比 G1，深度 MAE 降低 43.2%。
                  </p>
                </button>

                <button
                  type="button"
                  className="lb-finding lb-finding--coverage"
                  onClick={() => {
                    setProfile('spread16')
                    setProtocol('all')
                    setMetric('psnr_db')
                    setDeltaFocus('coverage')
                    jumpToWorkspace('analytics', true)
                  }}
                >
                  <div className="lb-finding__kicker">
                    <span>训练视角覆盖</span>
                    <ArrowUpRight className="h-4 w-4" />
                  </div>
                  <div className="lb-finding__num">
                    {coverageDelta === null ? '—' : `${coverageDelta >= 0 ? '+' : ''}${coverageDelta.toFixed(2)}`}
                    <small>dB PSNR</small>
                  </div>
                  <p className="lb-finding__desc">
                    H200 · 分散 16 视角对比连续 16 视角<br />
                    {coveragePairs.length ? `${coveragePairs.length} 个配对切片的平均差值。` : '配对数据尚未载入。'}
                  </p>
                </button>

                <Link
                  to="/showcase?exhibit=coffee-dn"
                  className="lb-finding"
                >
                  <div className="lb-finding__kicker">
                    <span>跨高度重建</span>
                    <ArrowUpRight className="h-4 w-4" />
                  </div>
                  <div className="lb-finding__num">
                    4.57<small>cm Z-MAE</small>
                  </div>
                  <p className="lb-finding__desc">
                    Coffee Room · DN-Splatter<br />
                    跨高度留出深度误差，展厅可查看 2.7 MB 的 SOG 模型。
                  </p>
                </Link>
              </section>
            </div>
          )}
          {loading ? (
            <div className="lb-card flex flex-col items-center gap-3 py-24 text-center at-mono text-xs text-[var(--lb-mute)]">
              <Sparkles className="h-6 w-6 animate-pulse text-[var(--lb-accent)]" />
              <span>正在载入实验记录和图版…</span>
            </div>
          ) : <>
            {(panoramaMode || activeWorkspace === 'sedgs') && (
              <div id="lab-ws-sedgs" className="space-y-6">
                <SeDgsPro6000Section />
                <LocalGpuLiveProofCard />
                <LiveBenchmarkPanel />
              </div>
            )}

            {(panoramaMode || activeWorkspace === 'analytics') && (
              <div id="lab-ws-analytics">
                <AnalyticsMatrixSection
                  rows={rows}
                  deltas={deltas}
                  round2={round2}
                  protocol={protocol}
                  setProtocol={setProtocol}
                  profile={profile}
                  setProfile={setProfile}
                  metric={metric}
                  setMetric={setMetric}
                  methods={methods}
                  toggleMethod={toggleMethod}
                  isDark={isDark}
                  onInspectRow={setInspectRow}
                  deltaFocus={deltaFocus}
                  setDeltaFocus={setDeltaFocus}
                />
              </div>
            )}

            {(panoramaMode || activeWorkspace === 'archive') && (
              <div id="lab-ws-archive" className="space-y-6">
                <AcademicTableSection
                  rows={filteredForTable}
                  profile={profile}
                  protocol={protocol}
                  onInspectRow={setInspectRow}
                />
                <DarkroomGallerySection
                  comparisons={comparisons}
                  rows={rows}
                  deltas={deltas}
                  onOpenLightbox={openLightbox}
                />
              </div>
            )}
          </>}
        </div>
      </div>

      {/* Slide-Over Specimen Inspector Drawer */}
      <SpecimenDrawer
        row={inspectRow}
        allRows={rows}
        deltas={deltas}
        comparisons={comparisons}
        onClose={() => setInspectRow(null)}
        onOpenLightbox={(payload) => openLightbox(payload)}
        onOpenVaultAsset={() => {
          window.location.href = '/showcase'
        }}
      />

      {/* Pro Darkroom Loupe Lightbox */}
      <LoupeLightbox item={lightboxItem} list={lightboxList} onSelect={setLightboxItem} />
    </div>
  )
}
