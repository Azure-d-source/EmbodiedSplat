import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts'
import { Compass, Sparkles, Zap } from 'lucide-react'
import {
  ALL_METHODS,
  METHOD_COLORS,
  METHOD_LABELS,
  METRICS,
  PROFILE_META,
  PROTOCOLS,
  computeParetoFrontier,
  numericMetricValue,
  type DeltaRow,
  type MetricKey,
  type Round2Highlights,
  type SummaryRow,
} from './types'

interface AnalyticsMatrixSectionProps {
  rows: SummaryRow[]
  deltas: DeltaRow[]
  round2: Round2Highlights | null
  protocol: string
  setProtocol: (p: string) => void
  profile: string
  setProfile: (p: string) => void
  metric: MetricKey
  setMetric: (m: MetricKey) => void
  methods: Record<string, boolean>
  toggleMethod: (m: string) => void
  isDark: boolean
  onInspectRow: (row: SummaryRow) => void
  deltaFocus: 'all' | 'geometry' | 'coverage' | 'dualheight'
  setDeltaFocus: (f: 'all' | 'geometry' | 'coverage' | 'dualheight') => void
}

function heatBg(val: number, min: number, max: number, higherBetter: boolean, isDark: boolean) {
  if (max <= min) return isDark ? 'rgba(96,165,250,0.12)' : 'rgba(37,99,235,0.08)'
  let t = (val - min) / (max - min)
  if (!higherBetter) t = 1 - t
  t = Math.min(Math.max(t, 0), 1)
  if (t < 0.45) {
    const k = t / 0.45
    const alpha = isDark ? 0.36 - k * 0.2 : 0.24 - k * 0.14
    return `rgba(234, 88, 12, ${alpha.toFixed(2)})`
  }
  if (t < 0.65) {
    const alpha = isDark ? 0.16 : 0.12
    return `rgba(59, 130, 246, ${alpha.toFixed(2)})`
  }
  const k = (t - 0.65) / 0.35
  const alpha = isDark ? 0.2 + k * 0.34 : 0.14 + k * 0.28
  return `rgba(13, 148, 136, ${alpha.toFixed(2)})`
}

