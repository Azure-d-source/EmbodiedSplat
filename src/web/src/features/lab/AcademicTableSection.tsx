import { useMemo, useState } from 'react'
import { ArrowUpRight, Check, Code2, Download, FileJson, Search } from 'lucide-react'
import { toast } from 'sonner'
import {
  METHOD_COLORS,
  METRICS,
  generateLatexTable,
  numericMetricValue,
  type MetricKey,
  type SummaryRow,
} from './types'

interface AcademicTableSectionProps {
  rows: SummaryRow[]
  profile: string
  protocol: string
  onInspectRow: (row: SummaryRow) => void
}

export function AcademicTableSection({
  rows,
  profile,
  protocol,
  onInspectRow,
}: AcademicTableSectionProps) {
  const [query, setQuery] = useState('')
  const [sortCol, setSortCol] = useState<MetricKey>('psnr_db')
  const [sortAsc, setSortAsc] = useState(false)
  const [copiedLatex, setCopiedLatex] = useState(false)

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter(
      (r) =>
        r.scene.toLowerCase().includes(q) ||
        r.method.toLowerCase().includes(q) ||
        r.profile.toLowerCase().includes(q),
    )
  }, [rows, query])

  const sortedRows = useMemo(() => {
    const meta = METRICS.find((m) => m.key === sortCol) ?? METRICS[0]
    return [...searched].sort((a, b) => {
      const diff = numericMetricValue(a, meta) - numericMetricValue(b, meta)
      return sortAsc ? diff : -diff
    })
  }, [searched, sortCol, sortAsc])

  const colRanges = useMemo(() => {
    if (sortedRows.length === 0) {
      return {
        psnrBest: -1,
        psnrMax: 30,
        ssimBest: -1,
        zBest: 99,
        zMax: 0.5,
        hitBest: -1,
        edgeBest: 99,
      }
    }
    return {
      psnrBest: Math.max(...sortedRows.map((r) => r.psnr_db)),
      psnrMax: Math.max(...sortedRows.map((r) => r.psnr_db), 1),
      ssimBest: Math.max(...sortedRows.map((r) => r.ssim)),
      zBest: Math.min(...sortedRows.map((r) => (r.z_mae_m > 0 ? r.z_mae_m : 99))),
      zMax: Math.max(...sortedRows.map((r) => r.z_mae_m), 0.1),
      hitBest: Math.max(...sortedRows.map((r) => r.z_hit_rate_5cm ?? 0)),
      edgeBest: Math.min(...sortedRows.map((r) => (r.strong_edge_mae > 0 ? r.strong_edge_mae : 99))),
    }
  }, [sortedRows])

  const exportCsv = () => {
    if (sortedRows.length === 0) return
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
      ...sortedRows.map((r) => header.map((k) => r[k as keyof SummaryRow]).join(',')),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `xingshi-lingjing-${profile}-${protocol}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
    toast.success(`已导出 ${sortedRows.length} 条科研记录 CSV`)
  }

  const exportJson = () => {
    if (sortedRows.length === 0) return
    const blob = new Blob([JSON.stringify(sortedRows, null, 2)], { type: 'application/json;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `xingshi-lingjing-${profile}-${protocol}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    toast.success(`已导出 ${sortedRows.length} 条科研记录 JSON`)
  }

  const copyLatex = () => {
    const tex = generateLatexTable(sortedRows, profile, protocol)
    if (!tex) return
    navigator.clipboard
      .writeText(tex)
      .then(() => {
        setCopiedLatex(true)
        toast.success('已复制论文级 LaTeX (booktabs) 三线表源码')
        setTimeout(() => setCopiedLatex(false), 1800)
      })
      .catch(() => toast.error('复制 LaTeX 源码失败'))
  }

  return (
    <section className="lb-card space-y-5">
      <div className="lb-sec-head">
        <div>
          <span className="lb-kicker">CABIN 04 · PUBLICATION-READY ACADEMIC TABLE &amp; EXPORT KIT</span>
          <h2 className="mt-1.5">三线学术数据总表与论文级交付中心（{sortedRows.length} 条记录）</h2>
          <p>
            当前切片：<code>{profile}</code> · <code>{protocol}</code>。支持列头排序、关键词即时检索、行内性能微条与 Top-3 排名徽章；点击任意行呼出右侧「实验解剖抽屉」。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--lb-mute)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="检索场景或方法…"
              className="h-[34px] w-44 rounded-lg border border-[var(--lb-line)] bg-[var(--lb-bg)] pl-8 pr-3 text-xs text-[var(--lb-ink)] placeholder:text-[var(--lb-mute)] focus:border-[var(--lb-accent)] focus:outline-none"
            />
          </div>
          <button type="button" className="lb-btn" onClick={exportCsv}>
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button type="button" className="lb-btn" onClick={exportJson}>
            <FileJson className="w-3.5 h-3.5" /> JSON
          </button>
          <button type="button" className="lb-btn lb-btn--primary" onClick={copyLatex}>
            {copiedLatex ? <Check className="w-3.5 h-3.5" /> : <Code2 className="w-3.5 h-3.5" />}
            {copiedLatex ? '已复制 LaTeX' : '复制 LaTeX 三线表'}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="lb-table">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Scene</th>
              <th>Method</th>
              <th>Views</th>
              {METRICS.map((m) => (
                <th
                  key={m.key}
                  className="cursor-pointer select-none hover:text-[var(--lb-accent)]"
                  onClick={() => {
                    if (sortCol === m.key) setSortAsc((a) => !a)
                    else {
                      setSortCol(m.key)
                      setSortAsc(!m.higherBetter)
                    }
                  }}
                >
                  {m.short} {sortCol === m.key ? (sortAsc ? '↑' : '↓') : ''}
                </th>
              ))}
              <th>Peak VRAM</th>
              <th className="text-right">详情</th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((r, i) => {
              const rankBadge =
                i === 0
                  ? 'bg-amber-400/20 text-amber-600 border-amber-400/40'
                  : i === 1
                    ? 'bg-sky-400/20 text-sky-600 border-sky-400/40'
                    : i === 2
                      ? 'bg-orange-400/20 text-orange-600 border-orange-400/40'
                      : 'bg-[var(--lb-bg)] text-[var(--lb-mute)] border-[var(--lb-line)]'
              const psnrPct = Math.min((r.psnr_db / colRanges.psnrMax) * 100, 100)
              const hitPct = Math.min((r.z_hit_rate_5cm ?? 0) * 100, 100)
              return (
                <tr
                  key={`${r.scene}-${r.method}-${r.profile}-${r.protocol}`}
                  onClick={() => onInspectRow(r)}
                >
                  <td>
                    <span
                      className={`inline-flex h-6 w-7 items-center justify-center rounded-md border at-mono text-[10.5px] font-bold ${rankBadge}`}
                    >
                      {String(i + 1).padStart(2, '0')}
                    </span>
                  </td>
                  <td className="font-semibold text-[var(--lb-ink)]">{r.scene}</td>
                  <td>
                    <span className="inline-flex items-center gap-1.5 at-mono text-xs">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-xs"
                        style={{ background: METHOD_COLORS[r.method] ?? '#2563eb' }}
                      />
                      {r.method}
                    </span>
                  </td>
                  <td className="at-mono text-[var(--lb-sub)]">{r.views}</td>
                  <td className="at-mono">
                    <div className="lb-bar-cell">
                      <span className={r.psnr_db === colRanges.psnrBest ? 'font-bold text-[var(--lb-teal)]' : ''}>
                        {r.psnr_db.toFixed(2)} dB
                      </span>
                      <span className="lb-mini-bar">
                        <i style={{ width: `${psnrPct}%`, background: '#2563eb' }} />
                      </span>
                    </div>
                  </td>
                  <td className={`at-mono ${r.ssim === colRanges.ssimBest ? 'font-bold text-[var(--lb-teal)]' : ''}`}>
                    {r.ssim.toFixed(3)}
                  </td>
                  <td className={`at-mono ${r.z_mae_m === colRanges.zBest ? 'font-bold text-[var(--lb-teal)]' : ''}`}>
                    {r.z_mae_m.toFixed(3)} m
                  </td>
                  <td className="at-mono">
                    <div className="lb-bar-cell">
                      <span className={(r.z_hit_rate_5cm ?? 0) === colRanges.hitBest ? 'font-bold text-[var(--lb-teal)]' : ''}>
                        {hitPct.toFixed(1)}%
                      </span>
                      <span className="lb-mini-bar">
                        <i style={{ width: `${hitPct}%`, background: '#0d9488' }} />
                      </span>
                    </div>
                  </td>
                  <td className="at-mono text-[var(--lb-sub)]">{((r.z_coverage ?? 0) * 100).toFixed(1)}%</td>
                  <td className={`at-mono ${r.strong_edge_mae === colRanges.edgeBest ? 'font-bold text-[var(--lb-teal)]' : ''}`}>
                    {r.strong_edge_mae.toFixed(4)}
                  </td>
                  <td className="at-mono text-[var(--lb-sub)]">
                    {r.train_seconds > 0 ? `${Math.round(r.train_seconds)} s` : '—'}
                  </td>
                  <td className="at-mono text-[var(--lb-mute)]">{Math.round(r.peak_gpu_mib_sampled)} MiB</td>
                  <td className="text-right">
                    <span className="inline-flex items-center gap-1 at-mono text-[10.5px] font-semibold text-[var(--lb-accent)]">
                      解剖 <ArrowUpRight className="w-3 h-3" />
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
