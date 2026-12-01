import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { R7, r7FrameUrl } from './media'

const START_FRAME = 14
const FRAME_DURATION_MS = 450

function stepFrame(index: number, direction: number) {
  return (index + direction + R7.frameCount) % R7.frameCount
}

export function CaptureSequence() {
  const [index, setIndex] = useState(START_FRAME)
  const [playing, setPlaying] = useState(false)
  const angle = R7.firstAngleDeg + index * R7.angleStepDeg

  useEffect(() => {
    const upcoming = new Image()
    upcoming.src = r7FrameUrl(stepFrame(index, 1))
  }, [index])

  useEffect(() => {
    if (!playing) return
    const id = window.setInterval(() => setIndex((current) => stepFrame(current, 1)), FRAME_DURATION_MS)
    return () => window.clearInterval(id)
  }, [playing])

  function seek(next: number) {
    setPlaying(false)
    setIndex(next)
  }

  return (
    <div className="showcase-capture">
      <div className="showcase-capture__image">
        <img
          key={index}
          src={r7FrameUrl(index)}
          alt={`R7 样件在 ${angle}° 机位的仿真相机图像`}
          width={480}
          height={360}
        />
      </div>
      <div className="showcase-capture__readout" aria-hidden="true">
        <span>当前机位</span>
        <strong>{angle}°</strong>
      </div>
      <div className="showcase-capture__controls">
        <button
          type="button"
          className="showcase-icon-button"
          aria-label={playing ? '暂停环拍' : '播放环拍'}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <button
          type="button"
          className="showcase-icon-button"
          aria-label="上一帧"
          onClick={() => seek(stepFrame(index, -1))}
        >
          <ChevronLeft />
        </button>
        <input
          type="range"
          min={0}
          max={R7.frameCount - 1}
          value={index}
          onChange={(event) => seek(event.currentTarget.valueAsNumber)}
          aria-label="环拍机位"
          aria-valuetext={`第 ${index + 1} 帧，共 ${R7.frameCount} 帧，${angle} 度`}
        />
        <button
          type="button"
          className="showcase-icon-button"
          aria-label="下一帧"
          onClick={() => seek(stepFrame(index, 1))}
        >
          <ChevronRight />
        </button>
        <output aria-live="off">{String(index + 1).padStart(2, '0')} / {R7.frameCount}</output>
      </div>
    </div>
  )
}
