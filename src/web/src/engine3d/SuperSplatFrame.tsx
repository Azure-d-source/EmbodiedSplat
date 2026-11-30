import { useEffect, useRef, useState } from 'react'

export default function SuperSplatFrame({ urls }: { urls: string[] }) {
  const iframe = useRef<HTMLIFrameElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready'>('loading')
  const url = urls[Math.floor(attempt / 2)]
  const webgl = attempt % 2 === 1
  const src = url
    ? `/supersplat/index.html?content=${encodeURIComponent(url)}${webgl ? '&webgl' : ''}`
    : ''

  useEffect(() => {
    if (!src) return
    const child = iframe.current?.contentWindow
    function fallback() {
      setStatus('loading')
      setAttempt((value) => value + 1)
    }
    const timeout = window.setTimeout(fallback, 45000)
    function onMessage(event: MessageEvent) {
      if (
        event.origin !== location.origin ||
        event.source !== child ||
        event.data?.type !== 'orbitforge:splat'
      ) {
        return
      }
      if (event.data.status === 'ready') {
        window.clearTimeout(timeout)
        setStatus('ready')
      } else if (event.data.status === 'error') {
        window.clearTimeout(timeout)
        fallback()
      }
    }
    window.addEventListener('message', onMessage)
    return () => {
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
    <div className="relative h-full min-h-[340px] w-full overflow-hidden bg-[#0b1017]">
      {src && (
        <iframe
          key={src}
          ref={iframe}
          title="SuperSplat 3DGS 查看器"
          src={src}
          allowFullScreen
          className="h-full w-full border-0"
        />
      )}
      {(!src || status === 'loading') && (
        <div
          className="viewport-grid-bg absolute inset-0 flex items-center justify-center px-4 text-center font-mono text-xs text-slate-300"
          role={src ? 'status' : 'alert'}
        >
          {src ? '正在同源加载 3DGS 场景…' : '暂无可加载的 3DGS SOG/PLY 资产。'}
        </div>
      )}
      {status === 'ready' && src && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-md border border-white/15 bg-slate-950/75 px-2.5 py-1 font-mono text-[10px] text-slate-300 backdrop-blur-xs">
          {url.endsWith('.sog') ? 'SOG 轻量化资产' : 'PLY 高斯资产'} · 同源 60fps 漫游
        </div>
      )}
    </div>
  )
}
