import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import type { RefObject } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { NBVStep } from '../services/api/client'
import type {
  CarrierKind,
  HoveredAssetPose,
  OcclusionMode,
  SimCameraView,
  SimExhibitPreset,
  SimLightingPreset,
  SimPoseState,
} from '../stores/useStudioStore'
import { damp, materials } from '../visual/stage'
import { boltCircle, frustum, jointDrum, loadPointCloud, machined, thumbCamera, withBloom, type CloudData } from '../visual/parts'
import { R7_POINT_CLOUD_URL } from '../features/showcase/media'
import { disposeObjects } from './resources'

const cloudCache = new Map<string, CloudData>()

export interface SpecimenLoadStatus {
  state: 'ready' | 'loading' | 'error'
  preset: SimExhibitPreset
  pointCount?: number
  message?: string
}

function makeWaypointBadgeSprite(num: number, active: boolean, isLight: boolean): THREE.Sprite {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const cx = size / 2
  const cy = size / 2

  ctx.clearRect(0, 0, size, size)
  // Soft outer halo
  ctx.beginPath()
  ctx.arc(cx, cy, 48, 0, Math.PI * 2)
  ctx.fillStyle = active
    ? 'rgba(255, 106, 43, 0.28)'
    : isLight
      ? 'rgba(15, 111, 216, 0.2)'
      : 'rgba(127, 210, 255, 0.22)'
  ctx.fill()

  // Crisp inner pill disc
  ctx.beginPath()
  ctx.arc(cx, cy, 36, 0, Math.PI * 2)
  ctx.fillStyle = active ? '#ff6a2b' : isLight ? '#0f5fb8' : '#0d2238'
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = active ? '#ffffff' : isLight ? '#ffffff' : '#8fd3ff'
  ctx.stroke()

  ctx.fillStyle = '#ffffff'
  ctx.font = '700 34px "JetBrains Mono", monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(num).padStart(2, '0'), cx, cy + 2)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set(0.088, 0.088, 1)
  sprite.renderOrder = 20
  return sprite
}

/** Crisp studio-adaptive point cloud renderer that stays vibrant on BOTH daylight and dark cycloramas. */
function buildStudioPointCloud(data: CloudData, isLight: boolean) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(data.pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(data.col, 3))
  const th = new Float32Array(data.count)
  for (let i = 0; i < data.count; i++) {
    const az = Math.atan2(data.pos[i * 3], data.pos[i * 3 + 2])
    th[i] = ((az + Math.PI) / (Math.PI * 2)) * 0.85 + (i % 97) / 970
  }
  geo.setAttribute('aTh', new THREE.BufferAttribute(th, 1))

  const uniforms = {
    uReveal: { value: 0.15 },
    uSize: { value: 3.8 * Math.min(window.devicePixelRatio || 1, 2) },
    uTint: { value: new THREE.Color(isLight ? 0x0f6fd8 : 0x52d1ff) },
    uIsLight: { value: isLight ? 1.0 : 0.0 },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: false,
    depthWrite: true,
    vertexShader: `
      attribute float aTh;
      attribute vec3 color;
      uniform float uReveal;
      uniform float uSize;
      uniform vec3 uTint;
      uniform float uIsLight;
      varying vec3 vC;
      varying float vVisible;
      void main(){
        float k = smoothstep(aTh - 0.03, aTh + 0.015, uReveal);
        float fresh = exp(-max(uReveal - aTh, 0.0) * 24.0) * k;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uSize * (1.0 + fresh * 1.15) / max(-mv.z, 0.35), 2.2, 8.5);
        vec3 darkCol = max(color * 1.16, vec3(0.14));
        vec3 lightCol = clamp(color * 0.88, vec3(0.06), vec3(0.92));
        vec3 baseCol = mix(darkCol, lightCol, uIsLight);
        vC = mix(baseCol, uTint, fresh * 0.72);
        vVisible = k;
      }
    `,
    fragmentShader: `
      varying vec3 vC;
      varying float vVisible;
      void main(){
        if (vVisible < 0.12) discard;
        vec2 c = gl_PointCoord - 0.5;
        if (dot(c, c) > 0.25) discard;
        gl_FragColor = vec4(vC, 1.0);
      }
    `,
  })
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false
  return { points, uniforms }
}

export interface VoxelHistoryPoint {
  step: number
  label: string
  coveragePct: number
  multiViewPct: number
  motionCost: number
}

export interface VoxelCoverageReport {
  totalVoxels: number
  observedCount: number
  multiViewCount: number
  blindSpotCount: number
  coveragePct: number
  multiViewPct: number
  rearBadgeObserved: boolean
  blindSectorLabel: string
  suggestedAzimuthDeg: number
  suggestedElevationDeg: number
  history: VoxelHistoryPoint[]
}

export interface RulerMeasurement {
  id: number
  distanceMm: number
  dxMm: number
  dyMm: number
  dzMm: number
  pointA: [number, number, number]
  pointB: [number, number, number]
}

export interface SimLiveTelemetry {
  azimuthDeg: number
  elevationDeg: number
  distanceM: number
  joints: number[]
  fps: number
}

export interface VirtualCameraHandle {
  capturePng: () => Promise<Blob | null>
  resetCamera: () => void
  triggerScanPulse: () => void
  commitObservation: (label?: string) => void
  resetVoxels: () => void
  clearRuler: () => void
}

interface Props {
  carrier: CarrierKind
  simPose: SimPoseState
  nbvSteps?: NBVStep[]
  activeNbvStepIndex?: number
  customRobotGlbUrl?: string | null
  exhibitPreset?: SimExhibitPreset
  lightingPreset?: SimLightingPreset
  cameraView?: SimCameraView
  pipVisible?: boolean
  showGrid?: boolean
  showFrustum?: boolean
  showTrajectory?: boolean
  showVoxels?: boolean
  occlusionMode?: OcclusionMode
  cameraFov?: number
  rulerActive?: boolean
  flythroughPlaying?: boolean
  hoveredAssetPose?: HoveredAssetPose | null
  pipCanvasRef?: RefObject<HTMLCanvasElement | null>
  onSelectNbvStep?: (index: number) => void
  onTelemetry?: (telemetry: SimLiveTelemetry) => void
  onVoxelReport?: (report: VoxelCoverageReport) => void
  onRulerMeasurement?: (measurement: RulerMeasurement | null) => void
  onSpecimenStatus?: (status: SpecimenLoadStatus) => void
}

const EXHIBIT_URLS: Record<Exclude<SimExhibitPreset, 'calibration'>, string> = {
  cad: '__cad_turbine__',
  r7: R7_POINT_CLOUD_URL,
  dl3dv: '/showcase-media/dl3dv/points.glb',
  self: '/self-capture/points.glb',
}

interface StageLightingSpec {
  isLight: boolean
  zenith: number
  horizon: number
  floorColor: number
  fogColor: number
  fogDensity: number
  key: number
  keyInt: number
  rim: number
  rimInt: number
  hemiSky: number
  hemiGround: number
  hemiInt: number
  grid: number
  gridOpacity: number
  shadowOpacity: number
  envInt: number
  bloomStrength: number
  exposure: number
}

const LIGHTING_CONFIGS: Record<SimLightingPreset, StageLightingSpec> = {
  twilight: {
    isLight: false,
    zenith: 0x091326,
    horizon: 0x162b4a,
    floorColor: 0x0e1829,
    fogColor: 0x112038,
    fogDensity: 0.085,
    key: 0xfff0df,
    keyInt: 1.65,
    rim: 0x7fd2ff,
    rimInt: 1.25,
    hemiSky: 0xc2dcff,
    hemiGround: 0x0b1220,
    hemiInt: 0.48,
    grid: 0x8fd3ff,
    gridOpacity: 0.3,
    shadowOpacity: 0.42,
    envInt: 0.58,
    bloomStrength: 0.2,
    exposure: 0.96,
  },
  porcelain: {
    isLight: true,
    zenith: 0xf7f4ee,
    horizon: 0xe6e0d6,
    floorColor: 0xede8df,
    fogColor: 0xe8e2d8,
    fogDensity: 0.065,
    key: 0xfffaf2,
    keyInt: 2.05,
    rim: 0xb7d5f6,
    rimInt: 0.95,
    hemiSky: 0xffffff,
    hemiGround: 0xcbc2b4,
    hemiInt: 0.88,
    grid: 0x475060,
    gridOpacity: 0.16,
    shadowOpacity: 0.2,
    envInt: 0.72,
    bloomStrength: 0.04,
    exposure: 1.02,
  },
  nordic: {
    isLight: true,
    zenith: 0xebf3fc,
    horizon: 0xcfe0f2,
    floorColor: 0xdbe8f6,
    fogColor: 0xd4e4f4,
    fogDensity: 0.065,
    key: 0xffffff,
    keyInt: 2.0,
    rim: 0x7eb6f2,
    rimInt: 1.0,
    hemiSky: 0xf0f7ff,
    hemiGround: 0xa7bfd9,
    hemiInt: 0.85,
    grid: 0x1e436a,
    gridOpacity: 0.17,
    shadowOpacity: 0.22,
    envInt: 0.72,
    bloomStrength: 0.05,
    exposure: 1.0,
  },
  gallery: {
    isLight: false,
    zenith: 0x151110,
    horizon: 0x2c221d,
    floorColor: 0x191412,
    fogColor: 0x201916,
    fogDensity: 0.09,
    key: 0xffe3c2,
    keyInt: 1.85,
    rim: 0xe6b885,
    rimInt: 1.0,
    hemiSky: 0xf3dcc4,
    hemiGround: 0x140f0d,
    hemiInt: 0.44,
    grid: 0xe6b87d,
    gridOpacity: 0.28,
    shadowOpacity: 0.46,
    envInt: 0.62,
    bloomStrength: 0.18,
    exposure: 0.96,
  },
}

function makeFiduciaryBadgeTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#14171f'
  ctx.fillRect(0, 0, 512, 512)
  ctx.fillStyle = '#d9a441'
  ctx.fillRect(30, 30, 452, 452)
  ctx.strokeStyle = '#14171f'
  ctx.lineWidth = 16
  ctx.strokeRect(52, 52, 408, 408)
  ctx.fillStyle = '#14171f'
  for (const [x, y] of [
    [68, 68],
    [416, 68],
    [68, 416],
    [416, 416],
  ]) {
    ctx.fillRect(x, y, 26, 26)
  }
  ctx.fillStyle = '#11141c'
  ctx.font = '700 214px "JetBrains Mono", monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, 256, 264)
  ctx.font = '600 21px "JetBrains Mono", "Noto Sans SC", monospace'
  ctx.fillText('行视棱境 · OPTICAL REF', 256, 428)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function makeCompassRingTexture(isLight: boolean): THREE.CanvasTexture {
  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const cx = size / 2
  const cy = size / 2
  const rOuter = 472
  const rInner = 438

  const strokeSoft = isLight ? 'rgba(30, 48, 72, 0.22)' : 'rgba(143, 211, 255, 0.26)'
  const strokeMajor = isLight ? 'rgba(205, 86, 36, 0.72)' : 'rgba(255, 132, 74, 0.72)'
  const textNormal = isLight ? 'rgba(30, 44, 64, 0.62)' : 'rgba(220, 232, 248, 0.62)'
  const textZero = isLight ? 'rgba(205, 86, 36, 0.92)' : 'rgba(255, 132, 74, 0.92)'

  ctx.clearRect(0, 0, size, size)
  ctx.strokeStyle = strokeSoft
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(cx, cy, rOuter, 0, Math.PI * 2)
  ctx.stroke()

  ctx.strokeStyle = isLight ? 'rgba(30, 48, 72, 0.12)' : 'rgba(143, 211, 255, 0.14)'
  ctx.beginPath()
  ctx.arc(cx, cy, 350, 0, Math.PI * 2)
  ctx.stroke()

  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180
    const major = deg % 30 === 0
    const mid = deg % 15 === 0
    const len = major ? 24 : mid ? 14 : 7
    ctx.strokeStyle = major ? strokeMajor : strokeSoft
    ctx.lineWidth = major ? 2.2 : 1.1
    ctx.beginPath()
    ctx.moveTo(cx + Math.sin(rad) * (rOuter - len), cy + Math.cos(rad) * (rOuter - len))
    ctx.lineTo(cx + Math.sin(rad) * rOuter, cy + Math.cos(rad) * rOuter)
    ctx.stroke()

    if (deg % 45 === 0) {
      ctx.save()
      ctx.translate(cx + Math.sin(rad) * (rInner - 24), cy + Math.cos(rad) * (rInner - 24))
      ctx.rotate(-rad)
      ctx.fillStyle = deg === 0 ? textZero : textNormal
      ctx.font = '600 22px "JetBrains Mono", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`${deg}°`, 0, 0)
      ctx.restore()
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/** Seamless Architectural Photography Cyclorama Sky Dome (smooth studio gradient, zero flat black void). */
function buildCycloramaDome() {
  const uniforms = {
    uZenith: { value: new THREE.Color(LIGHTING_CONFIGS.twilight.zenith) },
    uHorizon: { value: new THREE.Color(LIGHTING_CONFIGS.twilight.horizon) },
    uFloor: { value: new THREE.Color(LIGHTING_CONFIGS.twilight.floorColor) },
  }
  const geo = new THREE.SphereGeometry(22, 48, 32)
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uFloor; varying vec3 vDir;
      void main(){
        float y = vDir.y;
        vec3 col = y >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.62))
          : mix(uHorizon, uFloor, clamp(-y * 3.0, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  return { mesh, uniforms }
}

/** Architectural Satin Studio Floor + Engineering Shader Grid + Dual-Mode Azimuth Compass. */
function buildStudioFloor() {
  const group = new THREE.Group()

  // Satin matte cyclorama ground disc receiving soft real shadows
  const floorMat = new THREE.MeshPhysicalMaterial({
    color: LIGHTING_CONFIGS.twilight.floorColor,
    roughness: 0.72,
    metalness: 0.08,
    clearcoat: 0.16,
    clearcoatRoughness: 0.55,
  })
  const floorDisc = new THREE.Mesh(new THREE.CircleGeometry(14, 96), floorMat)
  floorDisc.rotation.x = -Math.PI / 2
  floorDisc.receiveShadow = true
  floorDisc.name = 'floor_pickable'

  const gridUniforms = {
    uColor: { value: new THREE.Color(LIGHTING_CONFIGS.twilight.grid) },
    uOpacity: { value: LIGHTING_CONFIGS.twilight.gridOpacity },
  }
  const gridGeo = new THREE.PlaneGeometry(14, 14)
  gridGeo.rotateX(-Math.PI / 2)
  const gridMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: gridUniforms,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying vec3 vW;
      float grid(vec2 p, float s){ vec2 g = abs(fract(p/s-.5)-.5)/fwidth(p/s); return 1.-min(min(g.x,g.y),1.); }
      void main(){ float d = length(vW.xz); float fade = smoothstep(5.4, .35, d);
        float g = grid(vW.xz,.1)*.18 + grid(vW.xz,.5)*.46;
        gl_FragColor = vec4(uColor, g*fade*uOpacity); }`,
  })
  const gridMesh = new THREE.Mesh(gridGeo, gridMat)
  gridMesh.position.y = 0.0012

  const darkCompassTex = makeCompassRingTexture(false)
  const lightCompassTex = makeCompassRingTexture(true)
  const compassMat = new THREE.MeshBasicMaterial({
    map: darkCompassTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.92,
  })
  const compassGeo = new THREE.PlaneGeometry(1.96, 1.96)
  compassGeo.rotateX(-Math.PI / 2)
  const compassMesh = new THREE.Mesh(compassGeo, compassMat)
  compassMesh.position.y = 0.0024

  const shadowMat = new THREE.ShadowMaterial({ opacity: LIGHTING_CONFIGS.twilight.shadowOpacity })
  const shadowGeo = new THREE.PlaneGeometry(14, 14)
  shadowGeo.rotateX(-Math.PI / 2)
  const shadowCatcher = new THREE.Mesh(shadowGeo, shadowMat)
  shadowCatcher.position.y = 0.0005
  shadowCatcher.receiveShadow = true

  const gridOverlay = new THREE.Group()
  gridOverlay.add(gridMesh, compassMesh)
  group.add(floorDisc, shadowCatcher, gridOverlay)

  const syncTheme = (cfg: StageLightingSpec) => {
    floorMat.color.setHex(cfg.floorColor)
    floorMat.roughness = cfg.isLight ? 0.84 : 0.64
    floorMat.metalness = cfg.isLight ? 0.02 : 0.12
    gridUniforms.uColor.value.setHex(cfg.grid)
    gridUniforms.uOpacity.value = cfg.gridOpacity
    shadowMat.opacity = cfg.shadowOpacity
    compassMat.map = cfg.isLight ? lightCompassTex : darkCompassTex
    compassMat.needsUpdate = true
  }

  return { root: group, gridOverlay, floorDisc, syncTheme }
}

/**
 * Leica / Braun / Hasselblad-inspired Precision Optical Metrology Instrument
 * (Refined titanium, matte graphite, champagne-bronze & sapphire lens — zero toy-block colors).
 */
function buildPrecisionCalibrationExhibit(M: ReturnType<typeof materials>) {
  const root = new THREE.Group()

  // Machined rotary plinth
  const plinthGroup = new THREE.Group()
  const basePlate = machined(0.285, 0.265, 0.026, 0.006, M.graphite, 64)
  basePlate.position.y = 0.013
  const rotaryStage = machined(0.242, 0.236, 0.02, 0.005, M.anodized, 64)
  rotaryStage.position.y = 0.036
  const stageTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.226, 0.226, 0.004, 72),
    new THREE.MeshPhysicalMaterial({ color: 0x12151d, roughness: 0.2, metalness: 0.3, clearcoat: 0.9 }),
  )
  stageTop.position.y = 0.048
  stageTop.receiveShadow = true
  const stageHalo = new THREE.Mesh(new THREE.TorusGeometry(0.248, 0.0022, 10, 96), M.led)
  stageHalo.rotation.x = Math.PI / 2
  stageHalo.position.y = 0.028
  plinthGroup.add(basePlate, rotaryStage, stageTop, stageHalo, boltCircle(0.264, 12, 0.0042, M.brushed, 0.027, 'y'))
  root.add(plinthGroup)

  const hardwareGroup = new THREE.Group()
  hardwareGroup.position.y = 0.05

  const satinTitanium = new THREE.MeshPhysicalMaterial({
    color: 0xbac2cc,
    metalness: 0.68,
    roughness: 0.28,
    clearcoat: 0.35,
    clearcoatRoughness: 0.22,
  })
  const matteObsidian = new THREE.MeshPhysicalMaterial({
    color: 0x202530,
    metalness: 0.45,
    roughness: 0.36,
    clearcoat: 0.25,
  })
  const champagneBronze = new THREE.MeshPhysicalMaterial({
    color: 0xc89e64,
    metalness: 0.85,
    roughness: 0.26,
    clearcoat: 0.35,
  })
  const slateSapphire = new THREE.MeshPhysicalMaterial({
    color: 0x2d435c,
    metalness: 0.52,
    roughness: 0.3,
    clearcoat: 0.45,
  })

  // Main Leica-style precision optical chassis
  const coreBody = new THREE.Mesh(new RoundedBoxGeometry(0.215, 0.178, 0.17, 5, 0.016), matteObsidian)
  coreBody.position.set(0, 0.092, 0)
  coreBody.castShadow = true
  coreBody.receiveShadow = true
  hardwareGroup.add(coreBody)

  // Satin titanium waist chassis plate
  const waistBand = new THREE.Mesh(new RoundedBoxGeometry(0.221, 0.044, 0.176, 4, 0.008), satinTitanium)
  waistBand.position.set(0, 0.042, 0)
  waistBand.castShadow = true
  hardwareGroup.add(waistBand)

  // Precision machined side cooling louvers
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new RoundedBoxGeometry(0.01, 0.011, 0.115, 2, 0.003), M.brushed)
      fin.position.set(sx * 0.109, 0.082 + i * 0.025, 0)
      fin.castShadow = true
      hardwareGroup.add(fin)
    }
  }

  // Champagne-bronze vernier collar
  const collar = new THREE.Mesh(new RoundedBoxGeometry(0.175, 0.013, 0.145, 3, 0.004), champagneBronze)
  collar.position.set(0, 0.187, 0)
  collar.castShadow = true
  hardwareGroup.add(collar)

  // Upper precision spectrometer head (satin titanium + warm copper accent trim)
  const turret = new THREE.Mesh(new RoundedBoxGeometry(0.158, 0.116, 0.136, 5, 0.016), satinTitanium)
  turret.position.set(0, 0.252, 0)
  turret.castShadow = true
  turret.receiveShadow = true
  hardwareGroup.add(turret)

  const emberTrim = new THREE.Mesh(new RoundedBoxGeometry(0.161, 0.012, 0.139, 3, 0.003), M.ember)
  emberTrim.position.set(0, 0.296, 0)
  hardwareGroup.add(emberTrim)

  // Top optical crown + status ring
  const crown = machined(0.042, 0.036, 0.02, 0.005, matteObsidian, 48)
  crown.position.set(0, 0.319, 0)
  const crownLed = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.002, 8, 64), M.led)
  crownLed.rotation.x = Math.PI / 2
  crownLed.position.y = 0.328
  hardwareGroup.add(crown, crownLed)

  // Front multi-element Hasselblad optical lens barrel
  const barrel1 = machined(0.048, 0.045, 0.028, 0.005, matteObsidian, 56)
  barrel1.rotation.x = Math.PI / 2
  barrel1.position.set(0, 0.25, 0.078)
  const barrel2 = machined(0.038, 0.036, 0.022, 0.004, champagneBronze, 56)
  barrel2.rotation.x = Math.PI / 2
  barrel2.position.set(0, 0.25, 0.095)
  const lensGlass = new THREE.Mesh(
    new THREE.SphereGeometry(0.031, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2),
    M.glass,
  )
  lensGlass.rotation.x = Math.PI / 2
  lensGlass.position.set(0, 0.25, 0.099)
  const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.0018, 8, 64), M.ledEmber)
  lensRing.position.set(0, 0.25, 0.106)
  hardwareGroup.add(barrel1, barrel2, lensGlass, lensRing)

  // Rear -Z precision 07 fiducial calibration target
  const badgeFrame = new THREE.Mesh(new RoundedBoxGeometry(0.146, 0.146, 0.012, 3, 0.004), matteObsidian)
  badgeFrame.position.set(0, 0.098, -0.088)
  const badgeFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.13, 0.13),
    new THREE.MeshStandardMaterial({ map: makeFiduciaryBadgeTexture('07'), roughness: 0.32, metalness: 0.15 }),
  )
  badgeFace.position.set(0, 0.098, -0.095)
  badgeFace.rotation.y = Math.PI
  hardwareGroup.add(badgeFrame, badgeFace)

  // Flanking refined industrial metrology artifacts (champagne-bronze prism + sapphire-slate gauge tower)
  const leftPrism = new THREE.Group()
  leftPrism.position.set(-0.162, 0, 0.056)
  const leftBody = new THREE.Mesh(new RoundedBoxGeometry(0.072, 0.084, 0.072, 4, 0.01), champagneBronze)
  leftBody.position.y = 0.042
  leftBody.castShadow = true
  const leftCap = machined(0.026, 0.022, 0.016, 0.004, matteObsidian, 36)
  leftCap.position.y = 0.092
  leftPrism.add(leftBody, leftCap)
  hardwareGroup.add(leftPrism)

  const rightTower = new THREE.Group()
  rightTower.position.set(0.158, 0, -0.046)
  const rightBody = new THREE.Mesh(new RoundedBoxGeometry(0.068, 0.124, 0.068, 4, 0.01), slateSapphire)
  rightBody.position.y = 0.062
  rightBody.castShadow = true
  const rightCollar = machined(0.028, 0.028, 0.014, 0.004, satinTitanium, 36)
  rightCollar.position.y = 0.131
  const rightRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0022, 8, 48), champagneBronze)
  rightRing.rotation.x = Math.PI / 2
  rightRing.position.y = 0.139
  rightTower.add(rightBody, rightCollar, rightRing)
  hardwareGroup.add(rightTower)

  root.add(hardwareGroup)

  const cloudAnchor = new THREE.Group()
  cloudAnchor.position.y = 0.054
  root.add(cloudAnchor)

  return { root, hardwareGroup, cloudAnchor }
}

/** High-precision 6-DoF Titanium Collaborative Arm with analytic IK + dressed cable. */
function buildPrecisionArmRig(M: ReturnType<typeof materials>) {
  const H0 = 0.3
  const L1 = 0.44
  const L2 = 0.38
  const L2E = L2 + 0.055
  const TOOL = 0.15

  const root = new THREE.Group()
  const pedestal = machined(0.13, 0.105, 0.045, 0.01, M.graphite, 56)
  pedestal.position.y = 0.0225
  const plinth = machined(0.098, 0.09, 0.08, 0.018, M.anodized, 56)
  plinth.position.y = 0.082
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.003, 8, 96), M.led)
  baseRing.rotation.x = Math.PI / 2
  baseRing.position.y = 0.048
  root.add(pedestal, plinth, baseRing, boltCircle(0.114, 10, 0.005, M.brushed, 0.048, 'y'))

  const j1 = new THREE.Group()
  j1.position.y = 0.122
  root.add(j1)
  const turret = machined(0.084, 0.076, 0.13, 0.024, M.anodized, 56)
  turret.position.y = 0.065
  j1.add(turret)

  const j2 = new THREE.Group()
  j2.position.y = H0 - 0.122
  j1.add(j2)
  j2.add(jointDrum(0.072, 0.17, M, true))
  const upper = machined(0.054, 0.044, L1 - 0.09, 0.024, M.anodized, 48)
  upper.position.y = L1 / 2
  const upperSleeve = machined(0.058, 0.058, 0.048, 0.01, M.graphite, 48)
  upperSleeve.position.y = 0.085
  const upperBand = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.0028, 10, 56), M.ember)
  upperBand.rotation.x = Math.PI / 2
  upperBand.position.y = L1 * 0.56
  j2.add(upper, upperSleeve, upperBand)

  const j3 = new THREE.Group()
  j3.position.y = L1
  j2.add(j3)
  j3.add(jointDrum(0.058, 0.14, M))
  const fore = machined(0.042, 0.035, L2 - 0.08, 0.02, M.anodized, 48)
  fore.position.y = L2 / 2
  const foreSleeve = machined(0.046, 0.046, 0.038, 0.009, M.graphite, 48)
  foreSleeve.position.y = 0.065
  const foreBand = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.0022, 10, 56), M.ember)
  foreBand.rotation.x = Math.PI / 2
  foreBand.position.y = L2 * 0.58
  j3.add(fore, foreSleeve, foreBand)

  const j4 = new THREE.Group()
  j4.position.y = L2
  j3.add(j4)
  const wrist1 = machined(0.04, 0.04, 0.06, 0.014, M.anodized, 44)
  const wristRing = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.002, 8, 64), M.led)
  wristRing.rotation.x = Math.PI / 2
  wristRing.position.y = -0.024
  j4.add(wrist1, wristRing)

  const j5 = new THREE.Group()
  j5.position.y = 0.055
  j4.add(j5)
  j5.add(jointDrum(0.036, 0.085, M, true))

  const j6 = new THREE.Group()
  j5.add(j6)
  const flange = machined(0.031, 0.028, 0.05, 0.01, M.anodized, 40)
  flange.position.y = 0.05
  const tool = machined(0.026, 0.026, 0.01, 0.003, M.alu, 40)
  tool.position.y = 0.082
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.01, 0.026), M.graphite)
  bracket.position.y = 0.092
  const cam = thumbCamera(M, 1.15)
  cam.position.set(0, 0.125, -0.005)
  const fr = frustum(0.36, 0.14, 0.105, 0xd96028)
  fr.position.y = TOOL
  j6.add(flange, tool, boltCircle(0.019, 6, 0.0028, M.brushed, 0.088, 'y'), bracket, cam, fr)

  const cableMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.62, metalness: 0.15 })
  const cable = new THREE.Mesh(new THREE.BufferGeometry(), cableMat)
  cable.castShadow = true
  const anchors = [
    { obj: root, p: new THREE.Vector3(0, 0.08, -0.095) },
    { obj: j1, p: new THREE.Vector3(-0.1, 0.17, -0.035) },
    { obj: j2, p: new THREE.Vector3(-0.11, 0.11, -0.035) },
    { obj: j2, p: new THREE.Vector3(-0.085, L1 - 0.05, -0.025) },
    { obj: j3, p: new THREE.Vector3(-0.085, 0.07, -0.025) },
    { obj: j3, p: new THREE.Vector3(-0.052, L2 - 0.04, -0.018) },
  ]
  const tmp = new THREE.Vector3()
  const rebuildCable = () => {
    const pts = anchors.map((a) => a.obj.localToWorld(tmp.copy(a.p)).clone())
    cable.geometry.dispose()
    cable.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4), 48, 0.0065, 8)
  }

  const angles = { j1: 0, j2: 0.3, j3: 1.0, j4: 0, j5: 0.5, j6: 0 }
  const solve = (baseWorld: THREE.Vector3, lensWorld: THREE.Vector3, targetWorld: THREE.Vector3, dt: number, fovDeg: number) => {
    root.position.copy(baseWorld)
    root.updateMatrixWorld(true)

    const fovScale = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5)) / Math.tan(THREE.MathUtils.degToRad(25))
    fr.scale.set(fovScale, 1, fovScale)

    const dir = targetWorld.clone().sub(lensWorld).normalize()
    const wristWorld = lensWorld.clone().addScaledVector(dir, -TOOL)
    const w = wristWorld.clone().sub(baseWorld)

    const q1 = Math.atan2(w.x, w.z)
    const r = Math.hypot(w.x, w.z)
    const z = w.y - H0
    const distSq = r * r + z * z
    const D = THREE.MathUtils.clamp((distSq - L1 * L1 - L2E * L2E) / (2 * L1 * L2E), -0.995, 0.995)
    const q3 = Math.acos(D)
    const q2 = Math.atan2(r, z) - Math.atan2(L2E * Math.sin(q3), L1 + L2E * Math.cos(q3))

    const k = dt > 0 ? 11 : 1e6
    angles.j1 = damp(angles.j1, q1, k, dt || 1)
    angles.j2 = damp(angles.j2, q2, k, dt || 1)
    angles.j3 = damp(angles.j3, q3, k, dt || 1)
    j1.rotation.y = angles.j1
    j2.rotation.x = angles.j2
    j3.rotation.x = angles.j3
    j4.rotation.y = 0
    j5.rotation.x = 0
    j4.updateMatrixWorld(true)

    const j4Pos = j4.getWorldPosition(new THREE.Vector3())
    const localAim = j4.parent!.worldToLocal(j4Pos.clone().add(dir)).sub(j4.position).normalize()
    const a = Math.atan2(localAim.x, localAim.z)
    const b = Math.acos(THREE.MathUtils.clamp(localAim.y, -1, 1))
    angles.j4 = damp(angles.j4, a, k, dt || 1)
    angles.j5 = damp(angles.j5, b, k, dt || 1)
    j4.rotation.y = angles.j4
    j5.rotation.x = angles.j5
    j6.rotation.y = -angles.j4 * 0.4
    root.updateMatrixWorld(true)
    rebuildCable()

    return [
      THREE.MathUtils.radToDeg(angles.j1),
      THREE.MathUtils.radToDeg(angles.j2),
      THREE.MathUtils.radToDeg(angles.j3),
      THREE.MathUtils.radToDeg(angles.j4),
      THREE.MathUtils.radToDeg(angles.j5),
      THREE.MathUtils.radToDeg(angles.j6),
    ]
  }

  return { root, cable, frustum: fr, solve }
}

/** High-precision STM32 Two-Wheel Self-Balancing Panoramic Rover. */
function buildPrecisionRoverRig(M: ReturnType<typeof materials>) {
  const rover = new THREE.Group()
  const body = new THREE.Group()
  rover.add(body)

  const acrylic = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transmission: 0.82,
    roughness: 0.08,
    thickness: 0.008,
    ior: 1.49,
    clearcoat: 1,
  })
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 1, roughness: 0.28 })
  const chip = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.4, metalness: 0.3 })
  const oled = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7fe7ff).multiplyScalar(1.9) })
  const redPcb = new THREE.MeshStandardMaterial({ color: 0xb3121b, roughness: 0.48 })
  const bluePcb = new THREE.MeshStandardMaterial({ color: 0x0f3d8c, roughness: 0.48 })

  const wheels: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const w = new THREE.Group()
    w.position.set(side * 0.105, 0.068, 0)
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.018, 24, 72), M.rubber)
    tire.rotation.y = Math.PI / 2
    tire.castShadow = true
    w.add(tire)

    const tread = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.006, 0.01), M.rubber, 32)
    const mat4 = new THREE.Matrix4()
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2
      mat4.makeRotationX(a).setPosition(0, Math.cos(a) * 0.069, Math.sin(a) * 0.069)
      tread.setMatrixAt(i, mat4)
    }
    w.add(tread)

    const rim = machined(0.042, 0.042, 0.022, 0.006, M.alu, 48)
    rim.rotation.z = Math.PI / 2
    w.add(rim)

    for (let i = 0; i < 5; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.07, 0.008), M.graphite)
      spoke.rotation.x = (i / 5) * Math.PI
      spoke.position.x = side * 0.004
      w.add(spoke)
    }

    const hub = machined(0.012, 0.012, 0.03, 0.004, M.ember, 32)
    hub.rotation.z = Math.PI / 2
    w.add(hub)
    rover.add(w)
    wheels.push(w)

    const motor = machined(0.021, 0.021, 0.07, 0.006, M.brushed, 32)
    motor.rotation.z = Math.PI / 2
    motor.position.set(side * 0.055, 0.068, 0)
    body.add(motor)
  }

  const plateGeo = new RoundedBoxGeometry(0.17, 0.004, 0.11, 2, 0.01)
  ;[0.045, 0.115, 0.185].forEach((y) => {
    const p = new THREE.Mesh(plateGeo, acrylic)
    p.position.y = y
    p.castShadow = true
    body.add(p)
  })
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const so = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.14, 6), brass)
      so.position.set(sx * 0.074, 0.115, sz * 0.045)
      body.add(so)
    }
  }

  const batt = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.03, 0.06, 3, 0.006), M.graphite)
  batt.position.y = 0.064
  batt.castShadow = true
  const battLabel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.0306, 0.0606), M.ember)
  battLabel.position.set(0.02, 0.064, 0)
  body.add(batt, battLabel)

  const pcb = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.004, 0.09, 1, 0.002), M.pcb)
  pcb.position.y = 0.121
  const mcu = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.006, 0.022), bluePcb)
  mcu.position.set(-0.02, 0.126, 0.01)
  const ic = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.003, 0.014), chip)
  ic.position.set(-0.02, 0.13, 0.01)
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 0.02), chip)
  screen.position.set(0.035, 0.126, 0.02)
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.024, 0.014), oled)
  glow.rotation.x = -Math.PI / 2
  glow.position.set(0.035, 0.1286, 0.02)
  body.add(pcb, mcu, ic, screen, glow)

  const drv = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 0.03), redPcb)
  drv.position.set(0.04, 0.193, -0.02)
  const hc = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.02, 0.008), bluePcb)
  hc.position.set(0, 0.2, 0.05)
  for (const sx of [-1, 1]) {
    const eye = machined(0.008, 0.008, 0.012, 0.002, M.brushed, 24)
    eye.rotation.x = Math.PI / 2
    eye.position.set(sx * 0.012, 0.2, 0.058)
    body.add(eye)
  }
  const statusRing = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.002, 8, 48), M.led)
  statusRing.rotation.x = Math.PI / 2
  statusRing.position.set(0, 0.203, -0.015)
  body.add(drv, hc, statusRing)

  const mastBase = machined(0.012, 0.011, 0.06, 0.003, M.graphite, 32)
  mastBase.position.set(0, 0.215, -0.015)
  body.add(mastBase)

  const mastTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0075, 1, 24), M.alu)
  mastTube.castShadow = true
  body.add(mastTube)

  const mastCollar = new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.0022, 8, 36), M.ledEmber)
  mastCollar.rotation.x = Math.PI / 2
  body.add(mastCollar)

  const camGimbal = new THREE.Group()
  const cam = thumbCamera(M, 1.15)
  cam.rotation.set(Math.PI / 2, 0, 0)
  const fr = frustum(0.36, 0.14, 0.105, 0x3b9be8)
  fr.rotation.x = Math.PI / 2
  fr.position.z = 0.05
  camGimbal.add(cam, fr)
  body.add(camGimbal)

  let wheelSpin = 0
  let prevPos = new THREE.Vector3()
  let hasPrev = false
  let smoothPitch = 0

  const update = (eyeWorld: THREE.Vector3, targetWorld: THREE.Vector3, dt: number, elapsed: number, fovDeg: number) => {
    const fovScale = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5)) / Math.tan(THREE.MathUtils.degToRad(25))
    fr.scale.set(fovScale, 1, fovScale)

    const basePos = new THREE.Vector3(eyeWorld.x, 0, eyeWorld.z)
    let speed = 0
    if (hasPrev && dt > 0) {
      const moved = basePos.distanceTo(prevPos)
      speed = moved / dt
      wheelSpin += moved / 0.068
    }
    prevPos.copy(basePos)
    hasPrev = true

    rover.position.copy(basePos)
    const toTargetX = targetWorld.x - basePos.x
    const toTargetZ = targetWorld.z - basePos.z
    if (Math.hypot(toTargetX, toTargetZ) > 1e-4) {
      // Align 2WD chassis tangent to the circular orbit so wheels roll forward along the path
      rover.rotation.y = Math.atan2(-toTargetZ, toTargetX)
    }
    wheels.forEach((w) => {
      w.rotation.x = wheelSpin
    })

    const targetPitch = THREE.MathUtils.clamp(speed * 0.14, -0.16, 0.16) + Math.sin(elapsed * 2.4) * 0.012
    smoothPitch = damp(smoothPitch, targetPitch, 8, dt)
    body.rotation.x = smoothPitch

    // Keep clean mechanical clearance above the acrylic top deck (y=0.185) at low mast pose
    const mastTopY = Math.max(0.258, eyeWorld.y)
    const mastLen = Math.max(0.055, mastTopY - 0.21)
    mastTube.scale.y = mastLen
    mastTube.position.set(0, 0.21 + mastLen / 2, -0.015)
    mastCollar.position.set(0, mastTopY - 0.025, -0.015)

    camGimbal.position.set(0, mastTopY, -0.015)
    camGimbal.lookAt(targetWorld)

    const headingDeg = THREE.MathUtils.radToDeg(Math.atan2(targetWorld.x - eyeWorld.x, targetWorld.z - eyeWorld.z))
    return [
      headingDeg,
      THREE.MathUtils.radToDeg(smoothPitch),
      mastTopY * 100,
      Math.min(120, speed * 100),
      Math.cos(elapsed * 1.8) * 1.4,
      fovDeg,
    ]
  }

  return { root: rover, frustum: fr, update }
}

/** Dynamic Occlusion Stress-Test Obstacles (Sleek Architectural Baffle Wall / Twin Pillars). */
function buildOcclusionObstacles(mode: OcclusionMode, M: ReturnType<typeof materials>) {
  const group = new THREE.Group()
  if (mode === 'none') return group

  const wallMat = new THREE.MeshPhysicalMaterial({
    color: 0x263142,
    metalness: 0.35,
    roughness: 0.22,
    transparent: true,
    opacity: 0.76,
    clearcoat: 0.75,
  })
  const stripeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe66a35) })

  if (mode === 'wall') {
    const wall = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.42, 0.022, 3, 0.005), wallMat)
    wall.position.set(-0.38, 0.21, -0.26)
    wall.rotation.y = Math.PI * 0.28
    wall.castShadow = true
    wall.receiveShadow = true
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.445, 0.008, 0.026), stripeMat)
    topBar.position.set(0, 0.208, 0)
    wall.add(topBar)
    const foot = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.018, 0.08, 2, 0.004), M.graphite)
    foot.position.set(0, -0.2, 0)
    wall.add(foot)
    group.add(wall)
  } else if (mode === 'pillars') {
    const coords: [number, number][] = [
      [-0.38, 0.24],
      [0.39, -0.24],
    ]
    coords.forEach(([x, z]) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.44, 32), wallMat)
      col.position.set(x, 0.22, z)
      col.castShadow = true
      col.receiveShadow = true
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.0028, 8, 48), stripeMat)
      ring.rotation.x = Math.PI / 2
      ring.position.y = 0.195
      col.add(ring)
      const base = machined(0.086, 0.078, 0.022, 0.005, M.graphite, 32)
      base.position.y = -0.21
      col.add(base)
      group.add(col)
    })
  }

  return group
}

/**
 * ZERO-OVERLAP Horological Orbital Coverage Ring (36 Equatorial Sectors + 12 Upper-Hemisphere Sectors).
 * Sits gracefully on the floor OUTSIDE the rotary plinth (r = 0.33m..0.44m), leaving the hero specimen 100% unobstructed!
 */
function buildOrbitalCoverageRing() {
  const group = new THREE.Group()

  interface CoverageSector {
    sampleLocalPos: THREE.Vector3
    normal: THREE.Vector3
    obs: number
    isRear: boolean
    azDeg: number
    mesh: THREE.Mesh
    mat: THREE.MeshBasicMaterial
  }

  const sectors: CoverageSector[] = []

  // Outer ring: 36 azimuthal sectors (every 10°) at r = 0.355 .. 0.425 (mid-band coverage)
  const OUTER_N = 36
  const gap = 0.018
  for (let i = 0; i < OUTER_N; i++) {
    const azCenter = (i / OUTER_N) * Math.PI * 2
    const azDeg = (i / OUTER_N) * 360
    const span = (Math.PI * 2) / OUTER_N - gap
    // PlaneGeometry/RingGeometry lies in XY; rotating -PI/2 on X maps +Y to -Z and +X to +X.
    // To align Three.js azimuth (0° = +Z, 90° = +X, 180° = -Z), theta = az - PI/2!
    const thetaStart = azCenter - Math.PI / 2 - span / 2
    const geo = new THREE.RingGeometry(0.358, 0.424, 6, 1, thetaStart, span)
    geo.rotateX(-Math.PI / 2)
    // Flip Z sign because rotateX(-PI/2) maps +Y -> -Z while sin/cos expects +Z at 0°
    geo.scale(1, 1, -1)

    const mat = new THREE.MeshBasicMaterial({
      color: 0xe85d6c,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.y = 0.0045
    group.add(mesh)

    const sampleLocalPos = new THREE.Vector3(Math.sin(azCenter) * 0.16, 0.18, Math.cos(azCenter) * 0.16)
    const normal = new THREE.Vector3(Math.sin(azCenter), 0.12, Math.cos(azCenter)).normalize()
    sectors.push({
      sampleLocalPos,
      normal,
      obs: 0,
      isRear: azDeg >= 155 && azDeg <= 205,
      azDeg,
      mesh,
      mat,
    })
  }

  // Inner thin ring: 12 elevated/crown sectors at r = 0.312 .. 0.342 (upper-elevation coverage)
  const INNER_N = 12
  for (let i = 0; i < INNER_N; i++) {
    const azCenter = (i / INNER_N) * Math.PI * 2
    const azDeg = (i / INNER_N) * 360
    const span = (Math.PI * 2) / INNER_N - 0.045
    const thetaStart = azCenter - Math.PI / 2 - span / 2
    const geo = new THREE.RingGeometry(0.312, 0.342, 8, 1, thetaStart, span)
    geo.rotateX(-Math.PI / 2)
    geo.scale(1, 1, -1)

    const mat = new THREE.MeshBasicMaterial({
      color: 0xe85d6c,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.y = 0.0048
    group.add(mesh)

    const sampleLocalPos = new THREE.Vector3(Math.sin(azCenter) * 0.1, 0.34, Math.cos(azCenter) * 0.1)
    const normal = new THREE.Vector3(Math.sin(azCenter) * 0.45, 0.89, Math.cos(azCenter) * 0.45).normalize()
    sectors.push({
      sampleLocalPos,
      normal,
      obs: 0,
      isRear: false,
      azDeg,
      mesh,
      mat,
    })
  }

  // Delicate outer horological hairline framing rings
  const borderMat = new THREE.MeshBasicMaterial({
    color: 0x8fd3ff,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const outerBorder = new THREE.Mesh(new THREE.RingGeometry(0.432, 0.436, 96), borderMat)
  outerBorder.rotation.x = -Math.PI / 2
  outerBorder.position.y = 0.005
  group.add(outerBorder)

  let isLightMode = false
  let history: VoxelHistoryPoint[] = []
  let totalCost = 0
  let lastEye: THREE.Vector3 | null = null
  const raycaster = new THREE.Raycaster()

  const syncVisuals = () => {
    const cBlind = isLightMode ? 0xd9485f : 0xf25c6e
    const cSingle = isLightMode ? 0xd9861c : 0xf4a836
    const cMulti = isLightMode ? 0x0f9d8a : 0x5eead4

    borderMat.color.setHex(isLightMode ? 0x304864 : 0x8fd3ff)
    borderMat.opacity = isLightMode ? 0.22 : 0.28

    sectors.forEach((s) => {
      if (s.obs === 0) {
        s.mat.color.setHex(cBlind)
        s.mat.opacity = isLightMode ? 0.36 : 0.28
      } else if (s.obs === 1) {
        s.mat.color.setHex(cSingle)
        s.mat.opacity = isLightMode ? 0.68 : 0.65
      } else {
        s.mat.color.setHex(cMulti)
        s.mat.opacity = isLightMode ? 0.82 : 0.84
      }
    })
  }

  const computeReport = (): VoxelCoverageReport => {
    let observedCount = 0
    let multiViewCount = 0
    let rearObserved = 0
    let rearTotal = 0
    const sectorBlind = [0, 0, 0, 0]

    sectors.forEach((s) => {
      if (s.obs >= 1) observedCount++
      if (s.obs >= 2) multiViewCount++
      if (s.isRear) {
        rearTotal++
        if (s.obs >= 1) rearObserved++
      }
      if (s.obs === 0) {
        if (s.azDeg < 45 || s.azDeg >= 315) sectorBlind[0]++
        else if (s.azDeg < 135) sectorBlind[1]++
        else if (s.azDeg < 225) sectorBlind[2]++
        else sectorBlind[3]++
      }
    })

    const maxBlind = Math.max(...sectorBlind)
    const maxSectorIdx = sectorBlind.indexOf(maxBlind)
    const sectorMeta: [string, number, number][] = [
      ['正面 +Z (315°–45°) 尚存未覆盖扇区', 0, 22],
      ['右侧 +X (45°–135°) 尚存未覆盖扇区', 90, 26],
      ['背面 -Z 07 靶区 (135°–225°) 盲区显著', 180, 32],
      ['左侧 -X (225°–315°) 存在遮挡盲区', 270, 36],
    ]
    const [blindLabel, sugAz, sugEl] =
      maxBlind <= 1 ? ['全向 360° 光环覆盖均衡 · 无明显盲区', 0, 28] : sectorMeta[maxSectorIdx]

    return {
      totalVoxels: sectors.length,
      observedCount,
      multiViewCount,
      blindSpotCount: sectors.length - observedCount,
      coveragePct: Math.round((observedCount / sectors.length) * 1000) / 10,
      multiViewPct: Math.round((multiViewCount / sectors.length) * 1000) / 10,
      rearBadgeObserved: rearTotal > 0 && rearObserved >= Math.ceil(rearTotal * 0.5),
      blindSectorLabel: blindLabel,
      suggestedAzimuthDeg: sugAz,
      suggestedElevationDeg: sugEl,
      history: [...history],
    }
  }

  const commitObservation = (
    eyeWorld: THREE.Vector3,
    targetWorld: THREE.Vector3,
    fovDeg: number,
    exhibitRoot: THREE.Object3D,
    occlusionRoot: THREE.Object3D,
    label: string,
  ): VoxelCoverageReport => {
    exhibitRoot.updateMatrixWorld(true)
    occlusionRoot.updateMatrixWorld(true)

    const camDir = targetWorld.clone().sub(eyeWorld).normalize()
    const halfFovRad = THREE.MathUtils.degToRad(fovDeg * 0.58)
    const cosLimit = Math.cos(halfFovRad)
    const worldPos = new THREE.Vector3()
    const worldNormal = new THREE.Vector3()
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(exhibitRoot.matrixWorld)

    const obstacleMeshes: THREE.Object3D[] = []
    occlusionRoot.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) obstacleMeshes.push(o)
    })

    sectors.forEach((s) => {
      worldPos.copy(s.sampleLocalPos).applyMatrix4(exhibitRoot.matrixWorld)
      worldNormal.copy(s.normal).applyMatrix3(normalMatrix).normalize()

      const toSample = worldPos.clone().sub(eyeWorld)
      const dist = toSample.length()
      if (dist < 0.05) return
      const rayDir = toSample.clone().divideScalar(dist)

      if (rayDir.dot(camDir) < cosLimit) return
      if (worldNormal.dot(rayDir.clone().negate()) < 0.16) return
      if (obstacleMeshes.length > 0) {
        raycaster.set(eyeWorld, rayDir)
        raycaster.far = dist - 0.015
        const hits = raycaster.intersectObjects(obstacleMeshes, false)
        if (hits.length > 0) return
      }

      s.obs += 1
    })

    if (lastEye) {
      totalCost += eyeWorld.distanceTo(lastEye)
    }
    lastEye = eyeWorld.clone()

    syncVisuals()
    const rep = computeReport()
    history.push({
      step: history.length + 1,
      label,
      coveragePct: rep.coveragePct,
      multiViewPct: rep.multiViewPct,
      motionCost: Math.round(totalCost * 100) / 100,
    })
    if (history.length > 24) history = history.slice(-24)
    return { ...rep, history: [...history] }
  }

  const reset = (): VoxelCoverageReport => {
    sectors.forEach((s) => {
      s.obs = 0
    })
    history = []
    totalCost = 0
    lastEye = null
    syncVisuals()
    return computeReport()
  }

  const setLightTheme = (light: boolean) => {
    isLightMode = light
    syncVisuals()
  }

  syncVisuals()
  return { root: group, commitObservation, reset, computeReport, setLightTheme }
}

const VirtualCameraCanvas = forwardRef<VirtualCameraHandle, Props>(function VirtualCameraCanvas(
  {
    carrier,
    simPose,
    nbvSteps = [],
    activeNbvStepIndex = 0,
    customRobotGlbUrl,
    exhibitPreset = 'calibration',
    lightingPreset = 'twilight',
    cameraView = 'studio',
    pipVisible = true,
    showGrid = true,
    showFrustum = true,
    showTrajectory = true,
    showVoxels = true,
    occlusionMode = 'none',
    cameraFov = 50,
    rulerActive = false,
    flythroughPlaying = false,
    hoveredAssetPose = null,
    pipCanvasRef,
    onSelectNbvStep,
    onTelemetry,
    onVoxelReport,
    onRulerMeasurement,
    onSpecimenStatus,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null)

  const propsRef = useRef({
    carrier,
    simPose,
    nbvSteps,
    activeNbvStepIndex,
    customRobotGlbUrl,
    exhibitPreset,
    lightingPreset,
    cameraView,
    pipVisible,
    showGrid,
    showFrustum,
    showTrajectory,
    showVoxels,
    occlusionMode,
    cameraFov,
    rulerActive,
    flythroughPlaying,
    hoveredAssetPose,
    pipCanvasRef,
    onSelectNbvStep,
    onTelemetry,
    onVoxelReport,
    onRulerMeasurement,
    onSpecimenStatus,
  })
  propsRef.current = {
    carrier,
    simPose,
    nbvSteps,
    activeNbvStepIndex,
    customRobotGlbUrl,
    exhibitPreset,
    lightingPreset,
    cameraView,
    pipVisible,
    showGrid,
    showFrustum,
    showTrajectory,
    showVoxels,
    occlusionMode,
    cameraFov,
    rulerActive,
    flythroughPlaying,
    hoveredAssetPose,
    pipCanvasRef,
    onSelectNbvStep,
    onTelemetry,
    onVoxelReport,
    onRulerMeasurement,
    onSpecimenStatus,
  }

  const runtimeRef = useRef<{
    renderer: THREE.WebGLRenderer
    scene: THREE.Scene
    studioCamera: THREE.PerspectiveCamera
    eyeCamera: THREE.PerspectiveCamera
    controls: OrbitControls
    cyclorama: ReturnType<typeof buildCycloramaDome>
    exhibitRig: ReturnType<typeof buildPrecisionCalibrationExhibit>
    armRig: ReturnType<typeof buildPrecisionArmRig>
    roverRig: ReturnType<typeof buildPrecisionRoverRig>
    customCarrierGroup: THREE.Group
    nbvGroup: THREE.Group
    nbvPickables: THREE.Mesh[]
    ghostGroup: THREE.Group
    occlusionGroup: THREE.Group
    coverageRing: ReturnType<typeof buildOrbitalCoverageRing>
    rulerGroup: THREE.Group
    rulerPoints: THREE.Vector3[]
    rulerCounter: number
    floorRig: ReturnType<typeof buildStudioFloor>
    lights: { key: THREE.DirectionalLight; rim: THREE.DirectionalLight; fill: THREE.HemisphereLight }
    bloomKit: ReturnType<typeof withBloom>
    scanPulseRef: { value: number }
    activeCloud: ReturnType<typeof buildStudioPointCloud> | null
    cloudRevealRef: { value: number }
    nbvCurveRef: { curve: THREE.CatmullRomCurve3 | null; pulseBead: THREE.Mesh | null }
    mats: ReturnType<typeof materials>
  } | null>(null)

  useImperativeHandle(ref, () => ({
    async capturePng(): Promise<Blob | null> {
      const rt = runtimeRef.current
      if (!rt) return null
      const prevArm = rt.armRig.root.visible
      const prevCable = rt.armRig.cable.visible
      const prevRover = rt.roverRig.root.visible
      const prevCustom = rt.customCarrierGroup.visible
      const prevNbv = rt.nbvGroup.visible
      const prevGhost = rt.ghostGroup.visible
      const prevCoverage = rt.coverageRing.root.visible
      const prevRuler = rt.rulerGroup.visible

      rt.armRig.root.visible = false
      rt.armRig.cable.visible = false
      rt.roverRig.root.visible = false
      rt.customCarrierGroup.visible = false
      rt.nbvGroup.visible = false
      rt.ghostGroup.visible = false
      rt.coverageRing.root.visible = false
      rt.rulerGroup.visible = false

      const prevAspect = rt.eyeCamera.aspect
      const domW = rt.renderer.domElement.width
      const domH = rt.renderer.domElement.height
      rt.eyeCamera.aspect = domW / Math.max(domH, 1)
      rt.eyeCamera.updateProjectionMatrix()
      rt.renderer.render(rt.scene, rt.eyeCamera)

      const blob = await new Promise<Blob | null>((resolve) =>
        rt.renderer.domElement.toBlob((b) => resolve(b), 'image/png'),
      )

      rt.eyeCamera.aspect = prevAspect
      rt.eyeCamera.updateProjectionMatrix()
      rt.armRig.root.visible = prevArm
      rt.armRig.cable.visible = prevCable
      rt.roverRig.root.visible = prevRover
      rt.customCarrierGroup.visible = prevCustom
      rt.nbvGroup.visible = prevNbv
      rt.ghostGroup.visible = prevGhost
      rt.coverageRing.root.visible = prevCoverage
      rt.rulerGroup.visible = prevRuler
      rt.scanPulseRef.value = 1

      const p = propsRef.current
      const targetWorld = new THREE.Vector3(p.simPose.exhibitX, 0.22, p.simPose.exhibitZ)
      const rep = rt.coverageRing.commitObservation(
        rt.eyeCamera.position,
        targetWorld,
        p.cameraFov,
        rt.exhibitRig.root,
        rt.occlusionGroup,
        `AZ${Math.round(p.simPose.azimuthDeg)}°`,
      )
      p.onVoxelReport?.(rep)
      return blob
    },
    resetCamera() {
      const rt = runtimeRef.current
      if (!rt) return
      rt.studioCamera.position.set(1.58, 1.04, 1.66)
      rt.controls.target.set(0, 0.22, 0)
      rt.controls.update()
    },
    triggerScanPulse() {
      if (runtimeRef.current) runtimeRef.current.scanPulseRef.value = 1
    },
    commitObservation(label?: string) {
      const rt = runtimeRef.current
      if (!rt) return
      const p = propsRef.current
      const targetWorld = new THREE.Vector3(p.simPose.exhibitX, 0.22, p.simPose.exhibitZ)
      const rep = rt.coverageRing.commitObservation(
        rt.eyeCamera.position,
        targetWorld,
        p.cameraFov,
        rt.exhibitRig.root,
        rt.occlusionGroup,
        label ?? `AZ${Math.round(p.simPose.azimuthDeg)}°`,
      )
      p.onVoxelReport?.(rep)
    },
    resetVoxels() {
      const rt = runtimeRef.current
      if (!rt) return
      const rep = rt.coverageRing.reset()
      propsRef.current.onVoxelReport?.(rep)
    },
    clearRuler() {
      const rt = runtimeRef.current
      if (!rt) return
      disposeObjects(rt.rulerGroup)
      rt.rulerGroup.clear()
      rt.rulerPoints = []
      propsRef.current.onRulerMeasurement?.(null)
    },
  }))

  useEffect(() => {
    const host = containerRef.current
    if (!host) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      })
    } catch {
      return
    }
    const initCfg = LIGHTING_CONFIGS[propsRef.current.lightingPreset] ?? LIGHTING_CONFIGS.twilight
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = initCfg.exposure
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.domElement.style.position = 'absolute'
    renderer.domElement.style.inset = '0'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.display = 'block'
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(initCfg.horizon)
    scene.fog = new THREE.FogExp2(initCfg.fogColor, initCfg.fogDensity)

    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environmentIntensity = initCfg.envInt

    const cyclorama = buildCycloramaDome()
    scene.add(cyclorama.mesh)

    const studioCamera = new THREE.PerspectiveCamera(38, 1, 0.04, 45)
    studioCamera.position.set(1.58, 1.04, 1.66)

    const eyeCamera = new THREE.PerspectiveCamera(propsRef.current.cameraFov, 16 / 10, 0.03, 45)

    const controls = new OrbitControls(studioCamera, renderer.domElement)
    controls.target.set(0, 0.22, 0)
    controls.enableDamping = true
    controls.dampingFactor = 0.075
    controls.minDistance = 0.45
    controls.maxDistance = 5.5
    controls.maxPolarAngle = Math.PI * 0.492

    const key = new THREE.DirectionalLight(initCfg.key, initCfg.keyInt)
    key.position.set(2.8, 4.4, 2.5)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.camera.near = 0.4
    key.shadow.camera.far = 16
    key.shadow.camera.left = -2.4
    key.shadow.camera.right = 2.4
    key.shadow.camera.top = 2.4
    key.shadow.camera.bottom = -2.4
    key.shadow.bias = -0.0004
    key.shadow.radius = 5
    const rim = new THREE.DirectionalLight(initCfg.rim, initCfg.rimInt)
    rim.position.set(-3.2, 2.6, -2.6)
    const fill = new THREE.HemisphereLight(initCfg.hemiSky, initCfg.hemiGround, initCfg.hemiInt)
    scene.add(key, rim, fill)

    const M = materials()
    const floorRig = buildStudioFloor()
    scene.add(floorRig.root)

    const exhibitRig = buildPrecisionCalibrationExhibit(M)
    scene.add(exhibitRig.root)

    const coverageRing = buildOrbitalCoverageRing()
    exhibitRig.root.add(coverageRing.root)

    const armRig = buildPrecisionArmRig(M)
    const roverRig = buildPrecisionRoverRig(M)
    const customCarrierGroup = new THREE.Group()
    scene.add(armRig.root, armRig.cable, roverRig.root, customCarrierGroup)

    const nbvGroup = new THREE.Group()
    const ghostGroup = new THREE.Group()
    const occlusionGroup = new THREE.Group()
    const rulerGroup = new THREE.Group()
    scene.add(nbvGroup, ghostGroup, occlusionGroup, rulerGroup)

    const bloomKit = withBloom(renderer, scene, studioCamera, initCfg.bloomStrength)
    const scanPulseRef = { value: 0 }

    runtimeRef.current = {
      renderer,
      scene,
      studioCamera,
      eyeCamera,
      controls,
      cyclorama,
      exhibitRig,
      armRig,
      roverRig,
      customCarrierGroup,
      nbvGroup,
      nbvPickables: [],
      ghostGroup,
      occlusionGroup,
      coverageRing,
      rulerGroup,
      rulerPoints: [],
      rulerCounter: 0,
      floorRig,
      lights: { key, rim, fill },
      bloomKit,
      scanPulseRef,
      activeCloud: null,
      cloudRevealRef: { value: 1 },
      nbvCurveRef: { curve: null, pulseBead: null },
      mats: M,
    }

    // Apply initial lighting sync immediately
    cyclorama.uniforms.uZenith.value.setHex(initCfg.zenith)
    cyclorama.uniforms.uHorizon.value.setHex(initCfg.horizon)
    cyclorama.uniforms.uFloor.value.setHex(initCfg.floorColor)
    floorRig.syncTheme(initCfg)
    coverageRing.setLightTheme(initCfg.isLight)

    // Seed initial front-facing observation on the zero-overlap orbital coverage ring
    const initAz = THREE.MathUtils.degToRad(propsRef.current.simPose.azimuthDeg)
    const initEl = THREE.MathUtils.degToRad(propsRef.current.simPose.elevationDeg)
    const initR = propsRef.current.simPose.distanceM
    const initEye = new THREE.Vector3(
      initR * Math.cos(initEl) * Math.sin(initAz),
      Math.max(0.22, initR * Math.sin(initEl) + 0.16),
      initR * Math.cos(initEl) * Math.cos(initAz),
    )
    const initRep = coverageRing.commitObservation(
      initEye,
      new THREE.Vector3(0, 0.22, 0),
      propsRef.current.cameraFov,
      exhibitRig.root,
      occlusionGroup,
      '初始视角',
    )
    propsRef.current.onVoxelReport?.(initRep)

    const raycaster = new THREE.Raycaster()
    const pointerNdc = new THREE.Vector2()
    let pointerDownPos = { x: 0, y: 0 }

    const renderRulerVisuals = (rt: NonNullable<typeof runtimeRef.current>) => {
      disposeObjects(rt.rulerGroup)
      rt.rulerGroup.clear()
      const pts = rt.rulerPoints
      if (pts.length === 0) return

      pts.forEach((pt, i) => {
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.014, 16, 16),
          new THREE.MeshBasicMaterial({ color: i === 0 ? 0xe66a35 : 0x2b8ae2 }),
        )
        dot.position.copy(pt)
        rt.rulerGroup.add(dot)

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.02, 0.026, 28),
          new THREE.MeshBasicMaterial({ color: i === 0 ? 0xe66a35 : 0x2b8ae2, side: THREE.DoubleSide }),
        )
        ring.rotation.x = -Math.PI / 2
        ring.position.set(pt.x, pt.y + 0.004, pt.z)
        rt.rulerGroup.add(ring)
      })

      if (pts.length === 2) {
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([pts[0], pts[1]]),
          new THREE.LineBasicMaterial({ color: 0x0f9d8a }),
        )
        rt.rulerGroup.add(line)

        pts.forEach((pt) => {
          const drop = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([pt, new THREE.Vector3(pt.x, 0.004, pt.z)]),
            new THREE.LineDashedMaterial({ color: 0x2b8ae2, dashSize: 0.015, gapSize: 0.012, transparent: true, opacity: 0.55 }),
          )
          drop.computeLineDistances()
          rt.rulerGroup.add(drop)
        })
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      const rt = runtimeRef.current
      if (!rt) return
      if (propsRef.current.rulerActive) {
        renderer.domElement.style.cursor = 'crosshair'
        return
      }
      if (rt.nbvPickables.length === 0) {
        renderer.domElement.style.cursor = 'grab'
        return
      }
      const rect = renderer.domElement.getBoundingClientRect()
      pointerNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      )
      const cam = propsRef.current.cameraView === 'eye' ? rt.eyeCamera : rt.studioCamera
      raycaster.setFromCamera(pointerNdc, cam)
      const hits = raycaster.intersectObjects(rt.nbvPickables, false)
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab'
    }

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY }
    }

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y)
      if (moved > 6) return
      const rt = runtimeRef.current
      if (!rt) return
      const rect = renderer.domElement.getBoundingClientRect()
      pointerNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      )
      const cam = propsRef.current.cameraView === 'eye' ? rt.eyeCamera : rt.studioCamera
      raycaster.setFromCamera(pointerNdc, cam)

      if (propsRef.current.rulerActive) {
        const targets: THREE.Object3D[] = [rt.exhibitRig.root, rt.occlusionGroup, rt.floorRig.floorDisc]
        const hits = raycaster.intersectObjects(targets, true).filter((h) => !rt.coverageRing.root.children.includes(h.object))
        if (hits.length > 0) {
          const hitPt = hits[0].point.clone()
          if (rt.rulerPoints.length >= 2) {
            rt.rulerPoints = [hitPt]
          } else {
            rt.rulerPoints.push(hitPt)
          }
          renderRulerVisuals(rt)
          if (rt.rulerPoints.length === 2) {
            const [a, b] = rt.rulerPoints
            rt.rulerCounter += 1
            propsRef.current.onRulerMeasurement?.({
              id: rt.rulerCounter,
              distanceMm: Math.round(a.distanceTo(b) * 10000) / 10,
              dxMm: Math.round(Math.abs(b.x - a.x) * 10000) / 10,
              dyMm: Math.round(Math.abs(b.y - a.y) * 10000) / 10,
              dzMm: Math.round(Math.abs(b.z - a.z) * 10000) / 10,
              pointA: [Math.round(a.x * 1000), Math.round(a.y * 1000), Math.round(a.z * 1000)],
              pointB: [Math.round(b.x * 1000), Math.round(b.y * 1000), Math.round(b.z * 1000)],
            })
          }
        }
        return
      }

      if (rt.nbvPickables.length === 0) return
      const hits = raycaster.intersectObjects(rt.nbvPickables, false)
      if (hits.length > 0) {
        const idx = hits[0].object.userData.nbvIndex
        if (typeof idx === 'number') {
          propsRef.current.onSelectNbvStep?.(idx)
        }
      }
    }

    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointerup', onPointerUp)

    let lastWidth = 0
    let lastHeight = 0
    const handleResize = () => {
      const width = Math.floor(host.clientWidth)
      const height = Math.floor(host.clientHeight)
      if (width <= 0 || height <= 0 || (width === lastWidth && height === lastHeight)) return
      lastWidth = width
      lastHeight = height
      studioCamera.aspect = width / height
      studioCamera.updateProjectionMatrix()
      eyeCamera.aspect = width / height
      eyeCamera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      bloomKit.sync()
    }
    const ro = new ResizeObserver(handleResize)
    ro.observe(host)
    handleResize()

    const smooth = {
      az: propsRef.current.simPose.azimuthDeg,
      el: propsRef.current.simPose.elevationDeg,
      dist: propsRef.current.simPose.distanceM,
      exhibitYaw: propsRef.current.simPose.exhibitYawDeg,
      cloudReveal: 0.15,
      flyT: 0,
    }
    const clock = new THREE.Clock()
    let rafId = 0
    let frameCount = 0
    let fpsAccum = 0
    let lastFps = 60
    let teleTimer = 0

    const animate = () => {
      rafId = requestAnimationFrame(animate)
      const dt = Math.min(clock.getDelta(), 0.05)
      const elapsed = clock.elapsedTime
      const p = propsRef.current
      const rt = runtimeRef.current
      if (!rt) return

      if (Math.abs(rt.eyeCamera.fov - p.cameraFov) > 0.1) {
        rt.eyeCamera.fov = p.cameraFov
        rt.eyeCamera.updateProjectionMatrix()
      }

      let azDelta = ((p.simPose.azimuthDeg - smooth.az + 540) % 360) - 180
      if (azDelta < -180) azDelta += 360
      smooth.az = (smooth.az + azDelta * (1 - Math.exp(-9 * dt)) + 360) % 360
      smooth.el = damp(smooth.el, p.simPose.elevationDeg, 9, dt)
      smooth.dist = damp(smooth.dist, p.simPose.distanceM, 9, dt)
      smooth.exhibitYaw = damp(smooth.exhibitYaw, p.simPose.exhibitYawDeg, 8, dt)

      rt.exhibitRig.root.position.set(p.simPose.exhibitX, 0, p.simPose.exhibitZ)
      rt.exhibitRig.root.rotation.y = THREE.MathUtils.degToRad(smooth.exhibitYaw)
      if (rt.activeCloud) {
        rt.cloudRevealRef.value = Math.min(1, rt.cloudRevealRef.value + dt * 0.95)
        rt.activeCloud.uniforms.uReveal.value = rt.cloudRevealRef.value
      }

      // Animate directional energy pulse bead along NBV volumetric spline tube
      if (rt.nbvCurveRef.curve && rt.nbvCurveRef.pulseBead) {
        const u = (elapsed * 0.24) % 1
        rt.nbvCurveRef.curve.getPointAt(u, rt.nbvCurveRef.pulseBead.position)
      }

      const azRad = THREE.MathUtils.degToRad(smooth.az)
      const elRad = THREE.MathUtils.degToRad(smooth.el)
      const targetWorld = new THREE.Vector3(p.simPose.exhibitX, 0.22, p.simPose.exhibitZ)
      const rHoriz = smooth.dist * Math.cos(elRad)
      const eyeY = Math.max(0.22, smooth.dist * Math.sin(elRad) + 0.16)
      const eyeWorld = new THREE.Vector3(
        p.simPose.exhibitX + rHoriz * Math.sin(azRad),
        eyeY,
        p.simPose.exhibitZ + rHoriz * Math.cos(azRad),
      )

      rt.eyeCamera.position.copy(eyeWorld)
      rt.eyeCamera.lookAt(targetWorld)

      const useCustom = Boolean(p.customRobotGlbUrl)
      rt.armRig.root.visible = !useCustom && p.carrier === 'arm'
      rt.armRig.cable.visible = !useCustom && p.carrier === 'arm'
      rt.roverRig.root.visible = !useCustom && p.carrier === 'rover'
      rt.customCarrierGroup.visible = useCustom

      rt.armRig.frustum.visible = p.showFrustum
      rt.roverRig.frustum.visible = p.showFrustum
      rt.floorRig.gridOverlay.visible = p.showGrid
      rt.nbvGroup.visible = p.showTrajectory
      rt.coverageRing.root.visible = p.showVoxels

      if (rt.scanPulseRef.value > 0) {
        rt.scanPulseRef.value = Math.max(0, rt.scanPulseRef.value - dt * 2.4)
        const pulseMat = (p.carrier === 'arm' ? rt.armRig.frustum.material : rt.roverRig.frustum.material) as THREE.LineBasicMaterial
        pulseMat.opacity = 0.65 + rt.scanPulseRef.value * 0.35
      }

      let joints: number[] = [0, 0, 0, 0, 0, 0]
      if (!useCustom && p.carrier === 'arm') {
        const baseRadius = smooth.dist + 0.34
        const baseWorld = new THREE.Vector3(
          p.simPose.exhibitX + baseRadius * Math.sin(azRad),
          0,
          p.simPose.exhibitZ + baseRadius * Math.cos(azRad),
        )
        joints = rt.armRig.solve(baseWorld, eyeWorld, targetWorld, dt, p.cameraFov)
      } else if (!useCustom && p.carrier === 'rover') {
        joints = rt.roverRig.update(eyeWorld, targetWorld, dt, elapsed, p.cameraFov)
      } else {
        rt.customCarrierGroup.position.set(eyeWorld.x, 0, eyeWorld.z)
        rt.customCarrierGroup.lookAt(targetWorld.x, 0, targetWorld.z)
      }

      rt.nbvGroup.children.forEach((child) => {
        if (child.userData.isActiveHalo) {
          child.rotation.z = elapsed * 1.6
          const s = 1 + Math.sin(elapsed * 4) * 0.12
          child.scale.setScalar(s)
        }
      })

      if (p.flythroughPlaying && p.cameraView === 'studio') {
        smooth.flyT = (smooth.flyT + dt * 0.085) % 1
        const angle = smooth.flyT * Math.PI * 2
        const rFly = 1.62 + Math.sin(angle * 2) * 0.24
        const yFly = 0.72 + Math.sin(angle * 1.5) * 0.36
        rt.studioCamera.position.set(
          p.simPose.exhibitX + Math.sin(angle) * rFly,
          Math.max(0.32, yFly),
          p.simPose.exhibitZ + Math.cos(angle) * rFly,
        )
        rt.studioCamera.lookAt(targetWorld)
        controls.enabled = false
      } else {
        controls.enabled = p.cameraView === 'studio'
        controls.update()
      }

      // 1) Secondary Picture-in-Picture pass
      frameCount++
      const pipCanvas = p.pipCanvasRef?.current
      if (p.pipVisible && pipCanvas && frameCount % 2 === 0) {
        const pipCtx = pipCanvas.getContext('2d')
        const dpr = renderer.getPixelRatio()
        const domW = renderer.domElement.width
        const domH = renderer.domElement.height
        const cssW = domW / dpr
        const cssH = domH / dpr
        if (pipCtx && cssW >= 120 && cssH >= 90) {
          const pipCssW = Math.min(Math.floor(cssW), 288)
          const pipCssH = Math.min(Math.floor(cssH), Math.round(pipCssW * 0.6))
          const physW = Math.max(1, Math.round(pipCssW * dpr))
          const physH = Math.max(1, Math.round(pipCssH * dpr))
          if (pipCanvas.width !== physW || pipCanvas.height !== physH) {
            pipCanvas.width = physW
            pipCanvas.height = physH
          }

          const secondaryCam = p.cameraView === 'studio' ? rt.eyeCamera : rt.studioCamera
          const prevAsp = secondaryCam.aspect
          secondaryCam.aspect = pipCssW / pipCssH
          secondaryCam.updateProjectionMatrix()

          const prevArmV = rt.armRig.root.visible
          const prevCableV = rt.armRig.cable.visible
          const prevRoverV = rt.roverRig.root.visible
          const prevCustomV = rt.customCarrierGroup.visible
          const prevNbvV = rt.nbvGroup.visible
          const prevCovV = rt.coverageRing.root.visible

          if (secondaryCam === rt.eyeCamera) {
            rt.armRig.root.visible = false
            rt.armRig.cable.visible = false
            rt.roverRig.root.visible = false
            rt.customCarrierGroup.visible = false
            rt.nbvGroup.visible = false
            rt.coverageRing.root.visible = false
          }

          renderer.setScissorTest(true)
          renderer.setViewport(0, 0, pipCssW, pipCssH)
          renderer.setScissor(0, 0, pipCssW, pipCssH)
          renderer.render(scene, secondaryCam)
          pipCtx.drawImage(renderer.domElement, 0, domH - physH, physW, physH, 0, 0, physW, physH)
          renderer.setScissorTest(false)
          renderer.setViewport(0, 0, cssW, cssH)

          secondaryCam.aspect = prevAsp
          secondaryCam.updateProjectionMatrix()
          rt.armRig.root.visible = prevArmV
          rt.armRig.cable.visible = prevCableV
          rt.roverRig.root.visible = prevRoverV
          rt.customCarrierGroup.visible = prevCustomV
          rt.nbvGroup.visible = prevNbvV
          rt.coverageRing.root.visible = prevCovV
        }
      }

      // 2) Main full-viewport render pass
      const mainCam = p.cameraView === 'eye' ? rt.eyeCamera : rt.studioCamera
      const stageCfg = LIGHTING_CONFIGS[p.lightingPreset] ?? LIGHTING_CONFIGS.twilight
      if (p.cameraView === 'eye') {
        const prevArmV = rt.armRig.root.visible
        const prevCableV = rt.armRig.cable.visible
        const prevRoverV = rt.roverRig.root.visible
        const prevCustomV = rt.customCarrierGroup.visible
        rt.armRig.root.visible = false
        rt.armRig.cable.visible = false
        rt.roverRig.root.visible = false
        rt.customCarrierGroup.visible = false
        renderer.render(scene, mainCam)
        rt.armRig.root.visible = prevArmV
        rt.armRig.cable.visible = prevCableV
        rt.roverRig.root.visible = prevRoverV
        rt.customCarrierGroup.visible = prevCustomV
      } else if (stageCfg.isLight) {
        // In daylight architectural studios (porcelain/nordic), render crisp direct tone-mapped PBR without bloom haze
        renderer.render(scene, mainCam)
      } else {
        rt.bloomKit.composer.render()
      }

      fpsAccum += dt
      teleTimer += dt
      if (teleTimer >= 0.12) {
        if (fpsAccum > 0) lastFps = Math.round(Math.min(120, Math.max(15, 1 / Math.max(dt, 0.008))))
        teleTimer = 0
        p.onTelemetry?.({
          azimuthDeg: smooth.az,
          elevationDeg: smooth.el,
          distanceM: smooth.dist,
          joints,
          fps: lastFps,
        })
      }
    }
    animate()

    return () => {
      cancelAnimationFrame(rafId)
      ro.disconnect()
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      controls.dispose()
      disposeObjects(scene)
      pmrem.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
      runtimeRef.current = null
    }
  }, [])

  // Cyclorama Stage & Lighting Preset Sync
  useEffect(() => {
    const rt = runtimeRef.current
    if (!rt) return
    const cfg = LIGHTING_CONFIGS[lightingPreset] ?? LIGHTING_CONFIGS.twilight
    rt.cyclorama.uniforms.uZenith.value.setHex(cfg.zenith)
    rt.cyclorama.uniforms.uHorizon.value.setHex(cfg.horizon)
    rt.cyclorama.uniforms.uFloor.value.setHex(cfg.floorColor)
    rt.scene.background = new THREE.Color(cfg.horizon)
    rt.scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity)
    rt.scene.environmentIntensity = cfg.envInt
    rt.renderer.toneMappingExposure = cfg.exposure
    rt.lights.key.color.setHex(cfg.key)
    rt.lights.key.intensity = cfg.keyInt
    rt.lights.rim.color.setHex(cfg.rim)
    rt.lights.rim.intensity = cfg.rimInt
    rt.lights.fill.color.setHex(cfg.hemiSky)
    rt.lights.fill.groundColor.setHex(cfg.hemiGround)
    rt.lights.fill.intensity = cfg.hemiInt
    rt.bloomKit.bloom.strength = cfg.bloomStrength
    rt.floorRig.syncTheme(cfg)
    rt.coverageRing.setLightTheme(cfg.isLight)

    // Harmonize frustum & point-cloud colors for light vs dark studio backdrops
    ;(rt.roverRig.frustum.material as THREE.LineBasicMaterial).color.setHex(cfg.isLight ? 0x1a68b8 : 0x8fd3ff)
    ;(rt.armRig.frustum.material as THREE.LineBasicMaterial).color.setHex(cfg.isLight ? 0xc9521e : 0xff7a3d)
    if (rt.activeCloud) {
      rt.activeCloud.uniforms.uIsLight.value = cfg.isLight ? 1.0 : 0.0
      rt.activeCloud.uniforms.uTint.value.setHex(cfg.isLight ? 0x0f6fd8 : 0x52d1ff)
    }
  }, [lightingPreset])

  // Dynamic Occlusion Obstacle Sync
  useEffect(() => {
    const rt = runtimeRef.current
    if (!rt) return
    disposeObjects(rt.occlusionGroup)
    rt.occlusionGroup.clear()
    const built = buildOcclusionObstacles(occlusionMode, rt.mats)
    rt.occlusionGroup.add(built)
  }, [occlusionMode])

  // Switchable Exhibit Specimen Sync (with cache, loading status, and safe fallback on error)
  useEffect(() => {
    const rt = runtimeRef.current
    if (!rt) return
    let cancelled = false

    const applyCloud = (data: CloudData) => {
      if (cancelled || !runtimeRef.current) return
      const cur = runtimeRef.current
      disposeObjects(cur.exhibitRig.cloudAnchor)
      cur.exhibitRig.cloudAnchor.clear()
      const isLight = (LIGHTING_CONFIGS[propsRef.current.lightingPreset] ?? LIGHTING_CONFIGS.twilight).isLight
      const cloud = buildStudioPointCloud(data, isLight)
      cur.cloudRevealRef.value = 0.18
      cloud.uniforms.uReveal.value = 0.18
      cur.exhibitRig.cloudAnchor.add(cloud.points)
      cur.activeCloud = cloud
      cur.exhibitRig.hardwareGroup.visible = false
      propsRef.current.onSpecimenStatus?.({ state: 'ready', preset: exhibitPreset, pointCount: data.count })
    }

    if (exhibitPreset === 'calibration') {
      disposeObjects(rt.exhibitRig.cloudAnchor)
      rt.exhibitRig.cloudAnchor.clear()
      rt.activeCloud = null
      rt.exhibitRig.hardwareGroup.visible = true
      propsRef.current.onSpecimenStatus?.({ state: 'ready', preset: 'calibration' })
      return
    }

    const url = EXHIBIT_URLS[exhibitPreset]
    const cached = cloudCache.get(url)
    if (cached) {
      applyCloud(cached)
      return
    }

    // Keep current exhibit visible while loading instead of showing an empty plinth
    propsRef.current.onSpecimenStatus?.({
      state: 'loading',
      preset: exhibitPreset,
      message: `正在加载点云资产 (${url})…`,
    })

    void loadPointCloud(url, 0.38, 42000).then((data) => {
      if (cancelled || !runtimeRef.current) return
      if (!data || data.count === 0) {
        // Restore hardware exhibit instead of leaving an empty plinth, and surface clear error
        runtimeRef.current.exhibitRig.hardwareGroup.visible = true
        propsRef.current.onSpecimenStatus?.({
          state: 'error',
          preset: exhibitPreset,
          message: `点云资源加载失败：${url}（请确认本地服务处于运行状态）`,
        })
        return
      }
      cloudCache.set(url, data)
      applyCloud(data)
    })

    return () => {
      cancelled = true
    }
  }, [exhibitPreset])

  // Optional External GLB Carrier
  useEffect(() => {
    const rt = runtimeRef.current
    if (!rt) return
    disposeObjects(rt.customCarrierGroup)
    rt.customCarrierGroup.clear()
    if (!customRobotGlbUrl) return

    let cancelled = false
    const loader = new GLTFLoader()
    loader.load(
      customRobotGlbUrl,
      (gltf) => {
        if (cancelled || !runtimeRef.current) return
        gltf.scene.scale.setScalar(0.35)
        gltf.scene.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = true
            o.receiveShadow = true
          }
        })
        runtimeRef.current.customCarrierGroup.add(gltf.scene)
      },
      undefined,
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [customRobotGlbUrl])

  // NBV Planned Trajectory: Volumetric 3D Spline Tube + Animated Pulse + Numbered Badges + Drop Stems
  useEffect(() => {
    const rt = runtimeRef.current
    if (!rt) return
    disposeObjects(rt.nbvGroup)
    rt.nbvGroup.clear()
    rt.nbvPickables = []
    rt.nbvCurveRef.curve = null
    rt.nbvCurveRef.pulseBead = null

    if (nbvSteps.length === 0) return

    const isLight = (LIGHTING_CONFIGS[lightingPreset] ?? LIGHTING_CONFIGS.twilight).isLight
    const colActive = isLight ? 0xe0521a : 0xff7a36
    const colIdle = isLight ? 0x1565c0 : 0x7fd2ff
    const targetPos = new THREE.Vector3(simPose.exhibitX, 0.22, simPose.exhibitZ)
    const pts: THREE.Vector3[] = []

    nbvSteps.forEach((step, idx) => {
      const p = step.chosen_pose
      const rad = THREE.MathUtils.degToRad(p.azimuth_deg)
      const pos = new THREE.Vector3(
        simPose.exhibitX + p.radius_m * Math.sin(rad),
        Math.max(0.22, p.height_m),
        simPose.exhibitZ + p.radius_m * Math.cos(rad),
      )
      pts.push(pos)
      const isCurrent = idx === activeNbvStepIndex

      // Crisp faceted station beacon
      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(isCurrent ? 0.032 : 0.022, 0),
        new THREE.MeshStandardMaterial({
          color: isCurrent ? colActive : colIdle,
          emissive: isCurrent ? colActive : colIdle,
          emissiveIntensity: isLight ? 0.35 : 0.85,
          roughness: 0.25,
          metalness: 0.4,
        }),
      )
      beacon.position.copy(pos)
      beacon.userData.nbvIndex = idx
      rt.nbvGroup.add(beacon)
      rt.nbvPickables.push(beacon)

      // Invisible enlarged hit-sphere for effortless click-to-fly
      const hitSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 10, 10),
        new THREE.MeshBasicMaterial({ visible: false }),
      )
      hitSphere.position.copy(pos)
      hitSphere.userData.nbvIndex = idx
      rt.nbvGroup.add(hitSphere)
      rt.nbvPickables.push(hitSphere)

      // Numbered billboard sprite badge (#01, #02, ...)
      const badge = makeWaypointBadgeSprite(step.step, isCurrent, isLight)
      badge.position.set(pos.x, pos.y + 0.078, pos.z)
      rt.nbvGroup.add(badge)

      // Vertical ground drop-stem + floor shadow pad so 3D elevation is immediately legible
      const dropLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([pos, new THREE.Vector3(pos.x, 0.006, pos.z)]),
        new THREE.LineDashedMaterial({
          color: isCurrent ? colActive : colIdle,
          dashSize: 0.018,
          gapSize: 0.014,
          transparent: true,
          opacity: isCurrent ? 0.82 : 0.38,
        }),
      )
      dropLine.computeLineDistances()
      rt.nbvGroup.add(dropLine)

      const floorPad = new THREE.Mesh(
        new THREE.RingGeometry(0.018, 0.03, 28),
        new THREE.MeshBasicMaterial({
          color: isCurrent ? colActive : colIdle,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: isCurrent ? 0.88 : 0.48,
        }),
      )
      floorPad.rotation.x = -Math.PI / 2
      floorPad.position.set(pos.x, 0.006, pos.z)
      rt.nbvGroup.add(floorPad)

      if (isCurrent) {
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.056, 0.0038, 10, 48),
          new THREE.MeshBasicMaterial({ color: colActive }),
        )
        halo.position.copy(pos)
        halo.lookAt(targetPos)
        halo.userData.isActiveHalo = true
        rt.nbvGroup.add(halo)
      }

      // Orientation camera frustum at every planned station
      const miniFr = frustum(0.085, 0.036, 0.026, isCurrent ? colActive : colIdle)
      miniFr.position.copy(pos)
      miniFr.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        targetPos.clone().sub(pos).normalize(),
      )
      ;(miniFr.material as THREE.LineBasicMaterial).opacity = isCurrent ? 0.92 : 0.52
      rt.nbvGroup.add(miniFr)
    })

    if (pts.length > 1) {
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.35)
      // Thick volumetric 3D spline tube (clearly visible in WebGL on Windows & bright cycloramas!)
      const tubeGeo = new THREE.TubeGeometry(curve, pts.length * 24, 0.0052, 10, false)
      const tubeMat = new THREE.MeshStandardMaterial({
        color: colIdle,
        emissive: colIdle,
        emissiveIntensity: isLight ? 0.25 : 0.65,
        roughness: 0.3,
        metalness: 0.2,
        transparent: true,
        opacity: isLight ? 0.82 : 0.85,
      })
      const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat)
      rt.nbvGroup.add(tubeMesh)

      // Animated luminous energy bead traveling along the planned NBV sequence
      const pulseBead = new THREE.Mesh(
        new THREE.SphereGeometry(0.015, 16, 16),
        new THREE.MeshBasicMaterial({ color: colActive }),
      )
      curve.getPointAt(0, pulseBead.position)
      rt.nbvGroup.add(pulseBead)
      rt.nbvCurveRef.curve = curve
      rt.nbvCurveRef.pulseBead = pulseBead
    }
  }, [nbvSteps, activeNbvStepIndex, simPose.exhibitX, simPose.exhibitZ, lightingPreset])

  // Filmstrip Hover ↔ 3D Ghost Camera Frustum Link
  useEffect(() => {
    const rt = runtimeRef.current
    if (!rt) return
    disposeObjects(rt.ghostGroup)
    rt.ghostGroup.clear()
    if (!hoveredAssetPose) return

    const isLight = (LIGHTING_CONFIGS[lightingPreset] ?? LIGHTING_CONFIGS.twilight).isLight
    const ghostCol = isLight ? 0x0f9d8a : 0xc8f169
    const az = THREE.MathUtils.degToRad(hoveredAssetPose.azimuthDeg)
    const el = THREE.MathUtils.degToRad(hoveredAssetPose.elevationDeg)
    const rHoriz = hoveredAssetPose.distanceM * Math.cos(el)
    const y = Math.max(0.22, hoveredAssetPose.distanceM * Math.sin(el) + 0.16)
    const pos = new THREE.Vector3(
      simPose.exhibitX + rHoriz * Math.sin(az),
      y,
      simPose.exhibitZ + rHoriz * Math.cos(az),
    )
    const target = new THREE.Vector3(simPose.exhibitX, 0.22, simPose.exhibitZ)

    const ghostFr = frustum(0.24, 0.095, 0.072, ghostCol)
    ghostFr.position.copy(pos)
    ghostFr.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), target.clone().sub(pos).normalize())
    rt.ghostGroup.add(ghostFr)

    const ray = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([pos, target]),
      new THREE.LineDashedMaterial({ color: ghostCol, dashSize: 0.02, gapSize: 0.015, transparent: true, opacity: 0.72 }),
    )
    ray.computeLineDistances()
    rt.ghostGroup.add(ray)

    const groundRing = new THREE.Mesh(
      new THREE.RingGeometry(0.032, 0.044, 32),
      new THREE.MeshBasicMaterial({ color: ghostCol, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
    )
    groundRing.rotation.x = -Math.PI / 2
    groundRing.position.set(pos.x, 0.006, pos.z)
    rt.ghostGroup.add(groundRing)
  }, [hoveredAssetPose, simPose.exhibitX, simPose.exhibitZ, lightingPreset])

  return (
    <div
      ref={containerRef}
      aria-label="双载体具身仿真三维视口"
      className="relative h-full w-full overflow-hidden"
    />
  )
})

export default VirtualCameraCanvas
