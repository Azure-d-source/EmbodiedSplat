import { useEffect, useRef, useState } from 'react'
import {
  Box3,
  Color,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  Sphere,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { disposeObjects } from './resources'

export default function PointCloudViewer({
  url,
  defaultLightBg = false,
}: {
  url: string
  defaultLightBg?: boolean
}) {
  const container = useRef<HTMLDivElement>(null)
  const actions = useRef<{
    resizePoints: (size: number) => void
    reset: () => void
    setLightBg: (light: boolean) => void
  } | null>(null)
  const [size, setSize] = useState(2)
  const [lightBg, setLightBg] = useState(defaultLightBg)
  const sizeRef = useRef(2)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    const host = container.current
    if (!host) return
    let renderer: WebGLRenderer
    try {
      renderer = new WebGLRenderer({ antialias: true })
    } catch {
      setStatus('error')
      return
    }
    const abort = new AbortController()
    const scene = new Scene()
    scene.background = new Color(defaultLightBg ? '#e4eef9' : '#0f172a')
    const camera = new PerspectiveCamera(50)
    const controls = new OrbitControls(camera, renderer.domElement)
    const materials = new Set<PointsMaterial>()
    let model: Object3D | undefined
    let bounds: Sphere | undefined
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.domElement.style.position = 'absolute'
    renderer.domElement.style.inset = '0'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.display = 'block'
    host.appendChild(renderer.domElement)

    function render() {
      renderer.render(scene, camera)
    }

    function reset() {
      if (!bounds) return
      const halfFov = Math.atan(
        Math.tan((camera.fov * Math.PI) / 360) * Math.min(camera.aspect, 1),
      )
      const radius = Math.max(bounds.radius, 1e-4)
      const distance = (radius / Math.sin(halfFov)) * 1.15
      camera.near = radius / 1000
      camera.far = distance + radius * 50
      camera.updateProjectionMatrix()
      controls.target.copy(bounds.center)
      camera.position
        .copy(bounds.center)
        .addScaledVector(new Vector3(1, 0.55, 1.5).normalize(), distance)
      controls.minDistance = radius / 30
      controls.maxDistance = distance + radius * 30
      controls.update()
      render()
    }

    function resizePoints(next: number) {
      materials.forEach((material) => {
        material.size = next
        material.sizeAttenuation = false
      })
      render()
    }

    function setBg(light: boolean) {
      scene.background = new Color(light ? '#e4eef9' : '#0f172a')
      render()
    }

    let lastWidth = 0
    let lastHeight = 0
    function resize() {
      if (!host) return
      const width = Math.floor(host.clientWidth)
      const height = Math.floor(host.clientHeight)
      if (width <= 0 || height <= 0 || (width === lastWidth && height === lastHeight)) return
      lastWidth = width
      lastHeight = height
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      render()
    }

    const observer = new ResizeObserver(resize)
    observer.observe(host)
    controls.addEventListener('change', render)
    actions.current = { resizePoints, reset, setLightBg: setBg }
    resize()
    setStatus('loading')

    async function load() {
      try {
        const source = new URL(url, location.origin)
        if (source.origin !== location.origin) throw new Error('Unsupported point cloud URL')
        const response = await fetch(source, { signal: abort.signal, credentials: 'include' })
        if (!response.ok) throw new Error('Could not load point cloud')
        const { scene: root } = await new GLTFLoader().parseAsync(
          await response.arrayBuffer(),
          new URL('.', source).href,
        )
        if (abort.signal.aborted) {
          disposeObjects(root)
          return
        }
        model = root
        root.traverse((object) => {
          if (!(object instanceof Points)) return
          const values = Array.isArray(object.material) ? object.material : [object.material]
          values.forEach((material) => {
            if (material instanceof PointsMaterial) materials.add(material)
          })
        })
        const box = new Box3().setFromObject(root)
        if (!materials.size || box.isEmpty()) throw new Error('No point primitives')
        bounds = box.getBoundingSphere(new Sphere())
        if (!Number.isFinite(bounds.radius)) throw new Error('Invalid point cloud bounds')
        scene.add(root)
        resizePoints(sizeRef.current)
        reset()
        setStatus('ready')
      } catch {
        if (!abort.signal.aborted) setStatus('error')
      }
    }
    void load()

    return () => {
      abort.abort()
      actions.current = null
      observer.disconnect()
      controls.removeEventListener('change', render)
      controls.dispose()
      if (model) disposeObjects(model)
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
  }, [url])

  return (
    <div className={`relative h-full w-full overflow-hidden ${lightBg ? 'bg-[#e4eef9]' : 'bg-[#0b1017]'}`}>
      <div
        className="relative h-full w-full overflow-hidden"
        aria-label="可旋转的三维点云"
        ref={container}
      />
      {status !== 'ready' && (
        <div
          className={`absolute inset-0 flex items-center justify-center px-4 text-center font-mono text-xs ${
            lightBg ? 'bg-[#e4eef9] text-[#173054]' : 'viewport-grid-bg text-slate-300'
          }`}
          role={status === 'error' ? 'alert' : 'status'}
        >
          {status === 'error'
            ? '点云无法打开，请检查 GLB 文件或浏览器 WebGL 支持。'
            : '正在加载三维点云…'}
        </div>
      )}
      <div
        className={`absolute right-3 bottom-3 left-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-[11px] backdrop-blur-md ${
          lightBg
            ? 'border-[#1d56b8]/20 bg-white/80 text-[#0f1f38]'
            : 'border-white/15 bg-slate-950/75 text-slate-200'
        }`}
      >
        <label className="flex items-center gap-2 font-medium">
          <span className={lightBg ? 'text-[#425a7a]' : 'text-slate-300'}>点尺寸</span>
          <input
            type="range"
            min="1"
            max="12"
            value={size}
            disabled={status !== 'ready'}
            onChange={(event) => {
              const value = Number(event.target.value)
              sizeRef.current = value
              setSize(value)
              actions.current?.resizePoints(value)
            }}
            className={`w-24 ${lightBg ? 'accent-[#1d56b8]' : 'accent-teal-400'}`}
          />
          <output className={`w-8 font-mono tabular-nums ${lightBg ? 'text-[#1d56b8]' : 'text-teal-300'}`}>{size}px</output>
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={status !== 'ready'}
            onClick={() => {
              const next = !lightBg
              setLightBg(next)
              actions.current?.setLightBg(next)
            }}
            className={`rounded-md border px-2 py-0.5 font-medium transition disabled:opacity-40 ${
              lightBg
                ? 'border-[#1d56b8]/20 bg-[#e6f0fa] text-[#0f1f38] hover:bg-[#d6e7f9]'
                : 'border-white/15 bg-white/10 text-slate-100 hover:bg-white/20'
            }`}
          >
            {lightBg ? '深色画布' : '淡蓝画布'}
          </button>
          <button
            type="button"
            disabled={status !== 'ready'}
            onClick={() => actions.current?.reset()}
            className={`rounded-md border px-2 py-0.5 font-medium transition disabled:opacity-40 ${
              lightBg
                ? 'border-[#1d56b8]/20 bg-[#e6f0fa] text-[#0f1f38] hover:bg-[#d6e7f9]'
                : 'border-white/15 bg-white/10 text-slate-100 hover:bg-white/20'
            }`}
          >
            重置视角
          </button>
          <span className={`hidden font-mono text-[10px] sm:inline ${lightBg ? 'text-[#647b99]' : 'text-slate-400'}`}>
            左键旋转 · 滚轮缩放
          </span>
        </div>
      </div>
    </div>
  )
}
