import { lazy, Suspense, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Film, Orbit, Pause, Play, Sparkles } from 'lucide-react'

const SuperSplatFrame = lazy(() => import('../../engine3d/SuperSplatFrame'))

interface SplatPreset {
  id: 'self' | 'r7' | 'coffee-room'
  label: string
  origin: string
  sogUrl: string
  sogSize: string
  poster: string
  note: string
  exhibitLink: string
}

const SPLAT_PRESETS: SplatPreset[] = [
  {
    id: 'self',
    label: '团队手持实拍 · 26 帧',
    origin: '真实采集 · DA3 保边注入 + Brush/SOG',
    sogUrl: '/self-capture/scene.sog',
    sogSize: '440.7 KB SOG',
    poster: '/self-capture/view-01.webp',
    note: '与左侧 capture.mp4 源自同一套实拍原片，可直接拖拽旋转验证重建保真度。',
    exhibitLink: '/showcase?exhibit=self',
  },
  {
    id: 'r7',
    label: 'R7 样件 · 24 视点环拍',
    origin: '仿真 NBV 主动补盲 · 17,534 GS',
    sogUrl: '/showcase-media/r7/scene.sog',
    sogSize: '256.2 KB SOG',
    poster: '/showcase-media/r7/poster.webp',
    note: '展示前视缺口补拍后背面 R7 徽章与斜面几何完整复原效果。',
    exhibitLink: '/showcase?exhibit=r7',
  },
  {
    id: 'coffee-room',
    label: 'Coffee Room · 真实室内',
    origin: 'MuSHRoom 数据集 · NVIDIA H200 DN-Splatter',
    sogUrl: '/showcase-media/coffee-room-dn/scene.sog',
    sogSize: '2.65 MB SOG (83.7×)',
    poster: '/lab-data/comparison-coffee_room-full-cross.webp',
    note: '真实室内大空间跨高度重构，实测深度 Z-MAE 4.57 cm。',
    exhibitLink: '/showcase?exhibit=coffee-room',
  },
]

const SAMPLE_FRAMES = [1, 4, 8, 12, 16, 20, 24, 26].map((n) => ({
  idx: n,
  src: `/self-capture/view-${String(n).padStart(2, '0')}.webp`,
}))

