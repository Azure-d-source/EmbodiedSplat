import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  Box,
  Cpu,
  Layers,
  Pause,
  Play,
  RotateCcw,
  ScanLine,
  Sliders,
  Sparkles,
  Waypoints,
} from 'lucide-react'
import { disposeObjects } from '../../engine3d/resources'
import { prefersReducedMotion } from '../../visual/stage'
import { VISUAL_MODALITIES, type ModalityId } from './catalog'

type CloudSpecimenId = 'dl3dv' | 'self' | 'r7'
type ColorRampMode = 'rgb' | 'depth' | 'elevation'

const CLOUD_SPECIMENS: { id: CloudSpecimenId; label: string; url: string; meta: string }[] = [
  { id: 'dl3dv', label: 'DL3DV 室内点云', url: '/showcase-media/dl3dv/points.glb', meta: 'DA3-BASE 保边稠密标定点云' },
  { id: 'self', label: '自建实拍点云', url: '/self-capture/points.glb', meta: '25,997 点 Sim3 对齐真彩点云' },
  { id: 'r7', label: 'R7 标定件点云', url: '/showcase-media/r7/points.glb', meta: '14,799 点 6mm 体素融合点云' },
]

/** Smooth Turbo-inspired colormap for metric depth / elevation visualization */
function turboColor(t: number): [number, number, number] {
  const x = Math.min(Math.max(t, 0), 1)
  const r = Math.min(Math.max(0.1357 + x * (4.6154 - x * (42.6603 - x * (132.131 - x * (152.9423 - x * 59.2864)))), 0), 1)
  const g = Math.min(Math.max(0.0914 + x * (2.2641 + x * (4.5446 - x * (23.7024 - x * (25.1972 - x * 8.1518)))), 0), 1)
  const b = Math.min(Math.max(0.1067 + x * (12.6419 - x * (60.582 - x * (110.3628 - x * (89.9031 - x * 27.3482)))), 0), 1)
  return [r, g, b]
}

interface ParsedCloud {
  positions: Float32Array
  colors: Float32Array
  count: number
}

function buildSculptureCloud(n: number): ParsedCloud {
  const positions = new Float32Array(n * 3)
  const colors = new Float32Array(n * 3)
  const knot = new THREE.TorusKnotGeometry(0.72, 0.22, 180, 32)
  const src = knot.attributes.position
  for (let i = 0; i < n; i++) {
    const idx = Math.floor((i / n) * src.count) % src.count
    const x = src.getX(idx) + (Math.random() - 0.5) * 0.025
    const y = src.getY(idx) + (Math.random() - 0.5) * 0.025
    const z = src.getZ(idx) + (Math.random() - 0.5) * 0.025
    positions.set([x, y, z], i * 3)
    const [r, g, b] = turboColor((y + 1.0) / 2.0)
    colors.set([r, g, b], i * 3)
  }
  knot.dispose()
  return { positions, colors, count: n }
}

async function fetchNormalizedCloud(url: string, signal: AbortSignal): Promise<ParsedCloud> {
  const response = await fetch(url, { signal, credentials: 'include' })
  if (!response.ok) throw new Error('cloud fetch failed')
  const { scene } = await new GLTFLoader().parseAsync(await response.arrayBuffer(), url)
  let geo: THREE.BufferGeometry | null = null
  scene.traverse((obj) => {
    const pts = obj as THREE.Points
    if (!geo && pts.geometry?.attributes?.position) {
      geo = pts.geometry.clone().applyMatrix4(obj.matrixWorld)
    }
  })
  disposeObjects(scene)
  if (!geo) return buildSculptureCloud(16000)

  const g = geo as THREE.BufferGeometry
  const posAttr = g.attributes.position
  const colAttr = g.attributes.color
  const total = posAttr.count
  const targetCount = Math.min(total, 26000)
  const step = Math.max(1, Math.floor(total / targetCount))
  const samples = Math.ceil(total / step)
  const xs = new Float32Array(samples)
  const ys = new Float32Array(samples)
  const zs = new Float32Array(samples)
  for (let k = 0; k < samples; k++) {
    const j = Math.min(k * step, total - 1)
    xs[k] = posAttr.getX(j)
    ys[k] = posAttr.getY(j)
    zs[k] = posAttr.getZ(j)
  }
  xs.sort()
  ys.sort()
  zs.sort()
  const q = (arr: Float32Array, f: number) => arr[Math.floor(arr.length * f)]
  const cx = (q(xs, 0.04) + q(xs, 0.96)) * 0.5
  const cy = (q(ys, 0.04) + q(ys, 0.96)) * 0.5
  const cz = (q(zs, 0.04) + q(zs, 0.96)) * 0.5
  const span = Math.max(q(xs, 0.96) - q(xs, 0.04), q(ys, 0.96) - q(ys, 0.04), q(zs, 0.96) - q(zs, 0.04), 1e-4)
  const scale = 2.0 / span

  const positions = new Float32Array(targetCount * 3)
  const colors = new Float32Array(targetCount * 3)
  for (let i = 0; i < targetCount; i++) {
    const j = Math.floor((i / targetCount) * total) % total
    positions[i * 3] = THREE.MathUtils.clamp((posAttr.getX(j) - cx) * scale, -1.65, 1.65)
    positions[i * 3 + 1] = THREE.MathUtils.clamp((posAttr.getY(j) - cy) * scale, -1.2, 1.2)
    positions[i * 3 + 2] = THREE.MathUtils.clamp((posAttr.getZ(j) - cz) * scale, -1.65, 1.65)
    if (colAttr) {
      colors[i * 3] = colAttr.getX(j)
      colors[i * 3 + 1] = colAttr.getY(j)
      colors[i * 3 + 2] = colAttr.getZ(j)
    } else {
      colors[i * 3] = 0.85
      colors[i * 3 + 1] = 0.84
      colors[i * 3 + 2] = 0.8
    }
  }
  g.dispose()
  return { positions, colors, count: targetCount }
}

