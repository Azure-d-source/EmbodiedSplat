export interface SummaryRow {
  scene: string
  profile: string
  method: string
  status: string
  train_seconds: number
  end_to_end_seconds: number
  peak_gpu_mib_sampled: number
  reference: string
  protocol: string
  views: number
  psnr_db: number
  ssim: number
  strong_edge_mae: number
  z_coverage: number
  z_mae_m: number
  z_hit_rate_5cm: number
}

export interface DeltaRow {
  scene: string
  protocol: string
  baseline: string
  candidate: string
  delta_psnr_db: number
  delta_ssim: number
  delta_strong_edge_mae: number
  delta_z_mae_m: number
  delta_z_coverage: number
}

export interface H200TrendPoint {
  idx: number
  frame: string
  psnr: number
  ssim: number
  z_mae_cm: number
  protocol: string
}

export interface H200WeightMetric {
  rel: string
  views: number
  ply_mb: number
  sha256_short: string
  psnr: number
  ssim: number
  edge_mae: number
  z_mae_cm: number
  z_hit_5cm: number
  z_same_cm: number
  z_cross_cm: number
  train_cmd: string
  trend: H200TrendPoint[]
}

export interface Round2Highlights {
  statusNote: string
  cheese25: {
    title: string
    source: string
    step: number
    arms: {
      arm: string
      label: string
      psnr_db: number
      ssim: number
      strong_edge_mae: number
      views_with_strong_edges: number
    }[]
  }
  nbv16: {
    title: string
    source: string
    rows: {
      layout: string
      policy: string
      carrier: 'arm' | 'rover'
      label: string
      recall: number
      badge: number
      top: number
      cost: number
    }[]
  }
}

export interface LightboxPayload {
  src: string
  caption: string
  subtitle?: string
  metrics?: { label: string; value: string; tone?: 'good' | 'accent' | 'warn' }[]
  plateIndex?: number
}

export type LabCabinId = 'sedgs' | 'vault' | 'analytics' | 'darkroom' | 'table'

export type MetricKey =
  | 'psnr_db'
  | 'ssim'
  | 'z_mae_m'
  | 'z_hit_rate_5cm'
  | 'z_coverage'
  | 'strong_edge_mae'
  | 'train_seconds'

export interface MetricMeta {
  key: MetricKey
  label: string
  short: string
  unit: string
  higherBetter: boolean
  decimals: number
  scale?: number
}

export const METRICS: MetricMeta[] = [
  { key: 'psnr_db', label: 'PSNR', short: 'PSNR', unit: 'dB', higherBetter: true, decimals: 2 },
  { key: 'ssim', label: 'SSIM', short: 'SSIM', unit: '', higherBetter: true, decimals: 3 },
  { key: 'z_mae_m', label: 'Z-MAE 深度误差', short: 'Z-MAE', unit: 'm', higherBetter: false, decimals: 3 },
  { key: 'z_hit_rate_5cm', label: '5cm 几何命中', short: '5cm Hit', unit: '%', higherBetter: true, decimals: 1, scale: 100 },
  { key: 'z_coverage', label: '深度覆盖率', short: 'Z-Cov', unit: '%', higherBetter: true, decimals: 1, scale: 100 },
  { key: 'strong_edge_mae', label: '强边缘 MAE', short: 'Edge MAE', unit: '', higherBetter: false, decimals: 4 },
  { key: 'train_seconds', label: 'H200 耗时', short: 'Time', unit: 's', higherBetter: false, decimals: 0 },
]

export const ALL_METHODS = ['3dgs', 'dn', 'dn-depth', 'dn-normal', 'dn-rgb', 'splatfacto'] as const

export const METHOD_COLORS: Record<string, string> = {
  '3dgs': '#334155',
  dn: '#2563eb',
  'dn-depth': '#0d9488',
  'dn-normal': '#0284c7',
  'dn-rgb': '#7c3aed',
  splatfacto: '#ea580c',
}

export const METHOD_LABELS: Record<string, string> = {
  '3dgs': '3DGS 2023',
  dn: 'DN-Splatter',
  'dn-depth': 'DN-Depth',
  'dn-normal': 'DN-Normal',
  'dn-rgb': 'DN-RGB',
  splatfacto: 'Splatfacto',
}

export const PROTOCOLS = [
  { id: 'all', label: 'All Views', desc: '全量留出视角' },
  { id: 'same', label: 'Same-Height', desc: '同高度留出' },
  { id: 'cross', label: 'Cross-Height', desc: '跨高度泛化' },
  { id: 'head_low', label: 'Head-Low', desc: '仿真低姿留出' },
  { id: 'head_raised', label: 'Head-Raised', desc: '仿真抬头留出' },
] as const