export function HomeLiveTheater() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [videoPlaying, setVideoPlaying] = useState(true)
  const [activePresetId, setActivePresetId] = useState<SplatPreset['id']>('self')
  const [splatActive, setSplatActive] = useState(false)
  const [selectedFrame, setSelectedFrame] = useState<number | null>(null)

  const preset = SPLAT_PRESETS.find((p) => p.id === activePresetId) ?? SPLAT_PRESETS[0]

  const toggleVideo = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) {
      void v.play()
      setVideoPlaying(true)
    } else {
      v.pause()
      setVideoPlaying(false)
    }
  }

  return (
    <div className="rounded-3xl border border-slate-200/80 bg-white/85 p-5 shadow-[0_24px_60px_-34px_rgba(15,40,80,0.28)] backdrop-blur-md md:p-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Real Capture Video + Filmstrip */}
        <div className="flex flex-col justify-between gap-3 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#1d56b8]/10 text-[#1d56b8]">
                <Film className="h-3.5 w-3.5" />
              </span>
              <div>
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#1d56b8]">
                  REAL INPUT · 真实环拍视频原片
                </div>
                <div className="text-xs font-medium text-slate-800">
                  团队手持采集 · capture.mp4 (1.52 MB · 抽帧 26 张)
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleVideo}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 font-mono text-[10.5px] text-slate-700 transition hover:border-[#1d56b8] hover:text-[#1d56b8] cursor-pointer"
            >
              {videoPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {videoPlaying ? '暂停' : '播放'}
            </button>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 aspect-[16/10]">
            {selectedFrame !== null ? (
              <img
                src={`/self-capture/view-${String(selectedFrame).padStart(2, '0')}.webp`}
                alt={`自采第 ${selectedFrame} 帧原图`}
                className="h-full w-full object-cover"
              />
            ) : (
              <video
                ref={videoRef}
                src="/self-capture/capture.mp4"
                autoPlay
                loop
                muted
                playsInline
                className="h-full w-full object-cover"
              />
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent px-3.5 py-2.5 font-mono text-[10.5px] text-white">
              <span>
                {selectedFrame !== null
                  ? `检视单帧 · view-${String(selectedFrame).padStart(2, '0')}.webp`
                  : 'LIVE LOOP · 原始手持环拍输入'}
              </span>
              <span className="rounded bg-white/15 px-2 py-0.5 text-[10px]">
                非仿真 · 真实 MP4
              </span>
            </div>
            {selectedFrame !== null && (
              <button
                type="button"
                onClick={() => setSelectedFrame(null)}
                className="absolute right-2.5 top-2.5 rounded-full bg-slate-900/80 px-2.5 py-1 font-mono text-[10px] text-white hover:bg-[#1d56b8] cursor-pointer"
              >
                返回视频循环
              </button>
            )}
          </div>

          {/* Real extracted frames filmstrip */}
          <div>
            <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] text-slate-500">
              <span>已抽帧原片序列（点击可逐帧检视）</span>
              <span>8 / 26 代表视角</span>
            </div>
            <div className="grid grid-cols-8 gap-1.5">
              {SAMPLE_FRAMES.map((frame) => (
                <button
                  key={frame.idx}
                  type="button"
                  onClick={() => setSelectedFrame((cur) => (cur === frame.idx ? null : frame.idx))}
                  className={`group relative overflow-hidden rounded-lg border transition cursor-pointer ${
                    selectedFrame === frame.idx
                      ? 'border-[#1d56b8] ring-2 ring-[#1d56b8]/30'
                      : 'border-slate-200 hover:border-[#1d56b8]/60'
                  }`}
                  title={`查看第 ${frame.idx} 帧原图`}
                >
                  <img
                    src={frame.src}
                    alt={`第 ${frame.idx} 帧`}
                    loading="lazy"
                    className="aspect-[4/3] w-full object-cover"
                  />
                  <span className="absolute bottom-0 right-0 bg-slate-950/70 px-1 font-mono text-[8.5px] text-white">
                    {String(frame.idx).padStart(2, '0')}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: On-demand Live 3DGS SuperSplat Viewer */}
        <div className="flex flex-col justify-between gap-3 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700">
                <Orbit className="h-3.5 w-3.5" />
              </span>
              <div>
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-700">
                  REAL 3DGS OUTPUT · 浏览器零插件 SOG 实时漫游
                </div>
                <div className="text-xs font-medium text-slate-800">
                  {preset.origin} · <span className="font-mono text-[#1d56b8]">{preset.sogSize}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="切换首页三维成果">
              {SPLAT_PRESETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={item.id === preset.id}
                  onClick={() => setActivePresetId(item.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                    item.id === preset.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 aspect-[16/10]">
            {splatActive ? (
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center font-mono text-xs text-slate-300">
                    正在装载 PlayCanvas SuperSplat 实时引擎…
                  </div>
                }
              >
                <SuperSplatFrame
                  key={preset.sogUrl}
                  urls={[preset.sogUrl]}
                  posterUrl={preset.poster}
                />
              </Suspense>
            ) : (
              <div className="relative h-full w-full">
                <img
                  src={preset.poster}
                  alt={preset.label}
                  className="h-full w-full object-cover opacity-80"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-slate-950/20" />
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                  <button
                    type="button"
                    onClick={() => setSplatActive(true)}
                    className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-xl transition hover:scale-[1.03] hover:bg-sky-50 cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4 text-[#1d56b8]" />
                    原地激活 3DGS 实时旋转漫游
                  </button>
                  <p className="max-w-md text-xs text-slate-200/90">
                    按需加载本机同源 {preset.sogSize}，支持鼠标左键拖拽旋转、滚轮缩放与右键平移
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>{preset.note}</span>
            <div className="flex items-center gap-3 font-medium">
              <Link
                to={preset.exhibitLink}
                className="inline-flex items-center gap-1 text-[#1d56b8] hover:underline"
              >
                展厅全屏查看 <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/studio"
                className="inline-flex items-center gap-1 text-slate-900 hover:underline"
              >
                去工作台跑新批次 <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
