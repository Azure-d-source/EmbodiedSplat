import { useMemo, useState } from 'react'
import { Compass, Layers, Sparkles } from 'lucide-react'
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts'
import {
  FRONTIER_EXHIBITS,
  FRONTIER_TRACKS,
  PARADIGM_SCORES,
  type FrontierTrackId,
} from './catalog'
import { WingParadigmDiagram } from './WingParadigmDiagram'

const RADAR_DIMS: { key: keyof typeof PARADIGM_SCORES[number]; label: string }[] = [
  { key: 'fps', label: '实时帧率' },
  { key: 'geometry', label: '几何精度' },
  { key: 'texture', label: '光影纹理' },
  { key: 'sparse', label: '稀疏鲁棒' },
  { key: 'compact', label: '资产轻量' },
  { key: 'embodied', label: '具身闭环' },
]

function TrackGlyph({ id }: { id: string }) {
  if (id.includes('3dgs') || id.includes('sog')) {
    return (
      <svg viewBox="0 0 120 56" className="sh-frontier-glyph" aria-hidden="true">
        <ellipse cx="38" cy="28" rx="22" ry="11" transform="rotate(-18 38 28)" />
        <ellipse cx="64" cy="26" rx="18" ry="8" transform="rotate(24 64 26)" className="hot" />
        <ellipse cx="86" cy="32" rx="14" ry="7" transform="rotate(-8 86 32)" />
        <circle cx="38" cy="28" r="2.2" className="dot" />
        <circle cx="64" cy="26" r="2.2" className="dot" />
        <circle cx="86" cy="32" r="2.2" className="dot" />
      </svg>
    )
  }
  if (id.includes('da3') || id.includes('dust3r') || id.includes('colmap')) {
    return (
      <svg viewBox="0 0 120 56" className="sh-frontier-glyph" aria-hidden="true">
        <path d="M14 44 L36 16 L62 32 L86 12 L106 44" />
        <path d="M14 44 L106 44" strokeDasharray="3 3" />
        <circle cx="36" cy="16" r="3" className="hot" />
        <circle cx="62" cy="32" r="3" className="hot" />
        <circle cx="86" cy="12" r="3" className="hot" />
      </svg>
    )
  }
  if (id.includes('point') || id.includes('sugar') || id.includes('dn-splatter')) {
    return (
      <svg viewBox="0 0 120 56" className="sh-frontier-glyph" aria-hidden="true">
        <polygon points="60,8 96,24 84,48 36,48 24,24" />
        <line x1="60" y1="8" x2="60" y2="28" className="hot" />
        <line x1="24" y1="24" x2="60" y2="28" />
        <line x1="96" y1="24" x2="60" y2="28" />
        <line x1="36" y1="48" x2="60" y2="28" />
        <line x1="84" y1="48" x2="60" y2="28" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 120 56" className="sh-frontier-glyph" aria-hidden="true">
      <circle cx="60" cy="28" r="20" strokeDasharray="3 4" />
      <circle cx="60" cy="28" r="9" className="hot" />
      <path d="M20 28 L40 28 M80 28 L100 28 M60 4 L60 12 M60 44 L60 52" />
    </svg>
  )
}

export function FrontierAtlasSection({ isLight = true }: { isLight?: boolean }) {
  const [track, setTrack] = useState<FrontierTrackId>('radiance')
  const [activeExhibitId, setActiveExhibitId] = useState<string | null>(null)
  const [selectedParadigms, setSelectedParadigms] = useState<string[]>([
    'dn-splatter',
    '3dgs',
    'pointcloud',
  ])

  const activeTrack = FRONTIER_TRACKS.find((t) => t.id === track) ?? FRONTIER_TRACKS[0]
  const visibleExhibits = useMemo(
    () => FRONTIER_EXHIBITS.filter((item) => item.track === track),
    [track],
  )

  const toggleParadigm = (id: string) => {
    setSelectedParadigms((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev
      }
      return prev.length >= 3 ? [...prev.slice(1), id] : [...prev, id]
    })
  }

  const radarData = useMemo(
    () =>
      RADAR_DIMS.map((dim) => {
        const row: Record<string, string | number> = { dimension: dim.label }
        for (const p of PARADIGM_SCORES) {
          if (selectedParadigms.includes(p.id)) {
            row[p.id] = p[dim.key] as number
          }
        }
        return row
      }),
    [selectedParadigms],
  )

  const activeParadigmObjects = useMemo(
    () => PARADIGM_SCORES.filter((p) => selectedParadigms.includes(p.id)),
    [selectedParadigms],
  )

  return (
    <section id="pavilion-frontier" className="sh-section" aria-labelledby="pavilion-frontier-title">
      <div className="sh-section__head">
        <div>
          <span className="at-kicker"><b>PAVILION 04</b> FRONTIER SPATIAL VISION ATLAS</span>
          <h2 id="pavilion-frontier-title" className="at-display mt-3">
            前沿视觉技术<em>谱系展墙</em>
          </h2>
          <p className="sh-lede mt-3">
            纵览当代计算机视觉从 3DGS、DN-Splatter、4D 动态高斯到基础几何大模型（DA3 / VGGT / DUSt3R）、点云表征与具身世界模型的演进坐标，厘清行视棱境在学术版图中的定位。
          </p>
        </div>
        <div className="sh-pill-badge">
          <Compass className="w-3.5 h-3.5" />
          <span>4 CURATORIAL WINGS · 11 LANDMARK PARADIGMS</span>
        </div>
      </div>

      {/* 4 Curatorial Wing Switcher */}
      <div className="sh-wing-tabs" role="tablist" aria-label="选择前沿视觉策展分馆">
        {FRONTIER_TRACKS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={track === t.id}
            className={`sh-wing-tab ${track === t.id ? 'on' : ''}`}
            onClick={() => {
              setTrack(t.id)
              setActiveExhibitId(null)
            }}
          >
            <span className="at-mono">{t.code}</span>
            <strong>{t.label}</strong>
          </button>
        ))}
      </div>

      <p className="sh-wing-desc">{activeTrack.desc}</p>

      {/* Academic Paradigm Summary Diagram (interactive bidirectional link with cards below) */}
      <WingParadigmDiagram
        track={track}
        isLight={isLight}
        activeExhibitId={activeExhibitId}
        onHoverExhibit={setActiveExhibitId}
      />

      {/* Curatorial Wall Cards */}
      <div className="sh-frontier-grid">
        {visibleExhibits.map((item) => (
          <article
            key={item.id}
            onMouseEnter={() => setActiveExhibitId(item.id)}
            onMouseLeave={() => setActiveExhibitId(null)}
            className={`sh-frontier-card sh-frontier-card--${item.accent} ${activeExhibitId === item.id ? 'is-linked' : ''}`}
          >
            <div className="sh-frontier-card__top">
              <div className="sh-frontier-card__meta at-mono">
                <span>{item.year}</span>
                <span>·</span>
                <span>{item.venue}</span>
              </div>
              <TrackGlyph id={item.id} />
            </div>

            <div className="sh-frontier-card__rep at-mono">{item.representation}</div>
            <h3 className="at-display sh-frontier-card__title">{item.title}</h3>
            <p className="sh-frontier-card__sub">{item.subtitle}</p>
            <p className="sh-frontier-card__body">{item.breakthrough}</p>

            <div className="sh-frontier-card__formula at-mono">{item.formula}</div>

            <div className="sh-frontier-card__rel">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{item.meridianRelation}</span>
            </div>

            <div className="sh-frontier-card__tags">
              {item.tags.map((tag) => (
                <span key={tag} className="at-mono">{tag}</span>
              ))}
            </div>
          </article>
        ))}
      </div>

      {/* Interactive Paradigm Radar Comparator */}
      <div className="sh-radar-panel">
        <div className="sh-radar-panel__left">
          <div className="sh-radar-panel__head">
            <span className="at-kicker"><b>PARADIGM MATRIX</b> MULTI-FORM BENCHMARK RADAR</span>
            <h3 className="at-display mt-2 text-2xl">六大三维视觉范式能力雷达对照</h3>
            <p className="mt-2 text-sm opacity-75">
              点击下方任意 1–3 种视觉表征范式，在 6 项工程与科研核心维度上叠加对比其综合边界。
            </p>
          </div>

          <div className="sh-paradigm-pills" role="group" aria-label="选择参与对比的视觉范式">
            {PARADIGM_SCORES.map((p) => {
              const on = selectedParadigms.includes(p.id)
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleParadigm(p.id)}
                  className={`sh-paradigm-pill ${on ? 'on' : ''}`}
                  style={{ ['--pc' as string]: p.color }}
                >
                  <i />
                  <span>{p.name}</span>
                </button>
              )
            })}
          </div>

          <div className="sh-paradigm-notes">
            {activeParadigmObjects.map((p) => (
              <div key={p.id} className="sh-paradigm-note">
                <div className="sh-paradigm-note__head">
                  <i style={{ background: p.color }} />
                  <strong>{p.name}</strong>
                  <span className="at-mono">
                    几何 {p.geometry} · 纹理 {p.texture} · 轻量 {p.compact}
                  </span>
                </div>
                <p>{p.summary}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="sh-radar-panel__chart">
          <div className="sh-radar-panel__chart-head at-mono">
            <Layers className="w-3.5 h-3.5" />
            <span>SIX-AXIS VISUAL PARADIGM PROFILE (0–100)</span>
          </div>
          <div style={{ width: '100%', height: 340 }}>
            <ResponsiveContainer>
              <RadarChart data={radarData} outerRadius="74%">
                <PolarGrid stroke={isLight ? 'rgba(26, 65, 126, 0.18)' : 'rgba(236, 231, 220, 0.16)'} />
                <PolarAngleAxis
                  dataKey="dimension"
                  tick={{ fill: 'currentColor', fontSize: 12, fontFamily: 'var(--sans)' }}
                />
                <PolarRadiusAxis
                  angle={30}
                  domain={[0, 100]}
                  tick={{ fill: isLight ? 'rgba(55, 82, 118, 0.72)' : 'rgba(155, 160, 170, 0.7)', fontSize: 10, fontFamily: 'var(--mono)' }}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    background: isLight ? 'rgba(246, 250, 255, 0.96)' : '#17120e',
                    border: isLight ? '1px solid rgba(30, 86, 184, 0.22)' : '1px solid rgba(236, 231, 220, 0.16)',
                    borderRadius: 10,
                    fontSize: 12,
                    color: isLight ? '#0f1f38' : '#ece7dc',
                  }}
                />
                {activeParadigmObjects.map((p) => (
                  <Radar
                    key={p.id}
                    name={p.name}
                    dataKey={p.id}
                    stroke={p.color}
                    fill={p.color}
                    fillOpacity={0.18}
                    strokeWidth={2.2}
                  />
                ))}
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  )
}