const MODALITY_ICONS: Record<ModalityId, typeof Sparkles> = {
  gaussian: Sparkles,
  pointcloud: ScanLine,
  normal_depth: Layers,
  voxel_nbv: Waypoints,
  dynamic_4dgs: Cpu,
  surfel_mesh: Box,
}

export function VisualModalityPavilion({ isLight = true }: { isLight?: boolean }) {
  const mountRef = useRef<HTMLDivElement>(null)
  const resetCamRef = useRef<(() => void) | null>(null)
  const [modality, setModality] = useState<ModalityId>('gaussian')
  const [specimen, setSpecimen] = useState<CloudSpecimenId>('dl3dv')
  const [colorRamp, setColorRamp] = useState<ColorRampMode>('rgb')
  const [autoOrbit, setAutoOrbit] = useState(true)
  const [scanSlice, setScanSlice] = useState(true)
  const [primitiveScale, setPrimitiveScale] = useState(1.0)
  const [cloudStatus, setCloudStatus] = useState<'idle' | 'loading' | 'ready'>('idle')

  const autoOrbitRef = useRef(autoOrbit)
  autoOrbitRef.current = autoOrbit
  const scanSliceRef = useRef(scanSlice)
  scanSliceRef.current = scanSlice
  const scaleRef = useRef(primitiveScale)
  scaleRef.current = primitiveScale

  const activeSpec = useMemo(
    () => VISUAL_MODALITIES.find((m) => m.id === modality) ?? VISUAL_MODALITIES[0],
    [modality],
  )
  const activeCloud = useMemo(
    () => CLOUD_SPECIMENS.find((c) => c.id === specimen) ?? CLOUD_SPECIMENS[0],
    [specimen],
  )

  useEffect(() => {
    const host = mountRef.current
    if (!host) return
    const reduced = prefersReducedMotion()
    const abort = new AbortController()

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15
    renderer.domElement.style.position = 'absolute'
    renderer.domElement.style.inset = '0'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.display = 'block'
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.fog = new THREE.FogExp2(isLight ? '#ddeaf8' : '#14100d', isLight ? 0.055 : 0.085)

    const camera = new THREE.PerspectiveCamera(42, 16 / 10, 0.05, 80)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.maxDistance = 10
    controls.minDistance = 1.4

    const resetCamera = () => {
      camera.position.set(2.85, 1.75, 3.15)
      controls.target.set(0, 0.05, 0)
      controls.update()
    }
    resetCamera()
    resetCamRef.current = resetCamera

    // Studio museum lighting
    scene.add(new THREE.AmbientLight(isLight ? '#eef5ff' : '#b8cce6', isLight ? 1.05 : 0.72))
    const keyLight = new THREE.DirectionalLight('#fff4e4', isLight ? 1.65 : 1.9)
    keyLight.position.set(4.5, 6.2, 4.2)
    scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(isLight ? '#60a5fa' : '#6bc2ff', isLight ? 1.15 : 1.25)
    rimLight.position.set(-4.8, 3.4, -3.5)
    scene.add(rimLight)
    const accentLight = new THREE.PointLight(isLight ? '#3b82f6' : '#ff8447', isLight ? 1.1 : 1.4, 9)
    accentLight.position.set(0, -1.2, 2.2)
    scene.add(accentLight)

    // Architectural exhibition plinth & polar calibration reticle
    const plinthGroup = new THREE.Group()
    plinthGroup.position.y = -1.24
    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(1.42, 1.46, 96),
      new THREE.MeshBasicMaterial({
        color: isLight ? '#2563eb' : '#e6b87d',
        transparent: true,
        opacity: isLight ? 0.34 : 0.34,
        side: THREE.DoubleSide,
      }),
    )
    baseRing.rotation.x = -Math.PI / 2
    plinthGroup.add(baseRing)

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.96, 1.975, 96),
      new THREE.MeshBasicMaterial({
        color: isLight ? '#0ea5e9' : '#8fd3ff',
        transparent: true,
        opacity: isLight ? 0.28 : 0.22,
        side: THREE.DoubleSide,
      }),
    )
    outerRing.rotation.x = -Math.PI / 2
    plinthGroup.add(outerRing)

    const grid = new THREE.GridHelper(6.4, 24, isLight ? '#90b0d4' : '#394661', isLight ? '#c5d9ef' : '#1a2335')
    grid.position.y = -0.01
    plinthGroup.add(grid)
    scene.add(plinthGroup)

    // Sweeping metric scan plane
    const scanPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 3.4),
      new THREE.MeshBasicMaterial({
        color: isLight ? '#2563eb' : '#8fd3ff',
        transparent: true,
        opacity: isLight ? 0.12 : 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    scanPlane.rotation.x = -Math.PI / 2
    const scanBorder = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-1.7, 0, -1.7),
        new THREE.Vector3(1.7, 0, -1.7),
        new THREE.Vector3(1.7, 0, 1.7),
        new THREE.Vector3(-1.7, 0, 1.7),
      ]),
      new THREE.LineBasicMaterial({ color: isLight ? '#2563eb' : '#8fd3ff', transparent: true, opacity: 0.65 }),
    )
    scanPlane.add(scanBorder)
    scene.add(scanPlane)

    // Dynamic exhibit root group
    const exhibit = new THREE.Group()
    scene.add(exhibit)

    let animateExhibit: ((t: number) => void) | null = null

    if (modality === 'gaussian') {
      // 3DGS Anisotropic Ellipsoids forming an intricate sculptural form
      const count = 900
      const geo = new THREE.IcosahedronGeometry(0.068, 2)
      const mat = new THREE.MeshPhysicalMaterial({
        roughness: 0.22,
        metalness: 0.12,
        clearcoat: 0.6,
        transparent: true,
        opacity: 0.84,
      })
      const inst = new THREE.InstancedMesh(geo, mat, count)
      const dummy = new THREE.Object3D()
      const col = new THREE.Color()
      const seeds: { basePos: THREE.Vector3; rot: THREE.Euler; sx: number; sy: number; sz: number; phase: number }[] = []

      for (let i = 0; i < count; i++) {
        const u = (i / count) * Math.PI * 2 * 5
        const v = ((i * 1.6180339) % 1) * Math.PI * 2
        const major = 0.88 + 0.28 * Math.cos(u * 0.6)
        const minor = 0.30 + 0.12 * Math.sin(u * 1.2)
        const x = (major + minor * Math.cos(v)) * Math.cos(u * 0.4)
        const y = minor * Math.sin(v) + 0.34 * Math.sin(u * 0.6)
        const z = (major + minor * Math.cos(v)) * Math.sin(u * 0.4)
        const sx = 0.55 + ((i * 37) % 100) / 55
        const sy = 0.24 + ((i * 53) % 100) / 140
        const sz = 0.38 + ((i * 19) % 100) / 90
        const rot = new THREE.Euler(u * 0.5, v, (i % 7) * 0.4)
        seeds.push({ basePos: new THREE.Vector3(x, y, z), rot, sx, sy, sz, phase: i * 0.13 })

        const mixT = (y + 0.85) / 1.7
        if (isLight) {
          if (mixT > 0.65) col.set('#2563eb')
          else if (mixT > 0.35) col.set('#0284c7')
          else col.set('#ea580c')
        } else {
          if (mixT > 0.65) col.set('#e6b87d')
          else if (mixT > 0.35) col.set('#8fd3ff')
          else col.set('#ff6a2b')
        }
        col.offsetHSL(((i % 11) - 5) * 0.008, 0, ((i % 7) - 3) * 0.025)
        inst.setColorAt(i, col)
      }
      inst.instanceColor!.needsUpdate = true
      exhibit.add(inst)

      // Subtle wireframe covariance hull
      const hull = new THREE.Mesh(
        new THREE.TorusKnotGeometry(0.76, 0.22, 96, 16, 2, 3),
        new THREE.MeshBasicMaterial({
          color: isLight ? '#2563eb' : '#e6b87d',
          wireframe: true,
          transparent: true,
          opacity: isLight ? 0.14 : 0.08,
        }),
      )
      exhibit.add(hull)

      animateExhibit = (t) => {
        const sMul = scaleRef.current
        for (let i = 0; i < count; i++) {
          const s = seeds[i]
          const breathe = 1 + 0.07 * Math.sin(t * 1.4 + s.phase)
          dummy.position.copy(s.basePos).multiplyScalar(1 + 0.025 * Math.sin(t + s.phase))
          dummy.rotation.set(s.rot.x + t * 0.15, s.rot.y + t * 0.2, s.rot.z)
          dummy.scale.set(s.sx * sMul * breathe, s.sy * sMul * breathe, s.sz * sMul * breathe)
          dummy.updateMatrix()
          inst.setMatrixAt(i, dummy.matrix)
        }
        inst.instanceMatrix.needsUpdate = true
      }
    } else if (modality === 'pointcloud') {
      setCloudStatus('loading')
      const ptsGeo = new THREE.BufferGeometry()
      const ptsMat = new THREE.PointsMaterial({
        size: 0.024,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        sizeAttenuation: true,
      })
      const pts = new THREE.Points(ptsGeo, ptsMat)
      exhibit.add(pts)

      void fetchNormalizedCloud(activeCloud.url, abort.signal)
        .catch(() => buildSculptureCloud(18000))
        .then((cloud) => {
          if (abort.signal.aborted) return
          ptsGeo.setAttribute('position', new THREE.BufferAttribute(cloud.positions, 3))
          const finalColors = new Float32Array(cloud.count * 3)
          for (let i = 0; i < cloud.count; i++) {
            const x = cloud.positions[i * 3]
            const y = cloud.positions[i * 3 + 1]
            const z = cloud.positions[i * 3 + 2]
            if (colorRamp === 'rgb') {
              finalColors[i * 3] = Math.min(cloud.colors[i * 3] * 1.18 + 0.03, 1)
              finalColors[i * 3 + 1] = Math.min(cloud.colors[i * 3 + 1] * 1.18 + 0.03, 1)
              finalColors[i * 3 + 2] = Math.min(cloud.colors[i * 3 + 2] * 1.18 + 0.03, 1)
            } else if (colorRamp === 'depth') {
              const dist = Math.hypot(x, y, z) / 2.0
              const [r, g, b] = turboColor(1 - dist)
              finalColors.set([r, g, b], i * 3)
            } else {
              const elev = (y + 1.05) / 2.1
              const band = Math.abs(Math.sin(elev * Math.PI * 14)) < 0.09 ? 1.0 : 0.0
              const [r, g, b] = turboColor(elev)
              finalColors.set([Math.min(r + band * 0.5, 1), Math.min(g + band * 0.45, 1), Math.min(b + band * 0.2, 1)], i * 3)
            }
          }
          ptsGeo.setAttribute('color', new THREE.BufferAttribute(finalColors, 3))
          setCloudStatus('ready')
        })

      animateExhibit = () => {
        ptsMat.size = 0.022 * scaleRef.current
      }
    } else if (modality === 'normal_depth') {
      // Surface Normal RGB encoding + animated normal needles
      const coreGeo = new THREE.TorusKnotGeometry(0.74, 0.25, 160, 40, 2, 3)
      const normalMesh = new THREE.Mesh(coreGeo, new THREE.MeshNormalMaterial({ flatShading: false }))
      exhibit.add(normalMesh)

      const wireOverlay = new THREE.Mesh(
        coreGeo,
        new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true, transparent: true, opacity: 0.09 }),
      )
      exhibit.add(wireOverlay)

      // Sample outward surface normal vectors
      const posAttr = coreGeo.attributes.position
      const normAttr = coreGeo.attributes.normal
      const linePositions: number[] = []
      const stride = Math.max(1, Math.floor(posAttr.count / 260))
      for (let i = 0; i < posAttr.count; i += stride) {
        const px = posAttr.getX(i)
        const py = posAttr.getY(i)
        const pz = posAttr.getZ(i)
        const nx = normAttr.getX(i)
        const ny = normAttr.getY(i)
        const nz = normAttr.getZ(i)
        linePositions.push(px, py, pz, px + nx * 0.16, py + ny * 0.16, pz + nz * 0.16)
      }
      const needleGeo = new THREE.BufferGeometry()
      needleGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3))
      const needles = new THREE.LineSegments(
        needleGeo,
        new THREE.LineBasicMaterial({ color: isLight ? '#1d4ed8' : '#e6b87d', transparent: true, opacity: 0.7 }),
      )
      exhibit.add(needles)

      animateExhibit = (t) => {
        const s = 0.92 + 0.12 * scaleRef.current
        normalMesh.scale.setScalar(s)
        wireOverlay.scale.setScalar(s * 1.003)
        needles.scale.setScalar(s)
        normalMesh.rotation.z = Math.sin(t * 0.4) * 0.18
        wireOverlay.rotation.z = normalMesh.rotation.z
        needles.rotation.z = normalMesh.rotation.z
      }
    } else if (modality === 'voxel_nbv') {
      // Active Embodied-NBV Occupancy Voxel Field + Frustum Rays
      const voxels: { x: number; y: number; z: number; state: 'observed' | 'frontier' | 'unknown' }[] = []
      const gridN = 9
      const step = 0.24
      for (let ix = -4; ix <= 4; ix++) {
        for (let iy = -3; iy <= 3; iy++) {
          for (let iz = -4; iz <= 4; iz++) {
            const x = ix * step
            const y = iy * step
            const z = iz * step
            const r = Math.hypot(x, y * 1.2, z)
            const shell = Math.abs(r - 0.85) < 0.24 || (Math.abs(x) < 0.28 && Math.abs(z) < 0.28 && y < 0.6)
            if (!shell) continue
            const state = x > 0.18 ? 'observed' : x > -0.25 ? 'frontier' : 'unknown'
            voxels.push({ x, y, z, state })
          }
        }
      }
      const boxGeo = new THREE.BoxGeometry(0.19, 0.19, 0.19)
      const boxMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2, transparent: true, opacity: 0.9 })
      const inst = new THREE.InstancedMesh(boxGeo, boxMat, voxels.length)
      const dummy = new THREE.Object3D()
      const col = new THREE.Color()
      voxels.forEach((v, i) => {
        dummy.position.set(v.x, v.y, v.z)
        dummy.updateMatrix()
        inst.setMatrixAt(i, dummy.matrix)
        if (v.state === 'observed') col.set(isLight ? '#2563eb' : '#8fd3ff')
        else if (v.state === 'frontier') col.set(isLight ? '#ea580c' : '#ff6a2b')
        else col.set(isLight ? '#94aec9' : '#36435e')
        inst.setColorAt(i, col)
      })
      inst.instanceColor!.needsUpdate = true
      exhibit.add(inst)

      // 8 NBV orbital camera frustums pointing inward
      const frustumGroup = new THREE.Group()
      const rayCoords: number[] = []
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2
        const elev = k % 2 === 0 ? 0.55 : -0.1
        const camPos = new THREE.Vector3(Math.cos(a) * 1.85, elev, Math.sin(a) * 1.85)
        const camNode = new THREE.Mesh(
          new THREE.ConeGeometry(0.11, 0.24, 4),
          new THREE.MeshBasicMaterial({
            color: k < 3 ? '#ea580c' : isLight ? '#1d4ed8' : '#e6b87d',
            wireframe: true,
          }),
        )
        camNode.position.copy(camPos)
        camNode.lookAt(0, 0, 0)
        camNode.rotateX(Math.PI / 2)
        frustumGroup.add(camNode)
        rayCoords.push(camPos.x, camPos.y, camPos.z, 0, 0, 0)
      }
      const raysGeo = new THREE.BufferGeometry()
      raysGeo.setAttribute('position', new THREE.Float32BufferAttribute(rayCoords, 3))
      frustumGroup.add(
        new THREE.LineSegments(
          raysGeo,
          new THREE.LineBasicMaterial({
            color: isLight ? '#2563eb' : '#e6b87d',
            transparent: true,
            opacity: isLight ? 0.36 : 0.32,
          }),
        ),
      )
      exhibit.add(frustumGroup)

      animateExhibit = (t) => {
        const sMul = 0.72 + scaleRef.current * 0.28
        voxels.forEach((v, i) => {
          const pulse = v.state === 'frontier' ? 1 + 0.14 * Math.sin(t * 3.4 + i * 0.4) : 1
          dummy.position.set(v.x, v.y, v.z)
          dummy.scale.setScalar(sMul * pulse)
          dummy.updateMatrix()
          inst.setMatrixAt(i, dummy.matrix)
        })
        inst.instanceMatrix.needsUpdate = true
        frustumGroup.rotation.y = reduced ? 0 : t * 0.22
      }
      void gridN
    } else if (modality === 'dynamic_4dgs') {
      // 4D Spatio-Temporal Gaussian Flow Field
      const count = 4200
      const basePos = new Float32Array(count * 3)
      const currPos = new Float32Array(count * 3)
      const cols = new Float32Array(count * 3)
      for (let i = 0; i < count; i++) {
        const u = (i / count) * Math.PI * 2 * 14
        const r = 0.42 + 0.78 * Math.sin(u * 0.21)
        const x = Math.cos(u) * (0.95 + 0.35 * Math.cos(u * 0.35))
        const y = (i / count - 0.5) * 1.55
        const z = Math.sin(u) * (0.95 + 0.35 * Math.sin(u * 0.28))
        basePos.set([x * (0.55 + Math.abs(r) * 0.5), y, z * (0.55 + Math.abs(r) * 0.5)], i * 3)
        currPos.set([basePos[i * 3], basePos[i * 3 + 1], basePos[i * 3 + 2]], i * 3)
        const [cr, cg, cb] = turboColor((i / count + 0.15) % 1)
        cols.set([cr, cg, cb], i * 3)
      }
      const pGeo = new THREE.BufferGeometry()
      pGeo.setAttribute('position', new THREE.BufferAttribute(currPos, 3))
      pGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
      const pMat = new THREE.PointsMaterial({
        size: 0.046,
        vertexColors: true,
        transparent: true,
        opacity: isLight ? 0.92 : 0.9,
        blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
        depthWrite: isLight,
      })
      const swarm = new THREE.Points(pGeo, pMat)
      exhibit.add(swarm)

      // Spatio-temporal orbit ribbons
      const ribbonPts: THREE.Vector3[] = []
      for (let k = 0; k <= 160; k++) {
        const a = (k / 160) * Math.PI * 2
        ribbonPts.push(new THREE.Vector3(Math.cos(a * 2) * 1.05, Math.sin(a * 3) * 0.55, Math.sin(a * 2) * 1.05))
      }
      const ribbon = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(ribbonPts),
        new THREE.LineBasicMaterial({ color: isLight ? '#1d4ed8' : '#e6b87d', transparent: true, opacity: isLight ? 0.62 : 0.48 }),
      )
      exhibit.add(ribbon)

      animateExhibit = (t) => {
        const attr = pGeo.attributes.position as THREE.BufferAttribute
        const arr = attr.array as Float32Array
        const amp = reduced ? 0 : 0.24
        for (let i = 0; i < count; i++) {
          const bx = basePos[i * 3]
          const by = basePos[i * 3 + 1]
          const bz = basePos[i * 3 + 2]
          const wave = Math.sin(t * 1.8 + by * 3.1 + i * 0.01) * amp
          const swirl = Math.cos(t * 1.2 + bx * 2.2) * amp * 0.7
          arr[i * 3] = bx + Math.cos(t + i * 0.005) * wave
          arr[i * 3 + 1] = by + swirl
          arr[i * 3 + 2] = bz + Math.sin(t + i * 0.005) * wave
        }
        attr.needsUpdate = true
        pMat.size = 0.04 * scaleRef.current
        ribbon.rotation.y = reduced ? 0 : -t * 0.35
      }
    } else {
      // 2DGS / SuGaR Surfel Disks + Watertight Mesh Extraction
      const meshGeo = new THREE.IcosahedronGeometry(0.95, 3)
      const solidMesh = new THREE.Mesh(
        meshGeo,
        new THREE.MeshStandardMaterial({
          color: isLight ? '#2b4a78' : '#1b263b',
          roughness: 0.28,
          metalness: 0.65,
          flatShading: true,
        }),
      )
      const wireMesh = new THREE.Mesh(
        meshGeo,
        new THREE.MeshBasicMaterial({
          color: isLight ? '#38bdf8' : '#8fd3ff',
          wireframe: true,
          transparent: true,
          opacity: isLight ? 0.42 : 0.35,
        }),
      )
      exhibit.add(solidMesh, wireMesh)

      // Tangent 2D Surfel Disks sitting on vertices
      const posAttr = meshGeo.attributes.position
      const normAttr = meshGeo.attributes.normal
      const diskCount = Math.min(posAttr.count, 320)
      const diskGeo = new THREE.CircleGeometry(0.085, 16)
      const diskMat = new THREE.MeshStandardMaterial({
        color: isLight ? '#ea580c' : '#e6b87d',
        roughness: 0.25,
        metalness: 0.35,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
      })
      const disks = new THREE.InstancedMesh(diskGeo, diskMat, diskCount)
      const dummy = new THREE.Object3D()
      const up = new THREE.Vector3(0, 0, 1)
      const nVec = new THREE.Vector3()
      const quat = new THREE.Quaternion()
      const stride = Math.max(1, Math.floor(posAttr.count / diskCount))
      const diskSeeds: { pos: THREE.Vector3; n: THREE.Vector3; q: THREE.Quaternion }[] = []

      for (let i = 0; i < diskCount; i++) {
        const vi = Math.min(i * stride, posAttr.count - 1)
        const p = new THREE.Vector3(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi))
        nVec.set(normAttr.getX(vi), normAttr.getY(vi), normAttr.getZ(vi)).normalize()
        quat.setFromUnitVectors(up, nVec)
        diskSeeds.push({ pos: p, n: nVec.clone(), q: quat.clone() })
      }
      exhibit.add(disks)

      animateExhibit = (t) => {
        const sMul = scaleRef.current
        const explode = reduced ? 0.08 : 0.06 + 0.14 * (0.5 + 0.5 * Math.sin(t * 1.1))
        for (let i = 0; i < diskSeeds.length; i++) {
          const d = diskSeeds[i]
          dummy.position.copy(d.pos).addScaledVector(d.n, explode)
          dummy.quaternion.copy(d.q)
          dummy.scale.setScalar(sMul)
          dummy.updateMatrix()
          disks.setMatrixAt(i, dummy.matrix)
        }
        disks.instanceMatrix.needsUpdate = true
      }
    }

    const resize = () => {
      const w = Math.floor(host.clientWidth)
      const h = Math.floor(host.clientHeight)
      if (w <= 0 || h <= 0) return
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h, false)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(host)
    resize()

    let raf = 0
    const clock = new THREE.Clock()
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const t = clock.getElapsedTime()
      if (autoOrbitRef.current && !reduced) {
        exhibit.rotation.y = t * 0.24
      }
      scanPlane.visible = scanSliceRef.current
      if (scanSliceRef.current) {
        scanPlane.position.y = reduced ? 0 : Math.sin(t * 0.95) * 0.98
      }
      animateExhibit?.(t)
      controls.update()
      renderer.render(scene, camera)
    }
    loop()

    return () => {
      abort.abort()
      cancelAnimationFrame(raf)
      ro.disconnect()
      controls.dispose()
      disposeObjects(scene)
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
      resetCamRef.current = null
    }
  }, [modality, activeCloud.url, colorRamp, isLight])

  return (
    <section id="pavilion-modalities" className="sh-section" aria-labelledby="pavilion-modalities-title">
      <div className="sh-section__head">
        <div>
          <span className="at-kicker"><b>PAVILION 03</b> MULTI-MODAL SPATIAL REPRESENTATION LAB</span>
          <h2 id="pavilion-modalities-title" className="at-display mt-3">
            多模态视觉形态<em>交互展馆</em>
          </h2>
          <p className="sh-lede mt-3">
            三维视觉不止一种语言。亲自旋转、缩放并实时切片，直观洞察从 3D 高斯椭球、DA3 真实保边点云、表面法向场、主动 NBV 体素到 4D 动态光流与 2DGS 流形网格的底层几何美学。
          </p>
        </div>
        <div className="sh-pill-badge">
          <Sparkles className="w-3.5 h-3.5" />
          <span>REAL-TIME WEBGL · 6 SPATIAL FORMS</span>
        </div>
      </div>

      {/* 6 Modality Selector Pills */}
      <div className="sh-modality-tabs" role="tablist" aria-label="切换三维视觉表征形态">
        {VISUAL_MODALITIES.map((m) => {
          const Icon = MODALITY_ICONS[m.id]
          const active = m.id === modality
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`sh-mod-tab ${active ? 'on' : ''}`}
              onClick={() => setModality(m.id)}
            >
              <div className="sh-mod-tab__top">
                <span className="at-mono">{m.code}</span>
                <Icon className="w-4 h-4" />
              </div>
              <strong>{m.title}</strong>
              <small>{m.tagline}</small>
            </button>
          )
        })}
      </div>

      {/* Main WebGL Plinth + Curatorial Placard */}
      <div className="sh-modality-grid">
        <div className="sh-webgl-stage at-frame">
          <span className="at-corner" aria-hidden="true" />
          <div className="sh-webgl-stage__hud">
            <div className="sh-webgl-stage__badge">
              <i />
              <span>{activeSpec.code} · {activeSpec.enTitle}</span>
            </div>
            <div className="sh-webgl-stage__actions">
              <button
                type="button"
                className={`sh-hud-btn ${scanSlice ? 'on' : ''}`}
                onClick={() => setScanSlice((v) => !v)}
              >
                <ScanLine className="w-3.5 h-3.5" /> 激光切面
              </button>
              <button
                type="button"
                className="sh-hud-btn"
                onClick={() => setAutoOrbit((v) => !v)}
              >
                {autoOrbit ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {autoOrbit ? '暂停旋转' : '自动巡展'}
              </button>
              <button
                type="button"
                className="sh-hud-btn"
                onClick={() => resetCamRef.current?.()}
                title="重置观察视角"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div ref={mountRef} className="sh-webgl-stage__canvas" aria-label={`${activeSpec.title} 交互三维展台`} />

          {modality === 'pointcloud' && cloudStatus === 'loading' && (
            <div className="sh-webgl-stage__loading at-mono">正在加载真实 GLB 点云资产…</div>
          )}

          {/* Bottom floating interactive control dock */}
          <div className="sh-webgl-stage__dock">
            <label className="sh-dock-slider">
              <Sliders className="w-3.5 h-3.5" />
              <span>原语尺度</span>
              <input
                type="range"
                min="0.55"
                max="1.75"
                step="0.05"
                value={primitiveScale}
                onChange={(e) => setPrimitiveScale(Number(e.target.value))}
              />
              <output className="at-mono">{primitiveScale.toFixed(2)}×</output>
            </label>

            {modality === 'pointcloud' ? (
              <div className="sh-dock-groups">
                <div className="sh-dock-seg" role="group" aria-label="切换真实点云展件">
                  {CLOUD_SPECIMENS.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      className={specimen === sp.id ? 'on' : ''}
                      onClick={() => setSpecimen(sp.id)}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
                <div className="sh-dock-seg" role="group" aria-label="切换点云着色通道">
                  {([
                    { id: 'rgb', label: '真彩 RGB' },
                    { id: 'depth', label: '深度热力' },
                    { id: 'elevation', label: '等高线' },
                  ] as const).map((rm) => (
                    <button
                      key={rm.id}
                      type="button"
                      className={colorRamp === rm.id ? 'on' : ''}
                      onClick={() => setColorRamp(rm.id)}
                    >
                      {rm.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <span className="sh-dock-hint at-mono">左键拖拽 360° 环视 · 滚轮缩放 · 右键平移</span>
            )}
          </div>
        </div>

        {/* Right Curatorial Placard */}
        <aside className="sh-placard">
          <div className="sh-placard__eyebrow at-mono">
            <span>{activeSpec.code}</span>
            <span>/</span>
            <span>{activeSpec.paradigm}</span>
          </div>
          <h3 className="at-display sh-placard__title">{activeSpec.title}</h3>
          <p className="sh-placard__en at-mono">{activeSpec.enTitle}</p>

          <div className="sh-placard__formula at-mono" title="核心数学表征">
            {activeSpec.formula}
          </div>

          <p className="sh-placard__desc">{activeSpec.description}</p>

          <div className="sh-placard__metrics">
            {activeSpec.metrics.map((item) => (
              <div key={item.label} className="sh-placard__metric">
                <span className="at-mono">{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
          </div>

          <div className="sh-placard__link">
            <span className="at-mono">行视棱境 · 工程落地</span>
            <p>{activeSpec.meridianLink}</p>
          </div>

          {modality === 'pointcloud' && (
            <div className="sh-placard__specimen at-mono">
              当前装载实测点云：{activeCloud.label}（{activeCloud.meta}）
            </div>
          )}
        </aside>
      </div>
    </section>
  )
}
