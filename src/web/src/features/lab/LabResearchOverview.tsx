import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDownToLine, ArrowUpRight, Maximize2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { LightboxPayload } from './types'

const ROOT = '/lab-data/se-dgs'
const REPORT_URL = `${ROOT}/multiseed.json`

type ReplicationScene = 'sim_r7' | 'coffee_room'

interface PairedStatistic {
  scene: ReplicationScene
  metric: string
  n: number
  planned_n: number
  mean: number | null
  ci95_low: number | null
  ci95_high: number | null
}

interface ReplicationReport {
  gpu: string | null
  steps: number
  seeds: number[]
  completed: number
  planned: number
  scenes: Record<ReplicationScene, { train_views: number; holdout_views: number }>
  statistics: PairedStatistic[]
}

export function useLabReplication() {
  return useQuery({
    queryKey: ['lab-se-dgs-multiseed'],
    queryFn: async ({ signal }): Promise<ReplicationReport> => {
      const response = await fetch(REPORT_URL, { signal })
      if (!response.ok) throw new Error('复验数据加载失败')
      return response.json()
    },
    staleTime: 5 * 60_000,
    retry: false,
  })
}

const SCENES = {
  sim_r7: {
    label: 'R7 仿真',
    reference: '仿真真值深度',
    question: '边缘代价来自表面权重吗？',
    experiment: '固定采集、初始化和训练预算，在验证视角比较表面权重 0.005、0.01、0.02。候选定版后，在预留视角同时检验深度 MAE、边缘 MAE 和 SSIM。',
  },
  coffee_room: {
    label: 'Coffee Room',
    reference: 'iPhone 传感器参考深度',
    question: '低重叠区域能从自适应门控受益吗？',
    experiment: '固定训练和留出划分，配对比较 G1、默认 G5 与仅启用 Opt A 的 G5。按留出视角的可见重叠率报告证实率、深度 MAE 和 PSNR。',
  },
} satisfies Record<ReplicationScene, { label: string; reference: string; question: string; experiment: string }>

const METRICS = [
  { key: 'depth_mae_m', label: '深度 MAE', unit: 'mm', scale: 1000, digits: 2, direction: '↓' },
  { key: 'depth_edge_mae_m', label: '边缘 MAE', unit: 'mm', scale: 1000, digits: 2, direction: '↓' },
  { key: 'ssim', label: 'SSIM', unit: '', scale: 1, digits: 4, direction: '↑' },
  { key: 'psnr_db', label: 'PSNR', unit: 'dB', scale: 1, digits: 2, direction: '↑' },
  { key: 'lpips', label: 'LPIPS', unit: '', scale: 1, digits: 4, direction: '↓' },
  { key: 'depth_rmse_m', label: '深度 RMSE', unit: 'mm', scale: 1000, digits: 2, direction: '↓' },
  { key: 'depth_abs_rel', label: 'AbsRel', unit: '', scale: 1, digits: 4, direction: '↓' },
  { key: 'depth_log_mae', label: 'Log MAE', unit: '', scale: 1, digits: 4, direction: '↓' },
]

const PLATES: LightboxPayload[] = [
  {
    src: '/showcase-media/embodiedsplat-se-dgs-architecture.png',
    caption: 'SE-DGS 方法架构',
    subtitle: 'SE-Gate 证据分流 · DMOS 几何监督 · Embodied-NBV 仿真选视',
  },
  {
    src: `${ROOT}/se_gate_coffee_room.png`,
    caption: 'Coffee Room 三态门控',
    subtitle: '从左至右为原始图像、DA3 深度、原生置信度和 SE-Gate 三态图',
  },
  {
    src: `${ROOT}/montage_selfcap28.jpg`,
    caption: '自采双高度留出图版',
    subtitle: '28 个训练视角 · 7 个留出视角 · GT / G0 / G1 / G3 / G5',
  },
]

