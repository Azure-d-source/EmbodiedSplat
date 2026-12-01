import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'

const TOTAL_FRAMES = 26

function frameUrl(idx: number) {
  return `/self-capture/view-${String(idx + 1).padStart(2, '0')}.webp`
}

export function SelfCaptureReel() {
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    const next = new Image()
    next.src = frameUrl((index + 1) % TOTAL_FRAMES)
  }, [index])

  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => {
      setIndex((i) => (i + 1) % TOTAL_FRAMES)
    }, 480)
    return () => window.clearInterval(timer)
  }, [playing])

  const step = (delta: number) => {
    setPlaying(false)
    setIndex((i) => (i + delta + TOTAL_FRAMES) % TOTAL_FRAMES)
  }

  return (
    <div className="sh-reel">
      <div className="sh-reel__stage">
        <img
          key={index}
          src={frameUrl(index)}
          alt={`团队自建实拍原始图像 第 ${index + 1} 帧`}
        />
        <div className="sh-reel__badge at-mono">
          <span>SELF-CAPTURE RAW RGB</span>
          <strong>VIEW {String(index + 1).padStart(2, '0')} / {TOTAL_FRAMES}</strong>
        </div>
      </div>

      <div className="sh-reel__bar">
        <button
          type="button"
          className="sh-hud-btn"
          aria-label={playing ? '暂停轮播' : '播放实拍序列'}
          onClick={() => setPlaying((p) => !p)}
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button type="button" className="sh-hud-btn" aria-label="上一帧" onClick={() => step(-1)}>
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        <input
          type="range"
          min={0}
          max={TOTAL_FRAMES - 1}
          value={index}
          onChange={(e) => {
            setPlaying(false)
            setIndex(e.currentTarget.valueAsNumber)
          }}
          aria-label="切换自建实拍帧"
        />
        <button type="button" className="sh-hud-btn" aria-label="下一帧" onClick={() => step(1)}>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <output className="at-mono">
          {String(index + 1).padStart(2, '0')} / {TOTAL_FRAMES}
        </output>
      </div>
    </div>
  )
}
