import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import type { LightboxPayload } from './types'

interface LoupeLightboxProps {
  item: LightboxPayload | null
  list: LightboxPayload[]
  onSelect: (next: LightboxPayload | null) => void
}

export function LoupeLightbox({ item, list, onSelect }: LoupeLightboxProps) {
  const [loupeOn, setLoupeOn] = useState(true)
  const [cursor, setCursor] = useState<{ x: number; y: number; px: number; py: number; w: number; h: number } | null>(
    null,
  )
  const imgRef = useRef<HTMLImageElement>(null)

  const currentIdx = item ? list.findIndex((x) => x.src === item.src) : -1
  const canNav = list.length > 1 && currentIdx >= 0

  useEffect(() => {
    if (!item) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSelect(null)
      else if (e.key === 'ArrowRight' && canNav) {
        onSelect(list[(currentIdx + 1) % list.length])
      } else if (e.key === 'ArrowLeft' && canNav) {
        onSelect(list[(currentIdx - 1 + list.length) % list.length])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [item, list, currentIdx, canNav, onSelect])

  if (!item) return null

  const zoom = 2.5

  return (
    <div
      className="lb-lightbox"
      onClick={() => onSelect(null)}
      role="dialog"
      aria-modal="true"
      aria-label={item.caption}
    >
      {/* Top Toolbar */}
      <div
        className="mb-3 flex w-full max-w-[1240px] items-center justify-between gap-3 text-xs text-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <div className="font-semibold text-sm text-white truncate">{item.caption}</div>
          {item.subtitle && <div className="at-mono text-[10.5px] text-sky-300/80 truncate">{item.subtitle}</div>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setLoupeOn((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 at-mono text-[11px] transition cursor-pointer ${
              loupeOn
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'border border-white/20 text-slate-300 hover:border-white/50'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            2.5× 放大镜 {loupeOn ? '开' : '关'}
          </button>
          {canNav && (
            <div className="inline-flex items-center gap-1 rounded-full border border-white/20 px-2 py-1 at-mono text-[11px]">
              <button
                type="button"
                onClick={() => onSelect(list[(currentIdx - 1 + list.length) % list.length])}
                className="p-0.5 hover:text-sky-300 cursor-pointer"
                aria-label="上一张"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-1.5">
                {currentIdx + 1} / {list.length}
              </span>
              <button
                type="button"
                onClick={() => onSelect(list[(currentIdx + 1) % list.length])}
                className="p-0.5 hover:text-sky-300 cursor-pointer"
                aria-label="下一张"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="inline-flex items-center gap-1 rounded-full border border-white/20 px-3 py-1.5 at-mono text-[11px] text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> 关闭
          </button>
        </div>
      </div>

      {/* Stage with Optical Loupe */}
      <div
        className="lb-loupe-stage"
        onClick={(e) => e.stopPropagation()}
        onMouseMove={(e) => {
          if (!loupeOn || !imgRef.current) return
          const rect = imgRef.current.getBoundingClientRect()
          const x = e.clientX - rect.left
          const y = e.clientY - rect.top
          if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
            setCursor(null)
            return
          }
          setCursor({ x, y, px: x / rect.width, py: y / rect.height, w: rect.width, h: rect.height })
        }}
        onMouseLeave={() => setCursor(null)}
      >
        <img
          ref={imgRef}
          src={item.src}
          alt={item.caption}
          className={`block max-h-[75vh] max-w-[90vw] object-contain ${loupeOn ? 'cursor-crosshair' : ''}`}
        />
        {loupeOn && cursor && (
          <div
            className="lb-loupe-lens"
            style={{
              left: cursor.x - 105,
              top: cursor.y - 105,
              backgroundImage: `url(${item.src})`,
              backgroundSize: `${cursor.w * zoom}px ${cursor.h * zoom}px`,
              backgroundPosition: `${-(cursor.x * zoom - 105)}px ${-(cursor.y * zoom - 105)}px`,
            }}
          />
        )}
      </div>

      {/* Bottom Metric Strip */}
      {item.metrics && item.metrics.length > 0 && (
        <div
          className="mt-3 flex flex-wrap items-center justify-center gap-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          {item.metrics.map((m) => (
            <span
              key={m.label}
              className={`rounded-full px-3 py-1 at-mono text-[11px] border ${
                m.tone === 'good'
                  ? 'border-teal-400/40 bg-teal-950/70 text-teal-200'
                  : m.tone === 'warn'
                    ? 'border-orange-400/40 bg-orange-950/70 text-orange-200'
                    : 'border-sky-400/40 bg-sky-950/70 text-sky-200'
              }`}
            >
              {m.label}: <b>{m.value}</b>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
