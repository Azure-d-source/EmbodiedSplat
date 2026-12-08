import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Check, Clapperboard, Layers3, Maximize, Play, RotateCcw, ScanLine, Upload } from 'lucide-react'
import { ReplayGpuPanel } from '../features/replay/ReplayGpuPanel'
import { ReplayPipelineGraphic } from '../features/replay/ReplayPipelineGraphic'
import { sampleVideo, type VideoSample } from '../features/replay/sampleVideo'
import '../styles/replay.css'

const STAGES = [
  { title: '读取视频', detail: '解码输入影像', icon: Clapperboard, endsAt: 1_500 },
  { title: '抽取关键帧', detail: '选取用于重建的视角', icon: ScanLine, endsAt: 4_000 },
  { title: 'SE-DGS 渲染训练', detail: '位姿估计、SE-Gate 多视证据与高斯优化', icon: Layers3, endsAt: 10_000 },
  { title: '输出结果', detail: '载入三维高斯场景', icon: ArrowUpRight, endsAt: 12_000 },
] as const

const TOTAL_MS = STAGES[STAGES.length - 1].endsAt
const SCENE_TIMEOUT_MS = 15_000
const REPLAY_SRC = '/replay/scene_preview.html'
const TRAINING_START = STAGES[1].endsAt
const TRAINING_DURATION = STAGES[2].endsAt - TRAINING_START

type ViewerState = 'loading' | 'ready' | 'error' | 'slow'

const SCENE_MESSAGES: Record<ViewerState, string> = {
  loading: '正在加载三维场景',
  ready: '演示完成',
  error: '场景加载失败',
  slow: '场景加载超过 15 秒',
}