function signed(value: number | null | undefined, scale: number, digits: number) {
  if (value == null) return '—'
  return `${value < 0 ? '−' : value > 0 ? '+' : ''}${Math.abs(value * scale).toFixed(digits)}`
}

function PairedDepthChart({ statistics }: { statistics: PairedStatistic[] }) {
  const metrics = METRICS.slice(0, 2)
  const rows = metrics.map((metric) => ({
    metric,
    stat: statistics.find((entry) => entry.metric === metric.key),
  }))
  const extent = Math.max(1, ...rows.flatMap(({ stat }) => [
    Math.abs((stat?.mean ?? 0) * 1000),
    Math.abs((stat?.ci95_low ?? 0) * 1000),
    Math.abs((stat?.ci95_high ?? 0) * 1000),
  ]))
  const step = extent <= 5 ? 1 : 10
  const limit = Math.ceil(extent / step) * step
  const position = (value: number) => 50 + (value * 1000 / limit) * 50

  return (
    <div className="lb-paired-chart" aria-label="深度和边缘误差的配对差及 95% 区间">
      <div className="lb-paired-axis" aria-hidden="true">
        <span>−{limit}</span><span>0</span><span>+{limit} mm</span>
      </div>
      {rows.map(({ metric, stat }) => (
        <div className="lb-paired-row" key={metric.key}>
          <span>{metric.label} {metric.direction}</span>
          <div className="lb-paired-track" aria-hidden="true">
            {stat?.ci95_low != null && stat.ci95_high != null && (
              <i style={{ left: `${position(stat.ci95_low)}%`, width: `${position(stat.ci95_high) - position(stat.ci95_low)}%` }} />
            )}
            {stat?.mean != null && <b style={{ left: `${position(stat.mean)}%` }} />}
          </div>
          <div className="lb-paired-value">
            <strong>{signed(stat?.mean, metric.scale, metric.digits)} <small>{metric.unit}</small></strong>
            <span>{stat?.ci95_low == null || stat.ci95_high == null
              ? '区间待计算'
              : `[${signed(stat.ci95_low, metric.scale, metric.digits)}, ${signed(stat.ci95_high, metric.scale, metric.digits)}]`}</span>
          </div>
        </div>
      ))}
    </div>
  )
}

interface LabResearchOverviewProps {
  report: ReplicationReport | undefined
  reportUnavailable: boolean
  onOpenPlate: (plate: LightboxPayload, list: LightboxPayload[]) => void
}