export function AnalyticsMatrixSection({
  rows,
  deltas,
  round2,
  protocol,
  setProtocol,
  profile,
  setProfile,
  metric,
  setMetric,
  methods,
  toggleMethod,
  isDark,
  onInspectRow,
  deltaFocus,
  setDeltaFocus,
}: AnalyticsMatrixSectionProps) {
  const [nbvLayout, setNbvLayout] = useState<'sim_corner' | 'sim_r7'>('sim_corner')

  const metricMeta = METRICS.find((m) => m.key === metric) ?? METRICS[0]
  const activeMethods = useMemo(() => ALL_METHODS.filter((m) => methods[m]), [methods])

  const availableProfiles = useMemo(() => {
    const s = new Set(rows.map((r) => r.profile))
    const order = [
      'spread16',
      'spread32',
      'full',
      'contiguous16',
      'spread16_filtered',
      'mixed16',
      'low16',
      'low16_rot',
      'low16_trans',
    ]
    return order.filter((p) => s.has(p))
  }, [rows])

  const availableProtocols = useMemo(() => {
    const present = new Set(rows.filter((r) => r.profile === profile).map((r) => r.protocol))
    return PROTOCOLS.map((p) => ({ ...p, hasData: present.has(p.id) }))
  }, [rows, profile])

  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.protocol === protocol &&
          r.profile === profile &&
          methods[r.method] &&
          typeof r[metric] === 'number',
      ),
    [rows, protocol, profile, methods, metric],
  )

  const scenesInView = useMemo(
    () => Array.from(new Set(filtered.map((r) => r.scene))).sort(),
    [filtered],
  )

  // FIG 01: grouped bar + global mean line
  const { barData, meanMetric } = useMemo(() => {
    const vals: number[] = []
    const data = scenesInView.map((sc) => {
      const entry: Record<string, string | number> = { scene: sc }
      filtered
        .filter((r) => r.scene === sc)
        .forEach((r) => {
          const v = Number(numericMetricValue(r, metricMeta).toFixed(metricMeta.decimals))
          entry[r.method] = v
          vals.push(v)
        })
      return entry
    })
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0
    return { barData: data, meanMetric: Number(mean.toFixed(metricMeta.decimals)) }
  }, [scenesInView, filtered, metricMeta])

  // FIG 02: scatter + Pareto frontier
  const { scatterByMethod, paretoLine } = useMemo(() => {
    const allPts: { x: number; y: number; scene: string; method: string; gpu: number; row: SummaryRow }[] = []
    const byM = activeMethods.map((m) => {
      const pts = filtered
        .filter((r) => r.method === m && r.train_seconds > 0)
        .map((r) => {
          const pt = {
            x: Math.round(r.train_seconds),
            y: Number(numericMetricValue(r, metricMeta).toFixed(metricMeta.decimals)),
            gpu: Math.round(r.peak_gpu_mib_sampled),
            scene: r.scene,
            method: r.method,
            row: r,
          }
          allPts.push(pt)
          return pt
        })
      return {
        method: m,
        label: METHOD_LABELS[m] ?? m,
        color: METHOD_COLORS[m] ?? '#2563eb',
        data: pts,
      }
    })
    const frontier = computeParetoFrontier(allPts, metricMeta.higherBetter)
    return { scatterByMethod: byM, paretoLine: frontier }
  }, [activeMethods, filtered, metricMeta])

  // FIG 03: heatmap + row best lookup
  const heat = useMemo(() => {
    const vals = filtered.map((r) => numericMetricValue(r, metricMeta))
    const min = vals.length ? Math.min(...vals) : 0
    const max = vals.length ? Math.max(...vals) : 1
    const map = new Map<string, SummaryRow>()
    const bestByScene = new Map<string, number>()
    filtered.forEach((r) => {
      map.set(`${r.scene}::${r.method}`, r)
      const v = numericMetricValue(r, metricMeta)
      const prev = bestByScene.get(r.scene)
      if (
        prev === undefined ||
        (metricMeta.higherBetter ? v > prev : v < prev)
      ) {
        bestByScene.set(r.scene, v)
      }
    })
    return { min, max, map, bestByScene }
  }, [filtered, metricMeta])

  // FIG 04: grouped paired deltas
  const deltaSummary = useMemo(() => {
    const protoSub = deltas.filter((d) =>
      protocol === 'head_low' || protocol === 'head_raised'
        ? d.protocol === protocol || d.protocol === 'all'
        : d.protocol === protocol,
    )
    const themeSub = protoSub.filter((d) => {
      if (deltaFocus === 'geometry') {
        const bProf = d.baseline.split('/')[0]
        const cProf = d.candidate.split('/')[0]
        return bProf === cProf && d.baseline.endsWith('/3dgs')
      }
      if (deltaFocus === 'coverage') {
        return (
          (d.baseline.startsWith('contiguous16') && d.candidate.startsWith('spread16')) ||
          (d.baseline.startsWith('spread16') && d.candidate.startsWith('spread32'))
        )
      }
      if (deltaFocus === 'dualheight') {
        return (
          d.baseline.startsWith('low16') &&
          (d.candidate.startsWith('mixed16') || d.candidate.startsWith('low16_'))
        )
      }
      return true
    })

    const groups = new Map<string, DeltaRow[]>()
    themeSub.forEach((d) => {
      const key = `${d.baseline} → ${d.candidate}`
      const arr = groups.get(key) ?? []
      arr.push(d)
      groups.set(key, arr)
    })

    const keyName: keyof DeltaRow =
      metric === 'ssim'
        ? 'delta_ssim'
        : metric === 'z_mae_m'
          ? 'delta_z_mae_m'
          : metric === 'strong_edge_mae'
            ? 'delta_strong_edge_mae'
            : metric === 'z_coverage'
              ? 'delta_z_coverage'
              : 'delta_psnr_db'

    const scale = metric === 'z_coverage' ? 100 : 1

    return Array.from(groups.entries())
      .map(([pair, items]) => {
        const vals = items.map((x) => (Number(x[keyName]) || 0) * scale)
        const mean = vals.reduce((a, b) => a + b, 0) / vals.length
        return {
          pair,
          n: vals.length,
          mean,
          min: Math.min(...vals),
          max: Math.max(...vals),
        }
      })
      .sort((a, b) => Math.abs(b.mean) - Math.abs(a.mean))
      .slice(0, 12)
  }, [deltas, protocol, metric, deltaFocus])

  const deltaMaxAbs = useMemo(() => {
    const m = deltaSummary.reduce((acc, d) => Math.max(acc, Math.abs(d.min), Math.abs(d.max)), 0.001)
    return m * 1.12
  }, [deltaSummary])

  const nbvChartData = useMemo(() => {
    if (!round2) return []
    return round2.nbv16.rows
      .filter((r) => r.layout === nbvLayout)
      .map((r) => ({
        name: r.label,
        '表面召回 (%)': Number((r.recall * 100).toFixed(1)),
        '徽章覆检 (%)': Number((r.badge * 100).toFixed(1)),
        '顶部覆检 (%)': Number((r.top * 100).toFixed(1)),
        cost: Number(r.cost.toFixed(2)),
      }))
  }, [round2, nbvLayout])

  const gridStroke = isDark ? 'rgba(147,197,253,0.14)' : 'rgba(37,99,235,0.11)'
  const axisTick = { fontSize: 11, fontFamily: 'var(--mono)', fill: isDark ? '#94a3b8' : '#475569' }

  return (
    <section className="space-y-5">
      {/* Unified Scientific Filter Deck */}
      <div className="lb-card !py-4 !px-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="lb-kicker">CABIN 02 · EMPIRICAL MATRIX CONTROL DECK</span>
            <h2 className="font-serif text-xl font-semibold text-[var(--lb-ink)] mt-1">
              91 项 H200 实验全维度仪控台（完整解锁 5 协议 × 9 Profile × 7 指标）
            </h2>
          </div>
          <span className="at-mono text-[11px] px-3 py-1 rounded-full bg-[var(--lb-accent-soft)] text-[var(--lb-accent)] font-semibold">
            当前命中 {filtered.length} 条实测切片 · 点击任意热力格下钻解剖
          </span>
        </div>

        <div className="grid gap-3 border-t border-[var(--lb-line)] pt-3.5">
          {/* Row 1: Protocol + Metric */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="at-mono text-[10px] font-semibold tracking-widest uppercase text-[var(--lb-mute)]">
                PROTOCOL
              </span>
              <div className="lb-seg">
                {availableProtocols.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!p.hasData}
                    className={`${protocol === p.id ? 'on' : ''} ${!p.hasData ? 'opacity-35 cursor-not-allowed' : ''}`}
                    onClick={() => p.hasData && setProtocol(p.id)}
                    title={p.hasData ? p.desc : `当前 Profile (${profile}) 不含 ${p.label} 协议`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="at-mono text-[10px] font-semibold tracking-widest uppercase text-[var(--lb-mute)]">
                METRIC
              </span>
              <div className="lb-seg">
                {METRICS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    className={metric === m.key ? 'on' : ''}
                    onClick={() => setMetric(m.key)}
                  >
                    {m.short}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Row 2: All 9 Profiles + 6 Method Toggles */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="at-mono text-[10px] font-semibold tracking-widest uppercase text-[var(--lb-mute)]">
                PROFILE (9)
              </span>
              <div className="lb-seg">
                {availableProfiles.map((p) => {
                  const isSim = PROFILE_META[p]?.group === 'sim'
                  return (
                    <button
                      key={p}
                      type="button"
                      className={profile === p ? 'on' : ''}
                      onClick={() => {
                        setProfile(p)
                        // Auto-fallback protocol if new profile doesn't have current protocol
                        const protos = new Set(rows.filter((r) => r.profile === p).map((r) => r.protocol))
                        if (!protos.has(protocol)) setProtocol('all')
                      }}
                      title={PROFILE_META[p]?.label ?? p}
                    >
                      {p}
                      {isSim ? ' ·SIM' : ''}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="at-mono text-[10px] font-semibold tracking-widest uppercase text-[var(--lb-mute)] mr-1">
                METHODS
              </span>
              {ALL_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`lb-method-chip ${methods[m] ? '' : 'off'}`}
                  style={{ ['--mc' as string]: METHOD_COLORS[m] }}
                  onClick={() => toggleMethod(m)}
                >
                  <i /> {m}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Main 4 Charts Grid */}
      <div className="lb-analytics-grid">
        {/* FIG 01: Grouped Bar */}
        <article className="lb-fig lb-fig--7">
          <div className="lb-fig__head">
            <h3 className="lb-fig__title">
              <span>FIG 01</span>各场景多方法 {metricMeta.label} 横向对比
            </h3>
            <span className="lb-fig__sub">
              {profile} · {protocol} · 均值 {meanMetric} {metricMeta.unit}（{metricMeta.higherBetter ? '越高越优' : '越低越优'}）
            </span>
          </div>
          {barData.length === 0 ? (
            <div className="grid h-[320px] place-items-center at-mono text-xs text-[var(--lb-mute)]">
              当前协议与 Profile 组合下暂无记录，请切换上方筛选器
            </div>
          ) : (
            <div style={{ width: '100%', height: 330 }}>
              <ResponsiveContainer>
                <BarChart data={barData} margin={{ top: 12, right: 16, left: 0, bottom: 22 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="scene" tick={axisTick} angle={-18} textAnchor="end" height={54} />
                  <YAxis tick={axisTick} />
                  <ReferenceLine
                    y={meanMetric}
                    stroke="#0284c7"
                    strokeDasharray="5 4"
                    label={{
                      value: `AVG ${meanMetric}`,
                      position: 'insideTopRight',
                      fill: '#0284c7',
                      fontSize: 10,
                      fontFamily: 'var(--mono)',
                    }}
                  />
                  <Tooltip
                    content={({ active, payload, label }) =>
                      active && payload?.length ? (
                        <div className="lb-tip">
                          <div className="text-sky-300 font-semibold mb-1">{label} · {profile}</div>
                          {payload.map((p) => (
                            <div key={String(p.name)} className="flex justify-between gap-5">
                              <span>{METHOD_LABELS[String(p.name)] ?? p.name}</span>
                              <span className="font-semibold">{p.value} {metricMeta.unit}</span>
                            </div>
                          ))}
                        </div>
                      ) : null
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 11, fontFamily: 'var(--mono)' }} />
                  {activeMethods.map((m) => (
                    <Bar key={m} dataKey={m} fill={METHOD_COLORS[m]} radius={[4, 4, 0, 0]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="lb-fig__note">
            蓝色虚线标注当前切片全局均值。在 16 视角稀疏（spread16）与跨高度（cross）协议下，DN-Splatter 几何约束方法在深度精度（Z-MAE / 5cm Hit）上稳定领先纯 RGB 3DGS。
          </p>
        </article>

        {/* FIG 02: Pareto Frontier Scatter */}
        <article className="lb-fig lb-fig--5">
          <div className="lb-fig__head">
            <h3 className="lb-fig__title">
              <span>FIG 02</span>算力耗时 × 质量帕累托前沿
            </h3>
            <span className="lb-fig__sub">气泡面积 = 峰值显存 MiB · 虚线 = Pareto 最优包络</span>
          </div>
          <div style={{ width: '100%', height: 330 }}>
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 12, right: 16, left: 0, bottom: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis type="number" dataKey="x" name="训练耗时" unit="s" tick={axisTick} />
                <YAxis type="number" dataKey="y" name={metricMeta.short} tick={axisTick} />
                <ZAxis type="number" dataKey="gpu" range={[55, 190]} name="峰值显存 MiB" />
                <Tooltip
                  content={({ active, payload }) => {
                    const d = payload?.[0]?.payload as { scene?: string; method?: string; x: number; y: number; gpu?: number } | undefined
                    if (!active || !d || !d.scene) return null
                    return (
                      <div className="lb-tip">
                        <div className="text-sky-300 font-semibold">{d.scene} · {d.method}</div>
                        <div>{metricMeta.short}: <b>{d.y} {metricMeta.unit}</b></div>
                        <div>TRAIN: {d.x} s · VRAM: {d.gpu} MiB</div>
                      </div>
                    )
                  }}
                />
                {paretoLine.length >= 2 && (
                  <Scatter
                    name="Pareto 前沿"
                    data={paretoLine}
                    fill="#0d9488"
                    line={{ stroke: '#0d9488', strokeWidth: 2, strokeDasharray: '5 4' }}
                    shape={() => null as unknown as React.ReactElement}
                    legendType="plainline"
                  />
                )}
                {scatterByMethod.map((s) => (
                  <Scatter
                    key={s.method}
                    name={s.method}
                    data={s.data}
                    fill={s.color}
                    fillOpacity={0.86}
                    onClick={(pt) => {
                      const row = (pt as unknown as { payload?: { row?: SummaryRow } })?.payload?.row
                      if (row) onInspectRow(row)
                    }}
                    className="cursor-pointer"
                  />
                ))}
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <p className="lb-fig__note">
            虚线自动连接当前切片中的非支配解（更短训练耗时 + 更优 {metricMeta.short}），点击任意散点可直接呼出右侧资产解剖抽屉。
          </p>
        </article>

        {/* FIG 03: Heatmap with Best Stars & Click Drill-down */}
        <article className="lb-fig">
          <div className="lb-fig__head">
            <h3 className="lb-fig__title">
              <span>FIG 03</span>场景 × 方法定量热力矩阵
            </h3>
            <span className="lb-fig__sub">★ = 该场景最优 · 点击任意格解剖完整档案</span>
          </div>
          <div className="lb-heat-wrap">
            <table className="lb-heat">
              <thead>
                <tr>
                  <th>SCENE</th>
                  {activeMethods.map((m) => <th key={m}>{m}</th>)}
                </tr>
              </thead>
              <tbody>
                {scenesInView.map((sc) => {
                  const rowBest = heat.bestByScene.get(sc)
                  return (
                    <tr key={sc}>
                      <th>{sc}</th>
                      {activeMethods.map((m) => {
                        const cell = heat.map.get(`${sc}::${m}`)
                        if (!cell) return <td key={m} className="na">—</td>
                        const v = numericMetricValue(cell, metricMeta)
                        const isBest = rowBest !== undefined && Math.abs(v - rowBest) < 1e-6
                        return (
                          <td
                            key={m}
                            className={isBest ? 'is-best' : ''}
                            style={{ background: heatBg(v, heat.min, heat.max, metricMeta.higherBetter, isDark) }}
                            title={`${sc} / ${m} — 点击解剖详情：PSNR ${cell.psnr_db.toFixed(2)} dB · Z-MAE ${cell.z_mae_m.toFixed(3)} m`}
                            onClick={() => onInspectRow(cell)}
                          >
                            {isBest && <span className="star">★</span>}
                            {v.toFixed(metricMeta.decimals)}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex items-center justify-between flex-wrap gap-2 at-mono text-[10.5px] text-[var(--lb-mute)]">
            <div className="flex items-center gap-2.5">
              <span>较弱</span>
              <span
                className="inline-block h-2.5 w-40 rounded-full"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(234,88,12,0.42), rgba(59,130,246,0.22), rgba(13,148,136,0.48))',
                }}
              />
              <span>较优（{metricMeta.short}）</span>
            </div>
            <span>青框 ★ 为同场景跨方法最优</span>
          </div>
        </article>

        {/* FIG 04: Grouped Paired-Delta Forest Plot */}
        <article className="lb-fig">
          <div className="lb-fig__head">
            <h3 className="lb-fig__title">
              <span>FIG 04</span>配对消融增量森林图（{deltas.length} 组严格对照）
            </h3>
            <div className="lb-seg">
              {[
                { id: 'geometry', label: '① 几何监督' },
                { id: 'coverage', label: '② 视角分布' },
                { id: 'dualheight', label: '③ 双高度' },
                { id: 'all', label: '全部 Top-12' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={deltaFocus === t.id ? 'on' : ''}
                  onClick={() => setDeltaFocus(t.id as typeof deltaFocus)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          {deltaSummary.length === 0 ? (
            <div className="grid h-48 place-items-center at-mono text-xs text-[var(--lb-mute)]">
              当前协议下该科研命题暂无配对记录，可切换至「All Views」或「全部 Top-12」
            </div>
          ) : (
            <div className="lb-forest">
              {deltaSummary.map((d) => {
                const toPct = (v: number) => 50 + (v / deltaMaxAbs) * 45
                const left = Math.min(toPct(d.min), toPct(d.max))
                const width = Math.max(Math.abs(toPct(d.max) - toPct(d.min)), 1.2)
                const good = metricMeta.higherBetter ? d.mean >= 0 : d.mean <= 0
                return (
                  <div key={d.pair} className="lb-forest__row">
                    <span className="truncate text-[var(--lb-sub)]" title={d.pair}>
                      <b className="text-[var(--lb-ink)] font-semibold">{d.pair}</b>{' '}
                      <span className="text-[var(--lb-mute)]">({d.n})</span>
                    </span>
                    <div className="lb-forest__plot">
                      <span className="lb-forest__zero" />
                      <span className="lb-forest__range" style={{ left: `${left}%`, width: `${width}%` }} />
                      <span
                        className="lb-forest__pt"
                        style={{
                          left: `${toPct(d.mean)}%`,
                          background: good ? '#0d9488' : '#ea580c',
                        }}
                      />
                    </div>
                    <span
                      className="text-right font-semibold tabular-nums"
                      style={{ color: good ? 'var(--lb-teal)' : 'var(--lb-coral)' }}
                    >
                      {d.mean >= 0 ? `+${d.mean.toFixed(3)}` : d.mean.toFixed(3)}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
          <p className="lb-fig__note">
            菱形表示同场景严格配对均值，横线为跨场景极值区间；青色代表向更优方向收敛，橙色代表退化。
          </p>
        </article>

        {/* FIG 05: Local & CPU Verified Breakthroughs (Round-2 Pre-Return Evidence) */}
        {round2 && (
          <article className="lb-fig lb-fig--12">
            <div className="lb-fig__head">
              <div>
                <h3 className="lb-fig__title">
                  <span>FIG 05</span>专项突破验证：自建实拍 DA3 保边初始化 × 双载体 Embodied-NBV
                </h3>
                <p className="text-xs text-[var(--lb-sub)] mt-1">{round2.statusNote}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--lb-teal-soft)] px-3 py-1 at-mono text-[10.5px] font-semibold text-[var(--lb-teal)]">
                <Sparkles className="w-3.5 h-3.5" /> 100% 实测 CSV 驱动（第二轮云端 H200 回传后自动无缝扩展）
              </span>
            </div>

            <div className="grid gap-5 lg:grid-cols-[1fr_1.35fr]">
              {/* Left: Cheese25 DA3 Initialization Ablation */}
              <div className="rounded-2xl border border-[var(--lb-line)] bg-[var(--lb-bg)] p-4 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 at-mono text-[11px] font-semibold text-[var(--lb-accent)]">
                      <Zap className="w-3.5 h-3.5" /> 自建 25 帧实拍 · DA3 初始化消融
                    </span>
                    <span className="at-mono text-[10px] text-[var(--lb-mute)]">Brush @ 400 steps</span>
                  </div>
                  <p className="mt-1.5 text-xs text-[var(--lb-sub)]">
                    相比传统纯 COLMAP 稀疏初始化，注入 DA3-BASE 稠密几何锚点仅 400 步即实现 <b className="text-[var(--lb-teal)]">+3.70 dB PSNR</b> 跃升，强边缘误差下降 <b className="text-[var(--lb-teal)]">18.2%</b>。
                  </p>
                </div>

                <div className="space-y-3">
                  {round2.cheese25.arms.map((arm) => {
                    const isBest = arm.arm === 'a1-da3'
                    const pct = Math.min((arm.psnr_db / 26) * 100, 100)
                    return (
                      <div
                        key={arm.arm}
                        className={`rounded-xl border p-3 transition ${
                          isBest
                            ? 'border-[var(--lb-accent)] bg-[var(--lb-surface)] shadow-xs'
                            : 'border-[var(--lb-line)] bg-[var(--lb-surface-soft)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--lb-ink)]">
                            {arm.label}
                            {isBest && (
                              <span className="ml-2 rounded-full bg-[var(--lb-teal-soft)] px-2 py-0.5 at-mono text-[9.5px] text-[var(--lb-teal)]">
                                +3.70 dB BEST
                              </span>
                            )}
                          </span>
                          <span className="at-mono font-bold text-[var(--lb-accent)]">{arm.psnr_db.toFixed(2)} dB</span>
                        </div>
                        <div className="mt-2 h-2 rounded-full bg-[var(--lb-bg-2)] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              background: isBest
                                ? 'linear-gradient(90deg, #2563eb, #0d9488)'
                                : arm.arm === 'a2-da3-filtered'
                                  ? 'linear-gradient(90deg, #0284c7, #38bdf8)'
                                  : '#94a3b8',
                            }}
                          />
                        </div>
                        <div className="mt-2 flex items-center justify-between at-mono text-[10.5px] text-[var(--lb-mute)]">
                          <span>SSIM <b className="text-[var(--lb-ink)]">{arm.ssim.toFixed(4)}</b></span>
                          <span>强边缘 MAE <b className="text-[var(--lb-ink)]">{arm.strong_edge_mae.toFixed(4)}</b></span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Right: Dual-Carrier Embodied-NBV 16-View Planning */}
              <div className="rounded-2xl border border-[var(--lb-line)] bg-[var(--lb-bg)] p-4 flex flex-col justify-between gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1.5 at-mono text-[11px] font-semibold text-[var(--lb-violet)]">
                      <Compass className="w-3.5 h-3.5" /> 双载体 Embodied-NBV 16 视点规划对比
                    </span>
                    <p className="mt-1 text-xs text-[var(--lb-sub)]">
                      机械臂 NBV 表面召回率达 <b className="text-[var(--lb-ink)]">96.2%</b>（徽章覆检 99.8%、运动代价降 10.3%）；小车 NBV 将顶部盲区覆检从 14.8% 提升至 <b className="text-[var(--lb-teal)]">48.9%</b>（3.3×）。
                    </p>
                  </div>
                  <div className="lb-seg">
                    <button
                      type="button"
                      className={nbvLayout === 'sim_corner' ? 'on' : ''}
                      onClick={() => setNbvLayout('sim_corner')}
                    >
                      sim_corner
                    </button>
                    <button
                      type="button"
                      className={nbvLayout === 'sim_r7' ? 'on' : ''}
                      onClick={() => setNbvLayout('sim_r7')}
                    >
                      sim_r7
                    </button>
                  </div>
                </div>

                <div style={{ width: '100%', height: 240 }}>
                  <ResponsiveContainer>
                    <BarChart data={nbvChartData} margin={{ top: 10, right: 12, left: -12, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 10.5, fontFamily: 'var(--mono)', fill: isDark ? '#cbd5e1' : '#334155' }} />
                      <YAxis domain={[0, 105]} unit="%" tick={axisTick} />
                      <Tooltip
                        content={({ active, payload, label }) => {
                          if (!active || !payload?.length) return null
                          const raw = payload[0]?.payload as { cost?: number }
                          return (
                            <div className="lb-tip">
                              <div className="text-sky-300 font-semibold mb-1">{label} ({nbvLayout})</div>
                              {payload.map((p) => (
                                <div key={String(p.name)} className="flex justify-between gap-4">
                                  <span>{p.name}</span>
                                  <b>{p.value}%</b>
                                </div>
                              ))}
                              <div className="mt-1 pt-1 border-t border-white/15 text-amber-300">
                                载体运动代价 Cost: {raw?.cost}
                              </div>
                            </div>
                          )
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11, fontFamily: 'var(--mono)' }} />
                      <Bar dataKey="表面召回 (%)" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="徽章覆检 (%)" fill="#0d9488" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="顶部覆检 (%)" fill="#7c3aed" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </article>
        )}
      </div>
    </section>
  )
}
