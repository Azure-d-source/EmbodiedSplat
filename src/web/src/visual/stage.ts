import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  dispose: () => void
  pointer: THREE.Vector2
  visible: () => boolean
}

interface StageOptions {
  fov?: number
  studio?: boolean
  shadows?: boolean
  alpha?: boolean
  /** return true when the frame was rendered by the caller (e.g. via a composer) */
  onFrame: (t: number, dt: number, stage: Stage) => void | boolean
}

/** Mounts a renderer into `host`, drives a visibility-aware RAF loop and tears everything down. */
export function createStage(host: HTMLElement, opts: StageOptions): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: opts.alpha ?? false, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.86
  if (opts.shadows) {
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
  }
  renderer.domElement.style.display = 'block'
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(opts.fov ?? 35, 1, 0.01, 200)
  let pmrem: THREE.PMREMGenerator | null = null
  if (opts.studio) {
    pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environmentIntensity = 0.42
  }

  const pointer = new THREE.Vector2()
  const onPointer = (e: PointerEvent) => {
    const r = host.getBoundingClientRect()
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
  }
  window.addEventListener('pointermove', onPointer, { passive: true })

  const resize = () => {
    const w = host.clientWidth || 1
    const h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  let onScreen = true
  const io = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting })
  io.observe(host)

  const stage: Stage = { renderer, scene, camera, pointer, visible: () => onScreen, dispose: () => {} }
  const clock = new THREE.Clock()
  let raf = 0
  const loop = () => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(clock.getDelta(), 0.05)
    if (!onScreen || document.hidden) return
    if (opts.onFrame(clock.elapsedTime, dt, stage) !== true) renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(loop)

  stage.dispose = () => {
    cancelAnimationFrame(raf)
    ro.disconnect()
    io.disconnect()
    window.removeEventListener('pointermove', onPointer)
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose?.()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
      else mat?.dispose?.()
    })
    pmrem?.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }
  return stage
}

export const damp = (a: number, b: number, lambda: number, dt: number) => THREE.MathUtils.damp(a, b, lambda, dt)

/** Studio-grade PBR palette shared across rigs so everything reads as one product family. */
export function materials() {
  return {
    anodized: new THREE.MeshPhysicalMaterial({ color: 0x9aa2ad, metalness: 0.46, roughness: 0.34, clearcoat: 0.25, clearcoatRoughness: 0.28 }),
    graphite: new THREE.MeshPhysicalMaterial({ color: 0x1d222b, metalness: 0.66, roughness: 0.34, clearcoat: 0.22 }),
    alu: new THREE.MeshStandardMaterial({ color: 0x8e96a2, metalness: 0.92, roughness: 0.26 }),
    brushed: new THREE.MeshStandardMaterial({ color: 0x6f7682, metalness: 0.9, roughness: 0.42 }),
    ember: new THREE.MeshPhysicalMaterial({ color: 0xd97a38, metalness: 0.32, roughness: 0.32, clearcoat: 0.55, clearcoatRoughness: 0.16 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x121417, metalness: 0, roughness: 0.92 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0a101a, metalness: 0, roughness: 0.04, transmission: 0.25, thickness: 0.4, clearcoat: 1, ior: 1.6 }),
    pcb: new THREE.MeshStandardMaterial({ color: 0x0e4d3c, metalness: 0.2, roughness: 0.55 }),
    led: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7fe7ff).multiplyScalar(2.1) }),
    ledEmber: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9452).multiplyScalar(2.1) }),
  }
}

export function studioLights(scene: THREE.Scene, shadow = true) {
  const key = new THREE.DirectionalLight(0xfff1e2, 1.35)
  key.position.set(3.2, 4.4, 2.4)
  if (shadow) {
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.camera.near = 0.5
    key.shadow.camera.far = 20
    key.shadow.camera.left = -3
    key.shadow.camera.right = 3
    key.shadow.camera.top = 3
    key.shadow.camera.bottom = -3
    key.shadow.bias = -0.0004
    key.shadow.radius = 5
  }
  const rim = new THREE.DirectionalLight(0x88ccff, 0.9)
  rim.position.set(-3.8, 2.6, -2.8)
  const fill = new THREE.HemisphereLight(0xd4e2f8, 0x14161c, 0.28)
  scene.add(key, rim, fill)
  return { key, rim, fill }
}

/** Dark reflective-ish floor with fine engineering grid baked in a shader. */
export function floor(size = 12) {
  const geo = new THREE.PlaneGeometry(size, size)
  geo.rotateX(-Math.PI / 2)
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uColor: { value: new THREE.Color(0x8fd3ff) } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uColor; varying vec3 vW;
      float grid(vec2 p, float s){ vec2 g = abs(fract(p/s-.5)-.5)/fwidth(p/s); return 1.-min(min(g.x,g.y),1.); }
      void main(){ float d = length(vW.xz); float fade = smoothstep(4.5, .4, d);
        float g = grid(vW.xz,.1)*.18 + grid(vW.xz,.5)*.45;
        gl_FragColor = vec4(uColor, g*fade*.35); }`,
  })
  const m = new THREE.Mesh(geo, mat)
  m.position.y = 0.0005
  const shadowGeo = new THREE.PlaneGeometry(size, size)
  shadowGeo.rotateX(-Math.PI / 2)
  const catcher = new THREE.Mesh(shadowGeo, new THREE.ShadowMaterial({ opacity: 0.45 }))
  catcher.receiveShadow = true
  const g = new THREE.Group()
  g.add(catcher, m)
  return g
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}
