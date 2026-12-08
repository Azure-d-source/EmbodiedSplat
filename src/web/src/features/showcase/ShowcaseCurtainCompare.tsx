import { useState } from 'react'
import { Eye, MoveHorizontal } from 'lucide-react'
import { CURTAIN_SCENES, type CurtainAblationScene } from './catalog'

export function ShowcaseCurtainCompare() {
  const [curtainId, setCurtainId] = useState<CurtainAblationScene['id']>('computer')
  const [split, setSplit] = useState(50)
  const [showRef, setShowRef] = useState(false)

  const scene = CURTAIN_SCENES.find((s) => s.id === curtainId) ?? CURTAIN_SCENES[0]

  return (
    <section id="pavilion-evidence" className="sh-section" aria-labelledby="pavilion-curtain-title">
      <div className="sh-section__head">
        <div>
          <span className="at-kicker">
            <b>PAVILION 03</b> INTERACTIVE SPLIT CURTAIN · 稀疏补盲光学卷帘对比墙
          </span>
          <h2 id="pavilion-curtain-title" className="at-display mt-3">
            拖动光学卷帘：<em>盲区坍塌 vs 主动补盲复原</em>
          </h2>
          <p className="sh-lede mt-3">
            覆盖 4× NVIDIA H200 实训 MuSHRoom 真实室内与 R7 背面盲区实测渲染，左右拖动卷帘并可一键叠加 Ground-Truth 真值参考帧。
          </p>
        </div>

        <div className="sh-filter-pills" role="tablist" aria-label="选择卷帘对比场景">
          {CURTAIN_SCENES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={item.id === curtainId}
              className={item.id === curtainId ? 'on' : ''}
              onClick={() => {
                setCurtainId(item.id)
                setSplit(50)
              }}
            >
              {item.tabLabel}
            </button>
          ))}
        </div>
      </div>

      <div className="grid items-stretch gap-6 lg:grid-cols-[1.55fr_1fr]">
        {/* Interactive Curtain Viewport */}
        <div className="flex flex-col overflow-hidden rounded-2xl border border-[var(--sh-line-2)] bg-[var(--sh-stage-bg)] shadow-[var(--sh-shadow)]">
          <div className="relative h-[340px] w-full select-none overflow-hidden sm:h-[420px]">
            <img
              src={showRef ? scene.refImg : scene.rightImg}
              alt={showRef ? scene.refTag : scene.rightTag}
              style={{ objectPosition: scene.objectPosition }}
              className="h-full w-full object-cover"
              draggable={false}
            />
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
            >
              <img
                src={scene.leftImg}
                alt={scene.leftTag}
                style={{ objectPosition: scene.objectPosition }}
                className="h-full w-full object-cover"
                draggable={false}
              />
            </div>

            <div
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/95 shadow-[0_0_16px_rgba(0,0,0,0.65)]"
              style={{ left: `${split}%` }}
            >
              <div className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/80 bg-[#0b162a]/85 text-white shadow-lg backdrop-blur">
                <MoveHorizontal className="h-4 w-4" />
              </div>
            </div>

            <span className="pointer-events-none absolute top-3.5 left-3.5 rounded-full bg-black/72 px-3 py-1 font-mono text-[10.5px] font-medium text-amber-200 backdrop-blur">
              {scene.leftTag}
            </span>
            <span className="pointer-events-none absolute top-3.5 right-3.5 rounded-full bg-black/72 px-3 py-1 font-mono text-[10.5px] font-medium text-emerald-300 backdrop-blur">
              {showRef ? scene.refTag : scene.rightTag}
            </span>

            <input
              type="range"
              min={4}
              max={96}
              value={split}
              onChange={(e) => setSplit(Number(e.target.value))}
              aria-label="拖动卷帘对比左右画面"
              className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--sh-line)] bg-[var(--sh-stage-bar)] px-4 py-2.5 text-xs">
            <span className="font-mono text-[11px] text-[var(--sh-sub)]">
              卷帘 <strong className="text-[var(--sh-ink)]">{split}%</strong> · {scene.footNote}
            </span>
            <button
              type="button"
              onClick={() => setShowRef((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                showRef
                  ? 'border-[var(--sh-gold)] bg-[var(--sh-hud-active-bg)] text-[var(--sh-hud-active-ink)]'
                  : 'border-[var(--sh-line-2)] bg-[var(--sh-card)] text-[var(--sh-ink)]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              {showRef ? '已切真值参考（点此恢复对比）' : '叠加 Ground Truth 真值帧'}
            </button>
          </div>
        </div>

        {/* Curatorial Placard */}
        <div className="sh-inspector flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <span className="inline-block rounded-full bg-[var(--sh-gold-soft)] px-3 py-1 font-mono text-[10.5px] font-semibold text-[var(--sh-gold)]">
              {scene.sceneBadge}
            </span>
            <h3 className="at-display text-2xl">{scene.headline}</h3>
            <p className="sh-inspector__desc">{scene.description}</p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 font-mono">
            <div className="rounded-xl border border-[var(--sh-line)] bg-[var(--sh-surface)] p-3">
              <div className="truncate text-[9.5px] uppercase text-[var(--sh-mute)]">
                {scene.leftScoreLabel}
              </div>
              <div className="mt-1 text-sm font-bold text-amber-600 dark:text-amber-300">
                {scene.leftScoreVal}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--sh-line)] bg-[var(--sh-surface)] p-3">
              <div className="truncate text-[9.5px] uppercase text-[var(--sh-mute)]">
                {scene.rightScoreLabel}
              </div>
              <div className="mt-1 text-sm font-bold text-emerald-600 dark:text-emerald-300">
                {scene.rightScoreVal}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--sh-gold)] bg-[var(--sh-gold-soft)] p-3">
              <div className="text-[9.5px] uppercase text-[var(--sh-gold)]">核心增益</div>
              <div className="mt-1 text-xs font-bold leading-snug text-[var(--sh-ink)]">
                {scene.gainHighlight}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
