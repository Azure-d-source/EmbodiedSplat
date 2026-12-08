import { createViewer } from './index.js'

const stage = document.getElementById('viewer')
const query = new URLSearchParams(location.search)
const content = new URL(query.get('content') ?? '', location.origin)
const isR7Exhibit = content.pathname === '/showcase-media/r7/scene.sog'
const bgMode = query.get('bg')
const isMistBg = bgMode === 'mist'
if (isMistBg) {
  document.documentElement.style.background = '#dceaf8'
  document.body.style.background = '#dceaf8'
  if (stage) stage.style.background = '#dceaf8'
}
const r7Controls = document.getElementById('r7-controls')
let viewer
let disposed = false
let settled = false

function report(status, reason) {
  stage.dataset.status = status
  window.parent.postMessage(
    reason ? { type: 'orbitforge:splat', status, reason } : { type: 'orbitforge:splat', status },
    location.origin,
  )
}

function fail(error) {
  if (disposed || settled) return
  settled = true
  removeRuntimeListeners()
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'SuperSplat could not initialize'
  console.error('SuperSplat could not initialize', error)
  report('error', message)
}

function onWindowError(event) {
  fail(event?.error ?? event?.message ?? 'Runtime error')
}

function onUnhandledRejection(event) {
  fail(event?.reason ?? 'Unhandled promise rejection')
}

function removeRuntimeListeners() {
  removeEventListener('error', onWindowError)
  removeEventListener('unhandledrejection', onUnhandledRejection)
}

addEventListener('error', onWindowError)
addEventListener('unhandledrejection', onUnhandledRejection)

function dispose() {
  disposed = true
  settled = true
  removeRuntimeListeners()
  try {
    viewer?.destroy()
  } catch {
    // Ignore teardown errors on already-aborted contexts.
  }
}

r7Controls?.querySelector('button')?.addEventListener('click', () => viewer?.resetCamera())
addEventListener('pagehide', dispose, { once: true })
addEventListener('message', (event) => {
  if (
    event.origin !== location.origin ||
    event.source !== window.parent ||
    !event.data?.type
  )
    return
  if (event.data.type === 'orbitforge:dispose-splat') {
    dispose()
  } else if (event.data.type === 'orbitforge:reset-camera') {
    viewer?.resetCamera()
  } else if (event.data.type === 'orbitforge:set-camera' && event.data.camera) {
    const cam = event.data.camera
    if (Array.isArray(cam.position) && Array.isArray(cam.target)) {
      viewer?.setCamera?.(cam.position, cam.target, cam.fov)
      if (!viewer?.setCamera && viewer?.camera) {
        viewer.camera.setPose(cam.position, cam.target)
      }
    }
  }
})

async function readCamera() {
  if (content.pathname.startsWith('/applications/assets/')) {
    return null
  }
  try {
    const response = await fetch(new URL('manifest.json', content))
    if (!response.ok) return null
    const data = await response.json()
    const presetIdx = Number(query.get('preset') ?? '0')
    const list = Array.isArray(data.camera_presets) ? data.camera_presets : null
    const camera = list && list[presetIdx] ? list[presetIdx] : data.viewer_camera
    if (camera?.mode === 'frame') return null
    const validVector = (value) =>
      Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
    if (
      validVector(camera?.position) &&
      validVector(camera.target) &&
      Number.isFinite(camera?.fov) &&
      camera.fov >= 20 &&
      camera.fov <= 100
    )
      return camera
  } catch {
    // Previously published assets can still be framed from their bounds.
  }
  return null
}

const isShowcaseMedia = /^\/(showcase-media|self-capture|applications\/assets)\/.+\.(sog|ply)$/.test(content.pathname)
const isLegacyArtifact = /^\/api\/artifacts\/[\w-]+\/scene\.(sog|ply)$/.test(content.pathname)
const isV1Artifact = /^\/api\/v1\/artifacts\/[\w-]+\/download(?:\/[^/]+\.(sog|ply))?$/.test(
  content.pathname,
)

try {
  if (content.origin !== location.origin || (!isShowcaseMedia && !isLegacyArtifact && !isV1Artifact)) {
    throw new Error('Unsupported scene URL')
  }
  const [response, camera] = await Promise.all([
    fetch(content, { credentials: 'include' }),
    isV1Artifact ? Promise.resolve(null) : readCamera(),
  ])
  if (!response.ok) throw new Error('Could not download scene')
  const bgOverride = isMistBg
    ? { background: { color: [0.863, 0.918, 0.973] } }
    : isR7Exhibit
      ? { background: { color: [0.06, 0.09, 0.08] } }
      : {}
  const settings = camera || isMistBg || isR7Exhibit
    ? fetch('./settings.json').then((response) => response.json()).then((defaults) => ({
        ...defaults,
        ...(camera ? { cameras: [{ initial: camera }] } : {}),
        ...bgOverride,
      }))
    : './settings.json'
  if (!disposed) {
    viewer = await createViewer({
      container: stage,
      settings,
      contentUrl: content.href,
      contents: Promise.resolve(response),
      renderer: query.has('webgpu') ? 'webgpu' : 'webgl',
      lang: 'zh-CN',
      ui: !isR7Exhibit && !query.has('clean'),
      noanim: true,
    })
    function showScene() {
      if (disposed || settled) return
      settled = true
      removeRuntimeListeners()
      if (camera) viewer.resetCamera()
      else viewer.frameScene()
      if (isR7Exhibit && r7Controls) r7Controls.hidden = false
      report('ready')
    }
    if (disposed) viewer?.destroy()
    else if (viewer.state.loaded) showScene()
    else viewer.events.once('loaded:changed', showScene)
  }
} catch (error) {
  fail(error)
}
