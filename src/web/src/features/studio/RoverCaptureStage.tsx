import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Bluetooth,
  Cable,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  Play,
  RefreshCw,
  Square,
  Wifi,
} from 'lucide-react'

type Status = {
  camera_connected: boolean
  camera_error: string | null
  ports: { port: string; description: string }[]
  serial_error: string | null
  note: string
}

type Capture = {
  phase: string
  message: string
  run_id: string | null
  error: string | null
  frames: number
}

const ACTIVE_PHASES = ['checking', 'recording', 'returning', 'extracting']
const BASE_API = '/api/v1/rover-capture'

export function RoverCaptureStage() {
  const [status, setStatus] = useState<Status | null>(null)
  const [capture, setCapture] = useState<Capture | null>(null)
  const [checking, setChecking] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [port, setPort] = useState('COM8')
  const [preview, setPreview] = useState(false)
  const [showModel, setShowModel] = useState(false)
  const previousPhase = useRef('idle')

  const phase = capture?.phase || 'idle'
  const running = ACTIVE_PHASES.includes(phase)
  const busy = checking || starting

  const runCheck = useCallback(async () => {
    setChecking(true)
    setError('')
    try {
      const response = await fetch(`${BASE_API}/check`, {
        credentials: 'same-origin',
        cache: 'no-store',
      })
      if (!response.ok) {
        let msg = response.status === 404 ? '实拍接口未加载，请重启本地服务' : `检查失败 (${response.status})，请确认已登录工作台`
        try {
          const body = (await response.json()) as { detail?: string; message?: string }
          msg = body.detail || body.message || msg
        } catch {
          // keep fallback msg
        }
        throw new Error(msg)
      }
      const next = (await response.json()) as Status
      setStatus(next)
      if (next.ports.length > 0 && !next.ports.some((p) => p.port === port)) {
        setPort(next.ports[0].port)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '设备连接检查失败')
    } finally {
      setChecking(false)
    }
  }, [port])

  useEffect(() => {
    let alive = true
    async function pollStatus() {
      try {
        const response = await fetch(`${BASE_API}/status`, {
          credentials: 'same-origin',
          cache: 'no-store',
        })
        if (response.ok && alive) {
          const data = (await response.json()) as Capture
          setCapture(data)
          if (data.phase === 'complete' && previousPhase.current !== 'complete') {
            setShowModel(true)
          }
          previousPhase.current = data.phase
          if (['returning', 'extracting', 'complete', 'error'].includes(data.phase)) {
            setPreview(false)
          }
        }
      } catch {
        if (alive) setError('无法连接本地服务，请检查 127.0.0.1:8000 是否启动')
      }
    }
    void pollStatus()
    const timer = window.setInterval(pollStatus, 1000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [])

  async function handleStart() {
    setStarting(true)
    setError('')
    setShowModel(false)
    try {
      const response = await fetch(`${BASE_API}/start`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ port }),
      })
      if (!response.ok) {
        let msg = `启动失败 (${response.status})`
        try {
          const body = (await response.json()) as { detail?: string; message?: string }
          msg = body.detail || body.message || msg
        } catch {
          // keep fallback
        }
        throw new Error(msg)
      }
      setCapture((await response.json()) as Capture)
      setPreview(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : '启动采集失败')
    } finally {
      setStarting(false)
    }
  }

  async function handleStop() {
    try {
      const response = await fetch(`${BASE_API}/stop`, {
        method: 'POST',
        credentials: 'same-origin',
      })
      if (!response.ok) {
        throw new Error(`停止请求返回 ${response.status}`)
      }
    } catch {
      setError('停止指令发送失败，请立即手动关闭小车电源！')
    }
  }

  const portOptions = Array.from(new Set([...(status?.ports.map((p) => p.port) || []), 'COM8']))

  if (showModel) {
    return (
      <div className="relative h-full w-full bg-[#090e18]">
        <iframe
          src="/rover-preview/scene_preview.html"
          title="77 帧预制实拍场景预览"
          allowFullScreen
          className="h-full w-full border-0"
        />
        <div className="st-glass absolute left-5 top-28 z-20 flex flex-wrap items-center gap-3 rounded-full px-4 py-2 font-mono text-xs text-[var(--st-ink)] shadow-lg">
          <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
          <span>77 帧预制实拍场景 · 离线回放预览（非本次现算）</span>
          <button
            type="button"
            onClick={() => setShowModel(false)}
            className="whitespace-nowrap rounded-full border border-[var(--st-accent)]/40 bg-[var(--st-accent-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--st-accent-ink)] transition hover:brightness-110"
          >
            返回小车实拍台
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-w-0 w-full items-start justify-center overflow-y-auto px-3 pb-12 pt-32 sm:px-6">
      <div className="st-glass at-frame relative min-w-0 w-full max-w-4xl rounded-2xl p-4 sm:p-8 shadow-2xl [overflow-wrap:anywhere]">
        <span className="at-corner" aria-hidden="true" />

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--st-line)] pb-5">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-[var(--st-accent-ink)]">
              04 / PHYSICAL ROVER CAPTURE · 实车联动控制台
            </div>
            <h2 className="mt-1.5 text-2xl font-semibold tracking-tight text-[var(--st-ink)]">
              实体平衡小车与 C100+ 联机采集
            </h2>
            <p className="mt-1 text-xs text-[var(--st-sub)]">
              通过蓝牙虚拟串口 / USB-TTL 控制 STM32 底盘定步距环拍，同时通过 SJCAM C100+ Wi-Fi 拉取录像并抽帧。
            </p>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={() => setShowModel(true)}
            className="st-btn-ghost whitespace-nowrap shrink-0 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium disabled:opacity-40"
          >
            <Eye className="h-3.5 w-3.5 text-[var(--st-ice)]" />
            {phase === 'complete' ? '查看预制 77 帧场景' : '打开预制实拍场景'}
          </button>
        </div>

        {/* Main 2-column grid: Connection + Live Camera */}
        <div className="mt-5 grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Device Check & Serial Control (7 cols) */}
          <div className="st-card min-w-0 lg:col-span-7 flex flex-col justify-between space-y-4 p-4 sm:p-5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--st-ink)]">1. 设备连接检查与串口选择</span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] ${
                    status?.camera_connected
                      ? 'border border-emerald-500/45 bg-emerald-500/15 text-[var(--st-ink)]'
                      : 'border border-[var(--st-line)] bg-[var(--st-input)] text-[var(--st-sub)]'
                  }`}
                >
                  {status?.camera_connected ? <CheckCircle2 className="h-3 w-3 text-emerald-500" /> : <Wifi className="h-3 w-3" />}
                  {status ? (status.camera_connected ? '相机已就绪' : '相机未连接') : '未检测'}
                </span>
              </div>

              <div className="grid min-w-0 grid-cols-1 gap-2.5 rounded-xl border border-[var(--st-line)] bg-[var(--st-input)] p-3 text-xs">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="shrink-0 text-[var(--st-sub)]">C100+ 相机 (Wi-Fi):</span>
                  <span className="min-w-0 whitespace-normal font-mono text-[var(--st-ink)]">
                    {status ? (status.camera_connected ? '192.168.1.254 在线' : status.camera_error) : '请连接相机热点后点击检查'}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-[var(--st-sub)]">后端电脑可用串口 (COM):</span>
                  <div className="min-w-0 space-y-1 whitespace-normal font-mono text-[var(--st-ink)]">
                    {status
                      ? status.ports.length > 0
                        ? status.ports.map((p) => <div key={p.port}><strong>{p.port}</strong> · {p.description}</div>)
                        : status.serial_error || '未检测到任何串口'
                      : '尚未扫描'}
                  </div>
                </div>
                <p className="text-[var(--st-sub)]">检查的是运行后端服务的电脑。该电脑需配对小车蓝牙并连接相机 Wi-Fi；串口列出不代表已连通小车。</p>
              </div>

              {/* Hardware connection tip: answers Bluetooth vs Wired directly */}
              <div className="flex items-start gap-2 rounded-xl border border-[var(--st-ice)]/25 bg-[var(--st-ice-soft)] p-3 text-[11px] leading-relaxed text-[var(--st-sub)]">
                <Bluetooth className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--st-ice)]" />
                <div>
                  <strong className="text-[var(--st-ink)]">识别小车说明：无需插长线拖着小车跑。</strong>
                  小车板载 <code className="font-mono text-[var(--st-ice)]">JDY-31</code> 蓝牙模块：在 Windows 蓝牙设置配对{' '}
                  <code className="font-mono">JDY-31</code> 后会自动生成虚拟 <code className="font-mono">COM</code> 口；若主机无蓝牙，可插 USB 蓝牙适配器，或用{' '}
                  <span className="inline-flex items-center gap-0.5"><Cable className="inline h-3 w-3" /> USB-TTL</span> 线直连串口调试。
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={busy || running}
                onClick={() => void runCheck()}
                className="st-btn-primary whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                {checking ? '正在探测 (约 2.5s)…' : '检查连接与串口'}
              </button>

              <label className="inline-flex items-center gap-2 text-xs text-[var(--st-sub)]">
                <span className="whitespace-nowrap">小车串口</span>
                <select
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  disabled={running}
                  className="min-w-[96px] rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] px-2.5 py-1.5 font-mono text-xs text-[var(--st-ink)] outline-none focus:border-[var(--st-accent)]"
                >
                  {portOptions.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Live Camera RTSP Preview (5 cols) */}
          <div className="st-card min-w-0 lg:col-span-5 flex flex-col justify-between p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--st-ink)]">
                <Camera className="h-4 w-4 text-[var(--st-accent)]" />
                <span>2. 相机实时画面 (RTSP)</span>
              </div>
              <button
                type="button"
                disabled={['returning', 'extracting'].includes(phase)}
                onClick={() => setPreview((v) => !v)}
                className="whitespace-nowrap shrink-0 rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] px-3 py-1 font-mono text-[11px] text-[var(--st-accent-ink)] transition hover:border-[var(--st-accent)] disabled:opacity-40"
              >
                {preview ? '关闭画面' : '打开实时流'}
              </button>
            </div>

            <div className="relative flex h-44 w-full items-center justify-center overflow-hidden rounded-xl border border-[var(--st-line)] bg-black/60">
              {preview ? (
                <img
                  src={`${BASE_API}/live`}
                  alt="C100+ 实时画面"
                  className="h-full w-full object-contain"
                  onError={() => {
                    setPreview(false)
                    setError('实时画面连接失败：请确认电脑已连接 SJCAM C100+ Wi-Fi 且未有其他设备占用 RTSP 流')
                  }}
                />
              ) : (
                <div className="px-4 text-center text-xs text-slate-400">
                  {['returning', 'extracting'].includes(phase)
                    ? '已暂停实时预览，正在传回录像并抽帧…'
                    : '连接 C100+ Wi-Fi 后，点击右上角「打开实时流」可预览机载视野'}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Capture Execution Bar */}
        <div className="st-card mt-5 space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-[var(--st-ink)]">
                3. 自动定步距采图任务 · <span className="font-mono text-[var(--st-accent-ink)]">{capture?.message || '等待开始采集'}</span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--st-sub)]">
                采集动作：右转 0.7 秒、驻停 1 秒，循环 5 站并停止录像、回传 MP4、抽取候选帧。请扶稳小车并在旁监督，失联时请立即手动断电。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busy || running || !status?.camera_connected}
                onClick={() => void handleStart()}
                className="st-btn-primary whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold disabled:opacity-40"
                title={!status?.camera_connected ? '请先完成设备检查并确认相机 Wi-Fi 在线' : '启动实车环拍采集'}
              >
                <Play className="h-3.5 w-3.5" />
                开始实车采集
              </button>
              <button
                type="button"
                disabled={!running}
                onClick={() => void handleStop()}
                className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-40"
              >
                <Square className="h-3.5 w-3.5" />
                急停 / 中止
              </button>
              {capture?.run_id && capture.frames > 0 && (
                <a
                  href={`${BASE_API}/video/${capture.run_id}`}
                  className="st-btn-ghost whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  下载采集视频 ({capture.frames} 帧)
                </a>
              )}
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/45 bg-rose-500/12 px-3.5 py-2.5 text-xs text-[var(--st-ink)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
              <span>{error}</span>
            </div>
          )}

          {phase === 'complete' && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-3.5 py-2 text-xs text-[var(--st-ink)]">
              已完成本次实车视频保存并抽取 {capture?.frames} 张候选帧；当前「打开预制实拍场景」仅作离线预览展示，如需真机算力重建请切换至「01 双载体仿真 / 右侧引导工作流」导入视频或照片运行 SE-DGS。
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