export function ReplayPage() {
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [viewerState, setViewerState] = useState<ViewerState>('loading')
  const [media, setMedia] = useState<{ name: string; url: string } | null>(null)
  const [sample, setSample] = useState<VideoSample | null>(null)
  const [sampling, setSampling] = useState(false)
  const [videoError, setVideoError] = useState(false)
  const viewport = useRef<HTMLElement>(null)
  const viewer = useRef<HTMLIFrameElement>(null)
  const mediaUrl = useRef<string | null>(null)
  const videoInput = useRef<HTMLInputElement>(null)
  const videoPreview = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const receiveViewerStatus = (event: MessageEvent) => {
      // The exported viewer runs in a sandbox with an opaque origin.
      if (event.source !== viewer.current?.contentWindow || event.origin !== 'null') return
      if (event.data?.type !== 'replay:scene-status') return
      if (event.data.status === 'ready' || event.data.status === 'error') {
        setViewerState(event.data.status)
      }
    }
    window.addEventListener('message', receiveViewerStatus)
    return () => window.removeEventListener('message', receiveViewerStatus)
  }, [])

  useEffect(() => {
    if (startedAt === null) return
    let frameId: number
    const advance = (now: number) => {
      const time = Math.max(0, Math.min(now - startedAt, TOTAL_MS))
      setElapsed(time)
      if (time < TOTAL_MS) frameId = requestAnimationFrame(advance)
    }
    frameId = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(frameId)
  }, [startedAt])

  useEffect(() => {
    if (startedAt === null || viewerState !== 'loading') return
    const remaining = SCENE_TIMEOUT_MS - (performance.now() - startedAt)
    const timeout = window.setTimeout(() => {
      setViewerState((state) => state === 'loading' ? 'slow' : state)
    }, remaining)
    return () => window.clearTimeout(timeout)
  }, [startedAt, viewerState])

  useEffect(() => () => {
    if (mediaUrl.current) URL.revokeObjectURL(mediaUrl.current)
  }, [])

  useEffect(() => {
    if (!media || !videoPreview.current) return
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      controller.abort()
      setSampling(false)
    }, 3000)
    void sampleVideo(videoPreview.current, controller.signal, setSample)
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(timeout)
        if (!controller.signal.aborted) setSampling(false)
      })
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [media])

  const idle = startedAt === null
  const running = !idle && elapsed < TOTAL_MS
  const showViewer = !idle && !running && viewerState === 'ready'
  const stageIndex = STAGES.findIndex(({ endsAt }) => elapsed < endsAt)
  const activeStage = STAGES[stageIndex]
  const StageIcon = activeStage?.icon
  const training = running && stageIndex === 2
  const pct = showViewer ? 100 : Math.min(99, Math.floor((elapsed / TOTAL_MS) * 100))
  const progressLabel = idle ? '待开始' : running ? activeStage.title : SCENE_MESSAGES[viewerState]
  const showVideo = media && !videoError && (idle || (running && stageIndex === 0))
  const showFrames = running && stageIndex === 1 && sample && sample.frames.length > 0

  function frameScene() {
    viewer.current?.contentWindow?.postMessage({ type: 'replay:frame-scene' }, '*')
  }

  function start() {
    const video = videoPreview.current
    if (video) {
      video.currentTime = 0
      void video.play().catch(() => undefined)
    }
    setElapsed(0)
    setStartedAt(performance.now())
  }

  function selectVideo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (mediaUrl.current) URL.revokeObjectURL(mediaUrl.current)
    const url = URL.createObjectURL(file)
    mediaUrl.current = url
    setVideoError(false)
    setSample(null)
    setSampling(true)
    setMedia({ name: file.name, url })
  }

  return (
    <div className="replay-shell">
      <main className="mx-auto max-w-[1360px] px-4 pb-16 pt-24 text-[#0f1f38] sm:px-6">
        <header className="replay-page-head">
          <div>
            <h1>车载三维重建</h1>
            <p>从实拍影像到三维高斯场景</p>
          </div>
          <div className="replay-page-actions">
            <button
              type="button"
              onClick={start}
              disabled={running || sampling}
              className="replay-action-primary"
            >
              {idle ? <Play className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
              {sampling ? '读取影像…' : idle ? '开始演示' : running ? '演示中…' : '重新演示'}
            </button>
            <Link
              to="/studio"
              className="replay-action-secondary"
            >
              前往空间工作台 <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </header>

        <div className="replay-console">
        <section ref={viewport} aria-label="车载影像与三维场景" className="replay-stage">
          <iframe
            ref={viewer}
            title="预生成的三维场景"
            src={`${REPLAY_SRC}?embed&noanim&noui`}
            sandbox="allow-scripts"
            allowFullScreen
            aria-hidden={!showViewer}
            inert={!showViewer}
            tabIndex={showViewer ? undefined : -1}
            className={`replay-viewer${showViewer ? ' is-interactive' : ''}`}
          />
          <input
            ref={videoInput}
            type="file"
            accept="video/*,.mp4,.mov,.webm"
            aria-label="导入车载视频"
            hidden
            onChange={selectVideo}
          />
          {!showViewer && !showVideo && !showFrames && (
            <ReplayPipelineGraphic stage={stageIndex} trainingProgress={training ? (elapsed - TRAINING_START) / TRAINING_DURATION : 0} />
          )}
          {showVideo && (
            <video
              key={media.url}
              ref={videoPreview}
              src={media.url}
              controls={idle && !sampling}
              autoPlay={!idle}
              muted
              playsInline
              className="replay-video"
              aria-label={`导入影像 ${media.name}`}
              onError={() => setVideoError(true)}
            />
          )}
          <div className="replay-stage-top">
            <span>{showViewer ? '团队重建成果 · 预载场景' : showVideo ? '本地导入影像' : 'SE-DGS 流程演示'}</span>
            <span className="replay-stage-state">{showViewer ? '可交互查看' : running ? '流程进行中' : idle ? '待开始' : progressLabel}</span>
          </div>

          {idle && (
            <div className={`replay-stage-idle${showVideo ? ' has-video' : ''}`}>
              {!showVideo && <h2>准备车载影像</h2>}
              {!showVideo && <p>选择本地视频作为输入预览，或直接开始演示。</p>}
              <button
                type="button"
                onClick={() => videoInput.current?.click()}
                className="replay-stage-button"
              >
                <Upload className="h-4 w-4" />
                {media ? '更换车载视频' : '选择车载视频'}
              </button>
              {videoError && <p role="alert" className="text-sm text-red-200">浏览器无法读取此视频，请选择其他文件。</p>}
              {showVideo && <p className="replay-clip-name" title={media.name}>{media.name}{sample && ` · ${sample.width} × ${sample.height} · ${sample.duration.toFixed(1)} 秒`}{sampling && ' · 读取中'}</p>}
            </div>
          )}
          {running && StageIcon && (
            <div className="replay-stage-running">
              <div className="replay-stage-caption">
                <StageIcon size={22} aria-hidden="true" />
                <div><h2>{activeStage.title}</h2><p>{activeStage.detail}</p></div>
              </div>
              {showFrames && (
                <>
                <div className="replay-frame-strip" aria-label="导入视频的等间隔采样帧">
                  {sample.frames.map((frame, index) => (
                    <figure key={frame.time}>
                      <img src={frame.url} alt={`采样帧 ${index + 1}`} />
                      <figcaption>{frame.time.toFixed(2)} s</figcaption>
                    </figure>
                  ))}
                </div>
                <p className="replay-frame-note">本地视频采样 · {sample.frames.length} 帧</p>
                </>
              )}
            </div>
          )}
          {showViewer && (
            <div className="replay-result-toolbar">
              <span>拖动旋转 · 滚轮缩放</span>
              <button type="button" onClick={frameScene} className="replay-stage-button">
                <ScanLine size={15} aria-hidden="true" /> 适配视角
              </button>
              {document.fullscreenEnabled && (
                <button type="button" onClick={() => {
                  const request = document.fullscreenElement ? document.exitFullscreen() : viewport.current?.requestFullscreen()
                  void request?.catch(() => undefined)
                }} className="replay-stage-button">
                  <Maximize size={15} aria-hidden="true" /> 切换全屏
                </button>
              )}
            </div>
          )}
          {!idle && !running && !showViewer && (
            <div className="replay-stage-idle">
              <h2 className="text-xl font-semibold">{progressLabel}</h2>
              <a href={REPLAY_SRC} target="_blank" rel="noreferrer" className="replay-stage-button">
                在新窗口打开三维场景
              </a>
            </div>
          )}
        </section>
        <ReplayGpuPanel training={training} />
        </div>

        <section aria-label="演示进度" className="replay-progress">
          <div className="replay-progress-head">
            <span role="status">{progressLabel}</span>
            <span className="font-mono text-xs tabular-nums">{(elapsed / 1000).toFixed(1)} / 12.0 s <span className="ml-2 font-semibold">{pct}%</span></span>
          </div>
          <progress value={pct} max={100} aria-label="演示进度百分比" />
          <ol>
            {STAGES.map((stage, index) => {
              const done = elapsed >= stage.endsAt && (index < STAGES.length - 1 || showViewer)
              const active = !idle && !done && (running ? index === stageIndex : index === STAGES.length - 1)
              return (
                <li
                  key={stage.title}
                  aria-current={active ? 'step' : undefined}
                  data-complete={done}
                >
                  {done ? <Check size={15} aria-label="已完成" /> : <stage.icon size={15} aria-hidden="true" />}
                  {stage.title}
                </li>
              )
            })}
          </ol>
        </section>
      </main>
    </div>
  )
}