export function LabResearchOverview({ report, reportUnavailable, onOpenPlate }: LabResearchOverviewProps) {
  const [sceneId, setSceneId] = useState<ReplicationScene>('sim_r7')
  const scene = SCENES[sceneId]
  const stats = report?.statistics.filter((row) => row.scene === sceneId) ?? []
  const depth = stats.find((row) => row.metric === 'depth_mae_m')
  const edge = stats.find((row) => row.metric === 'depth_edge_mae_m')
  const ssim = stats.find((row) => row.metric === 'ssim')
  const setup = report?.scenes[sceneId]
  const allCrossZero = stats.length === METRICS.length && stats.every((stat) =>
    stat.n === stat.planned_n && stat.ci95_low != null && stat.ci95_high != null
    && stat.ci95_low <= 0 && stat.ci95_high >= 0,
  )
  const depthTradeoff = depth?.ci95_high != null && depth.ci95_high < 0
    && edge?.ci95_low != null && edge.ci95_low > 0
    && depth.n === depth.planned_n && edge.n === edge.planned_n
  const headline = depthTradeoff ? '深度更准，边缘误差上升'
    : allCrossZero ? '实景收益尚未稳定'
    : '观察同种子的配对差'

  return (
    <div className="lb-research-content">
      <section id="lab-replication" className="lb-card lb-replication" aria-labelledby="lab-replication-heading">
        <header className="lb-research-heading">
          <div>
            <p className="lb-kicker">重复性检验</p>
            <h2 id="lab-replication-heading">三种子配对复验</h2>
          </div>
          {report && <a className="lb-btn" href={REPORT_URL} download>
            <ArrowDownToLine size={15} aria-hidden="true" /> 下载复验数据
          </a>}
        </header>
        {report && setup ? (
          <div className="lb-replication-grid">
            <div>
              <div className="lb-replication-tabs" role="group" aria-label="选择复验场景">
                {Object.entries(SCENES).map(([id, item]) => (
                  <button key={id} type="button" aria-pressed={sceneId === id}
                    onClick={() => setSceneId(id as ReplicationScene)}>{item.label}</button>
                ))}
              </div>
              <div className="lb-replication-result" aria-live="polite">
                <h3>{headline}</h3>
                <p>{setup.train_views} 训练 / {setup.holdout_views} 留出 · {scene.reference}</p>
                {allCrossZero && <p>8 项指标的配对区间均跨过零。</p>}
                {depthTradeoff && ssim?.ci95_high != null && ssim.ci95_high < 0 && (
                  <p>同批次 SSIM 平均下降 {Math.abs(ssim.mean ?? 0).toFixed(4)}。</p>
                )}
              </div>
              <PairedDepthChart statistics={stats} />
              <p className="lb-replication-method">
                G5 − G1 · 均值与 95% Student t 区间 · 种子 {report.seeds.join(' / ')}
                <br />{report.gpu ? `${report.gpu} · ` : ''}每次 {report.steps.toLocaleString('en-US')} 步 · 区间反映固定场景与划分下的种子波动
              </p>
              <details className="lb-research-details">
                <summary>查看全部 8 项指标</summary>
                <div className="lb-research-table-wrap">
                  <table aria-label="同种子配对差明细">
                    <thead><tr><th scope="col">指标</th><th scope="col">均值差</th><th scope="col">95% 区间</th><th scope="col">种子</th></tr></thead>
                    <tbody>
                      {METRICS.map((metric) => {
                        const stat = stats.find((entry) => entry.metric === metric.key)
                        return (
                          <tr key={metric.key}>
                            <th scope="row">{metric.label} {metric.direction}{metric.unit ? ` (${metric.unit})` : ''}</th>
                            <td>{signed(stat?.mean, metric.scale, metric.digits)}</td>
                            <td>{stat?.ci95_low == null || stat.ci95_high == null ? '—'
                              : `[${signed(stat.ci95_low, metric.scale, metric.digits)}, ${signed(stat.ci95_high, metric.scale, metric.digits)}]`}</td>
                            <td>{stat ? `${stat.n}/${stat.planned_n}` : '—'}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
            <aside className="lb-research-next">
              <p className="lb-kicker">下一轮实验 · 待验证</p>
              <h3>{scene.question}</h3>
              <p>{scene.experiment}</p>
            </aside>
          </div>
        ) : <p className="lb-replication-empty" role="status">
          {reportUnavailable || report ? '复验数据暂不可用。' : '正在载入复验数据…'}
        </p>}
      </section>

      <section id="lab-core-assets" className="lb-card lb-research-assets" aria-labelledby="lab-core-assets-title">
        <header className="lb-research-heading">
          <div>
            <p className="lb-kicker">方法 · 诊断 · 重建</p>
            <h2 id="lab-core-assets-title">核心科研资产</h2>
          </div>
          <Link to="/showcase?exhibit=r7" className="lb-btn">查看 R7 三维模型 <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </header>
        <div className="lb-research-asset-grid">
          {PLATES.map((plate) => (
            <button key={plate.src} type="button" className="lb-research-asset"
              onClick={() => onOpenPlate(plate, PLATES)}>
              <img src={plate.src} alt="" loading="lazy" decoding="async" />
              <span className="lb-research-asset-title">{plate.caption}<Maximize2 size={15} aria-hidden="true" /></span>
              <span className="lb-research-asset-note">{plate.subtitle}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
