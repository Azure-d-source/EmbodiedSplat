import { useEffect, useRef, useState } from 'react'

interface SuperSplatFrameProps {
  urls: string[]
  posterUrl?: string
  preset?: number
  clean?: boolean
  lightBg?: boolean
}

export default function SuperSplatFrame({
  urls,
  posterUrl,
  preset = 0,
  clean = false,
  lightBg = false,
}: SuperSplatFrameProps) {
  const iframe = useRef<HTMLIFrameElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [ready, setReady] = useState(false)
  const [errorReason, setErrorReason] = useState('')
  const urlKey = urls.join('|')
  const url = urls[Math.floor(attempt / 2)]
  const useWebGpu = attempt % 2 === 1
  const src = url
    ? `/supersplat/index.html?v=20261208-3&content=${encodeURIComponent(url)}&preset=${preset}${clean ? '&clean=1' : ''}${lightBg ? '&bg=mist' : ''}${useWebGpu ? '&webgpu' : '&webgl'}`
    : ''

  useEffect(() => {
    setAttempt(0)
    setReady(false)
    setErrorReason('')
  }, [urlKey])

  useEffect(() => {
    if (!src) return
    const child = iframe.current?.contentWindow
    let cancelled = false
    let didAdvance = false
    function fallback(reason?: string) {
      if (cancelled || didAdvance) return
      didAdvance = true
      if (reason) setErrorReason(reason)
      setReady(false)
      setAttempt((value) => value + 1)
    }
    const timeout = window.setTimeout(
      () => fallback('渲染器初始化超时 (WebGL/WebGPU)'),
      20000,
    )
    function onMessage(event: MessageEvent) {
      const activeChild = iframe.current?.contentWindow
      if (
        event.origin !== location.origin ||
        !activeChild ||
        event.source !== activeChild ||
        event.data?.type !== 'orbitforge:splat'
      ) {
        return
      }
      if (event.data.status === 'ready') {
        window.clearTimeout(timeout)
        setErrorReason('')
        setReady(true)
      } else if (event.data.status === 'error') {
        window.clearTimeout(timeout)
        fallback(typeof event.data.reason === 'string' ? event.data.reason : undefined)
      }
    }
    window.addEventListener('message', onMessage)
    return () => {
      cancelled = true
      window.clearTimeout(timeout)
      window.removeEventListener('message', onMessage)
      queueMicrotask(() => {
        if (iframe.current?.contentWindow !== child) {
          child?.postMessage({ type: 'orbitforge:dispose-splat' }, location.origin)
        }
      })
    }
  }, [src])

  return (
    <div className={`relative h-full min-h-[340px] w-full overflow-hidden ${lightBg ? 'bg-[#dceaf8]' : 'bg-[#0b1017]'}`}>
      {src && (
        <iframe
          key={src}
          ref={iframe}
          title="SuperSplat 3DGS 查看器"
          src={src}
          allowFullScreen
          className="absolute inset-0 h-full w-full border-0"
        />
      )}
      {(!src || !ready) && (
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center text-xs ${
            lightBg
              ? 'bg-[#dceaf8] text-[#173054]'
              : posterUrl
                ? 'bg-[#121a16] text-slate-200'
                : 'viewport-grid-bg text-slate-200'
          }`}
          role={src ? 'status' : 'alert'}
        >
          {posterUrl && <img src={posterUrl} alt="" className="absolute inset-0 h-full w-full object-contain opacity-50" />}
          <span
            className={`relative rounded-md px-3 py-2 ${
              lightBg
                ? 'border border-[#1d56b8]/20 bg-white/85 text-[#0f1f38] shadow-xs backdrop-blur-md'
                : 'bg-slate-950/90'
            }`}
          >
            {src ? '正在加载 3DGS 场景…' : '3DGS 场景加载失败，请重试。'}
          </span>
          {!src && (
            <div className="relative flex flex-col items-center gap-2">
              {errorReason && (
                <span className="max-w-xs font-mono text-[11px] opacity-80">
                  {errorReason}
                </span>
              )}
              <button
                type="button"
                className="relative rounded-md border border-slate-600 bg-slate-900 px-3 py-1.5 text-white hover:bg-slate-800"
                onClick={() => {
                  setErrorReason('')
                  setAttempt(0)
                }}
              >
                重新加载
              </button>
            </div>
          )}
        </div>
      )}
      {ready && src && !posterUrl && (
        <div
          className={`pointer-events-none absolute bottom-3 left-3 rounded-md border px-2.5 py-1 font-mono text-[10px] backdrop-blur-xs ${
            lightBg
              ? 'border-[#1d56b8]/20 bg-white/85 text-[#173054]'
              : 'border-white/15 bg-slate-950/75 text-slate-300'
          }`}
        >
          {url.endsWith('.sog') ? 'SOG 轻量化资产' : 'PLY 高斯资产'} · 同源漫游
        </div>
      )}
    </div>
  )
}
