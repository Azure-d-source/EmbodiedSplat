import { useEffect, useRef, useState } from 'react'

type Status = { camera_connected: boolean; camera_error: string | null; ports: { port: string; description: string }[]; serial_error: string | null; note: string }
type Capture = { phase: string; message: string; run_id: string | null; error: string | null; frames: number }
const active = ['checking', 'recording', 'returning', 'extracting']
const base = '/api/v1/rover-capture'

export function RoverCaptureStage() {
  const [status, setStatus] = useState<Status | null>(null)
  const [capture, setCapture] = useState<Capture | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [port, setPort] = useState('COM8')
  const [preview, setPreview] = useState(false)
  const [showModel, setShowModel] = useState(false)
  const previousPhase = useRef('idle')
  const phase = capture?.phase || 'idle'
  const running = active.includes(phase)
  useEffect(() => {
    let alive = true
    async function refresh() {
      try {
        const response = await fetch(`${base}/status`, { credentials: 'same-origin', cache: 'no-store' })
        if (response.ok && alive) {
          const data = await response.json() as Capture
          setCapture(data)
          if (data.phase === 'complete' && previousPhase.current !== 'complete') setShowModel(true)
          previousPhase.current = data.phase
          if (['returning', 'extracting', 'complete', 'error'].includes(data.phase)) setPreview(false)
        }
      } catch { if (alive) setError('无法连接本地服务，请检查项目是否启动') }
    }
    void refresh()
    const timer = window.setInterval(refresh, 1000)
    return () => { alive = false; window.clearInterval(timer) }
  }, [])
  async function check() {
    setBusy(true); setError('')
    try {
      const response = await fetch(`${base}/check`, { credentials: 'same-origin' })
      if (!response.ok) throw new Error(response.status === 404 ? '接口未加载，请重启项目服务' : `检查失败 (${response.status})，请确认已登录`)
      setStatus(await response.json() as Status)
    } catch (e) { setError(e instanceof Error ? e.message : '检查失败') }
    finally { setBusy(false) }
  }
  async function start() {
    setBusy(true); setError(''); setShowModel(false)
    try {
      const response = await fetch(`${base}/start`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ port }) })
      if (!response.ok) { const body = await response.json(); throw new Error(body.detail || `启动失败 (${response.status})`) }
      setCapture(await response.json() as Capture)
      setPreview(true)
    } catch (e) { setError(e instanceof Error ? e.message : '启动失败') }
    finally { setBusy(false) }
  }
  async function stop() {
    try { await fetch(`${base}/stop`, { method: 'POST', credentials: 'same-origin' }) }
    catch { setError('停止请求发送失败，请立即手动关闭小车电源') }
  }
  return <div className="relative flex h-full min-h-[360px] items-center justify-center overflow-auto bg-[#090e18] px-8 py-20 text-slate-100">
    {showModel ? <><div className="absolute inset-0"><iframe src="/rover-preview/scene_preview.html" title="77 帧预制场景预览" sandbox="allow-scripts allow-pointer-lock" allowFullScreen className="h-full w-full border-0" /></div><div className="absolute left-6 top-24 rounded-xl bg-black/80 px-4 py-2 text-xs">77 帧预制实拍模型 · 非本次采集生成 <button className="ml-4 text-blue-300" onClick={() => setShowModel(false)}>返回采集</button></div></> :
    <div className="w-full max-w-3xl rounded-2xl border border-white/10 bg-slate-900/95 p-6 shadow-2xl">
      <div className="text-xs tracking-[.2em] text-blue-400">04 / ROVER CAPTURE</div>
      <h2 className="mt-2 text-2xl font-semibold">小车实拍与场景预览</h2>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-black/30 p-4 text-sm">
          <div className="font-medium">设备连接检查</div>
          <div className="mt-2 text-slate-300">相机：{status ? (status.camera_connected ? '接口可访问' : status.camera_error) : '尚未检查'}</div>
          <div className="mt-2 break-all text-slate-300">系统串口：{status ? (status.ports.map(p => p.port).join('、') || status.serial_error || '未发现') : '尚未检查'}</div>
          <p className="mt-2 text-xs text-slate-400">串口出现不代表蓝牙已连接；启动采集时会尝试打开。</p>
          <div className="mt-3 flex items-center gap-2"><button disabled={busy || running} onClick={check} className="rounded-lg bg-blue-600 px-4 py-2 disabled:opacity-50">{busy ? '请稍候…' : '检查连接'}</button><label>串口 <select value={port} onChange={e => setPort(e.target.value)} disabled={running} className="rounded bg-slate-800 p-2">{Array.from(new Set(['COM8', ...(status?.ports.map(p => p.port) || [])])).map(p => <option key={p}>{p}</option>)}</select></label></div>
        </div>
        <div className="rounded-xl border border-white/10 bg-black/50 p-3 text-sm">
          <div className="mb-2 flex items-center justify-between"><span>相机实时画面</span><button disabled={['returning', 'extracting'].includes(phase)} onClick={() => setPreview(v => !v)} className="text-blue-300 disabled:opacity-50">{preview ? '关闭' : '打开'}</button></div>
          {preview ? <img src={`${base}/live`} alt="C100+ 实时画面" className="h-40 w-full object-contain" onError={() => { setPreview(false); setError('实时画面连接失败，请检查相机 Wi-Fi 和 RTSP 流') }} /> : <div className="flex h-40 items-center justify-center text-slate-500">{['returning', 'extracting'].includes(phase) ? '已关闭实时画面，正在处理视频' : '点击打开实时画面'}</div>}
        </div>
      </div>
      <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-4 text-sm">
        <div className="font-medium">{capture?.message || '等待开始采集'}</div>
        <p className="mt-1 text-xs text-slate-400">动作：右转 0.7 秒、停止 1 秒，重复 5 次。请扶稳小车并留出空间；失联时请立即手动断电。</p>
        {error && <p className="mt-2 text-red-300">{error}</p>}
        <div className="mt-3 flex flex-wrap gap-2"><button disabled={busy || running || !status?.camera_connected} onClick={start} className="rounded-lg bg-blue-600 px-5 py-2 disabled:opacity-40">开始采集</button><button disabled={!running} onClick={stop} className="rounded-lg bg-red-700 px-5 py-2 disabled:opacity-40">停止采集</button>{capture?.run_id && capture.frames > 0 && <a className="rounded-lg border border-white/20 px-4 py-2" href={`${base}/video/${capture.run_id}`}>下载采集视频</a>}</div>
        {phase === 'complete' && <p className="mt-2 text-xs text-slate-300">已抽取 {capture?.frames} 张按时间间隔采样的候选帧，尚未筛选停稳帧；本流程不执行新模型训练。</p>}
      </div>
      <button onClick={() => setShowModel(true)} disabled={running} className="mt-4 rounded-lg border border-white/20 px-5 py-2 text-sm hover:bg-white/10 disabled:opacity-40">{phase === 'complete' ? '展示预制模型' : '查看预制自建实拍模型'}</button>
    </div>}
  </div>
}