export const PROFILE_META: Record<string, { label: string; group: 'indoor' | 'sim' }> = {
  spread16: { label: 'spread16 · 分散 16', group: 'indoor' },
  spread32: { label: 'spread32 · 分散 32', group: 'indoor' },
  full: { label: 'full · 全视角', group: 'indoor' },
  contiguous16: { label: 'contiguous16 · 连续 16', group: 'indoor' },
  spread16_filtered: { label: 'spread16_filtered · 保边滤波', group: 'indoor' },
  mixed16: { label: 'mixed16 · 双高度混合', group: 'sim' },
  low16: { label: 'low16 · 纯低姿 16', group: 'sim' },
  low16_rot: { label: 'low16_rot · 低姿+旋转', group: 'sim' },
  low16_trans: { label: 'low16_trans · 低姿+平移', group: 'sim' },
}

export const SCENE_TO_VAULT_ASSET: Record<string, string> = {
  coffee_room: 'coffee-dn',
  koivu: 'koivu-dn',
  sim_r7: 'r7',
}

export function formatMetricValue(row: SummaryRow, meta: MetricMeta): string {
  const raw = Number(row[meta.key])
  if (!Number.isFinite(raw)) return '—'
  const val = meta.scale ? raw * meta.scale : raw
  return `${val.toFixed(meta.decimals)}${meta.unit ? ` ${meta.unit}` : ''}`
}

export function numericMetricValue(row: SummaryRow, meta: MetricMeta): number {
  const raw = Number(row[meta.key])
  if (!Number.isFinite(raw)) return 0
  return meta.scale ? raw * meta.scale : raw
}

export function parseComparisonFilename(fname: string): {
  scene: string
  profile: string
  protocol: string
} {
  const clean = fname.replace(/^comparison-/, '').replace(/\.webp$/, '')
  const parts = clean.split('-')
  const protocol = parts[parts.length - 1] ?? 'all'
  const profile = parts[parts.length - 2] ?? 'spread16'
  const scene = parts.slice(0, -2).join('-')
  return { scene, profile, protocol }
}

/** Computes non-dominated Pareto frontier points for (minimize train_seconds, optimize metric). */
export function computeParetoFrontier(
  points: { x: number; y: number; scene: string; method: string }[],
  higherBetter: boolean,
): { x: number; y: number }[] {
  const valid = points.filter((p) => p.x > 0 && Number.isFinite(p.y))
  if (valid.length === 0) return []
  const sorted = [...valid].sort((a, b) => a.x - b.x || (higherBetter ? b.y - a.y : a.y - b.y))
  const frontier: { x: number; y: number }[] = []
  let bestY = higherBetter ? -Infinity : Infinity
  for (const p of sorted) {
    const dominates = higherBetter ? p.y > bestY : p.y < bestY
    if (dominates) {
      frontier.push({ x: p.x, y: p.y })
      bestY = p.y
    }
  }
  return frontier
}

/** Generates publication-ready LaTeX booktabs table source. */
export function generateLatexTable(rows: SummaryRow[], profile: string, protocol: string): string {
  if (rows.length === 0) return ''
  const bestPsnr = Math.max(...rows.map((r) => r.psnr_db))
  const bestSsim = Math.max(...rows.map((r) => r.ssim))
  const bestZ = Math.min(...rows.map((r) => (r.z_mae_m > 0 ? r.z_mae_m : 99)))
  const bestHit = Math.max(...rows.map((r) => r.z_hit_rate_5cm ?? 0))

  const esc = (s: string) => s.replace(/_/g, '\\_')
  const lines = [
    '% Generated by 行视棱境 Asset Workbench',
    '\\begin{table}[t]',
    '\\centering',
    `\\caption{Quantitative comparison under \\texttt{${esc(profile)}} (${esc(protocol)} protocol). Best results in \\textbf{bold}.}`,
    '\\begin{tabular}{llccccr}',
    '\\toprule',
    'Scene & Method & PSNR ($\\uparrow$) & SSIM ($\\uparrow$) & Z-MAE ($\\downarrow$) & 5cm Hit ($\\uparrow$) & Time (s) \\\\',
    '\\midrule',
    ...rows.map((r) => {
      const p = r.psnr_db === bestPsnr ? `\\textbf{${r.psnr_db.toFixed(2)}}` : r.psnr_db.toFixed(2)
      const s = r.ssim === bestSsim ? `\\textbf{${r.ssim.toFixed(3)}}` : r.ssim.toFixed(3)
      const z = r.z_mae_m === bestZ ? `\\textbf{${r.z_mae_m.toFixed(3)}}` : r.z_mae_m.toFixed(3)
      const hVal = (r.z_hit_rate_5cm ?? 0) * 100
      const h = (r.z_hit_rate_5cm ?? 0) === bestHit ? `\\textbf{${hVal.toFixed(1)}\\%}` : `${hVal.toFixed(1)}\\%`
      const t = r.train_seconds > 0 ? Math.round(r.train_seconds).toString() : '--'
      return `${esc(r.scene)} & \\texttt{${esc(r.method)}} & ${p} & ${s} & ${z} & ${h} & ${t} \\\\`
    }),
    '\\bottomrule',
    '\\end{tabular}',
    '\\end{table}',
  ]
  return lines.join('\n')
}
