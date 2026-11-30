import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { NBVStep } from '../services/api/client'
import type { CarrierKind, SimPoseState } from '../stores/useStudioStore'
import { disposeObjects } from './resources'

export interface VirtualCameraHandle {
  capturePng: () => Promise<Blob | null>
  resetCamera: () => void
}

interface Props {
  carrier: CarrierKind
  simPose: SimPoseState
  nbvSteps?: NBVStep[]
  activeNbvStepIndex?: number
  customRobotGlbUrl?: string | null
}

function makeCalibrationMatTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#e2e8f0'
  ctx.fillRect(0, 0, 512, 512)
  const cells = 6
  const step = 512 / cells
  const rows = ['A', 'B', 'C', 'D', 'E', 'F']
  ctx.font = 'bold 18px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#cbd5e1'
      ctx.fillRect(c * step, r * step, step, step)
      ctx.fillStyle = '#475569'
      ctx.fillText(`${rows[r]}${c + 1}`, c * step + step / 2, r * step + step / 2)
    }
  }
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

function makeBadgeTexture(label: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#eab308'
  ctx.fillRect(0, 0, 256, 256)
  ctx.strokeStyle = '#1e293b'
  ctx.lineWidth = 14
  ctx.strokeRect(12, 12, 232, 232)
  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 124px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, 128, 134)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  return tex
}

function buildExhibitGroup(): Group {
  const group = new Group()
  const bodyMat = new MeshStandardMaterial({ color: '#0f766e', roughness: 0.45 })
  const accentMat = new MeshStandardMaterial({ color: '#f97316', roughness: 0.4 })
  const darkMat = new MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 })
  const badgeMat = new MeshStandardMaterial({
    map: makeBadgeTexture('07'),
    roughness: 0.35,
  })

  const base = new Mesh(new BoxGeometry(0.24, 0.22, 0.2), bodyMat)
  base.position.set(0, 0.11, 0)
  group.add(base)

  const head = new Mesh(new BoxGeometry(0.18, 0.14, 0.16), accentMat)
  head.position.set(0, 0.29, 0)
  group.add(head)

  const lens = new Mesh(new CylinderGeometry(0.04, 0.04, 0.04, 24), darkMat)
  lens.rotation.x = Math.PI / 2
  lens.position.set(0, 0.29, 0.095)
  group.add(lens)

  // Rear 07 marker on -Z face so multi-view & NBV back coverage can be inspected
  const badge = new Mesh(new PlaneGeometry(0.14, 0.14), badgeMat)
  badge.position.set(0, 0.11, -0.102)
  badge.rotation.y = Math.PI
  group.add(badge)

  const sideBlock = new Mesh(
    new BoxGeometry(0.1, 0.1, 0.1),
    new MeshStandardMaterial({ color: '#b91c1c', roughness: 0.5 }),
  )
  sideBlock.position.set(-0.24, 0.05, 0.08)
  group.add(sideBlock)

  const blueBlock = new Mesh(
    new BoxGeometry(0.09, 0.14, 0.09),
    new MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.45 }),
  )
  blueBlock.position.set(0.22, 0.07, -0.06)
  group.add(blueBlock)

  return group
}

function buildArmVisualCarrier(): { root: Group; eyeAnchor: Group } {
  const root = new Group()
  const metal = new MeshStandardMaterial({ color: '#334155', metalness: 0.45, roughness: 0.4 })
  const teal = new MeshStandardMaterial({ color: '#0d9488', metalness: 0.2, roughness: 0.4 })

  const base = new Mesh(new CylinderGeometry(0.07, 0.09, 0.06, 20), metal)
  base.position.y = 0.03
  root.add(base)

  const upper = new Mesh(new BoxGeometry(0.045, 0.22, 0.045), teal)
  upper.position.set(0, 0.16, 0)
  upper.rotation.z = 0.25
  root.add(upper)

  const forearm = new Mesh(new BoxGeometry(0.038, 0.2, 0.038), metal)
  forearm.position.set(0.05, 0.3, 0)
  forearm.rotation.z = -0.55
  root.add(forearm)

  const eyeAnchor = new Group()
  eyeAnchor.position.set(0.12, 0.38, 0)
  const camHead = new Mesh(
    new BoxGeometry(0.07, 0.05, 0.08),
    new MeshStandardMaterial({ color: '#0f172a', roughness: 0.3 }),
  )
  eyeAnchor.add(camHead)
  root.add(eyeAnchor)

  return { root, eyeAnchor }
}

function buildSnakeVisualCarrier(raised: boolean): { root: Group; eyeAnchor: Group } {
  const root = new Group()
  const segMat = new MeshStandardMaterial({ color: '#0f766e', roughness: 0.38 })
  const jointMat = new MeshStandardMaterial({ color: '#f59e0b', roughness: 0.35 })

  const segments = 5
  for (let i = 0; i < segments; i++) {
    const seg = new Mesh(new SphereGeometry(0.036 - i * 0.002, 16, 16), i % 2 === 0 ? segMat : jointMat)
    const rise = raised ? (i / (segments - 1)) * 0.18 : (i / (segments - 1)) * 0.03
    seg.position.set(Math.sin(i * 0.5) * 0.035, 0.04 + rise, -0.06 * i)
    root.add(seg)
  }

  const eyeAnchor = new Group()
  eyeAnchor.position.set(0, raised ? 0.24 : 0.08, 0.05)
  const head = new Mesh(
    new BoxGeometry(0.065, 0.045, 0.075),
    new MeshStandardMaterial({ color: '#0f172a', roughness: 0.3 }),
  )
  eyeAnchor.add(head)
  root.add(eyeAnchor)

  return { root, eyeAnchor }
}

const VirtualCameraCanvas = forwardRef<VirtualCameraHandle, Props>(function VirtualCameraCanvas(
  { carrier, simPose, nbvSteps = [], activeNbvStepIndex = 0, customRobotGlbUrl },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const stateRef = useRef<{
    renderer: WebGLRenderer
    scene: Scene
    studioCamera: PerspectiveCamera
    eyeCamera: PerspectiveCamera
    controls: OrbitControls
    exhibitGroup: Group
    carrierGroup: Group
    nbvGroup: Group
  } | null>(null)

  useImperativeHandle(ref, () => ({
    async capturePng(): Promise<Blob | null> {
      const st = stateRef.current
      if (!st) return null
      // Temporarily hide carrier & NBV overlays when snapping pure RGB from the eye-in-hand camera
      const prevCarrierVisible = st.carrierGroup.visible
      const prevNbvVisible = st.nbvGroup.visible
      st.carrierGroup.visible = false
      st.nbvGroup.visible = false
      st.renderer.render(st.scene, st.eyeCamera)
      const blob = await new Promise<Blob | null>((resolve) =>
        st.renderer.domElement.toBlob((b) => resolve(b), 'image/png'),
      )
      st.carrierGroup.visible = prevCarrierVisible
      st.nbvGroup.visible = prevNbvVisible
      st.renderer.render(st.scene, st.studioCamera)
      return blob
    },
    resetCamera() {
      const st = stateRef.current
      if (!st) return
      st.studioCamera.position.set(1.25, 0.95, 1.35)
      st.controls.target.set(0, 0.16, 0)
      st.controls.update()
      st.renderer.render(st.scene, st.studioCamera)
    },
  }))

  useEffect(() => {
    const host = containerRef.current
    if (!host) return

    let renderer: WebGLRenderer
    try {
      renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    } catch {
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    host.appendChild(renderer.domElement)

    const scene = new Scene()
    scene.background = new Color('#eef2f6')

    const studioCamera = new PerspectiveCamera(45, 1, 0.05, 30)
    studioCamera.position.set(1.25, 0.95, 1.35)

    const eyeCamera = new PerspectiveCamera(52, 4 / 3, 0.03, 15)

    const controls = new OrbitControls(studioCamera, renderer.domElement)
    controls.target.set(0, 0.16, 0)
    controls.enableDamping = true

    scene.add(new AmbientLight('#ffffff', 1.15))
    const dir = new DirectionalLight('#ffffff', 1.35)
    dir.position.set(2.2, 3.6, 2.5)
    scene.add(dir)

    const matMesh = new Mesh(
      new PlaneGeometry(1.6, 1.6),
      new MeshStandardMaterial({ map: makeCalibrationMatTexture(), roughness: 0.8 }),
    )
    matMesh.rotation.x = -Math.PI / 2
    scene.add(matMesh)

    const exhibitGroup = buildExhibitGroup()
    scene.add(exhibitGroup)

    const carrierGroup = new Group()
    scene.add(carrierGroup)

    const nbvGroup = new Group()
    scene.add(nbvGroup)

    stateRef.current = {
      renderer,
      scene,
      studioCamera,
      eyeCamera,
      controls,
      exhibitGroup,
      carrierGroup,
      nbvGroup,
    }

    const renderScene = () => {
      renderer.render(scene, studioCamera)
    }

    const handleResize = () => {
      const width = Math.max(host.clientWidth, 1)
      const height = Math.max(host.clientHeight, 1)
      studioCamera.aspect = width / height
      studioCamera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      renderScene()
    }

    const ro = new ResizeObserver(handleResize)
    ro.observe(host)
    controls.addEventListener('change', renderScene)
    handleResize()

    return () => {
      ro.disconnect()
      controls.removeEventListener('change', renderScene)
      controls.dispose()
      disposeObjects(scene)
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
      stateRef.current = null
    }
  }, [])

  // Sync exhibit layout, carrier pose, optional external GLTF model, and NBV trajectory markers
  useEffect(() => {
    const st = stateRef.current
    if (!st) return

    st.exhibitGroup.position.set(simPose.exhibitX, 0, simPose.exhibitZ)
    st.exhibitGroup.rotation.y = (simPose.exhibitYawDeg * Math.PI) / 180

    // Compute eye-in-hand camera position from azimuth, elevation, and distance
    const azRad = (simPose.azimuthDeg * Math.PI) / 180
    const elRad = (simPose.elevationDeg * Math.PI) / 180
    const rHoriz = simPose.distanceM * Math.cos(elRad)
    const eyeY = Math.max(0.12, simPose.distanceM * Math.sin(elRad) + 0.14)
    const eyeX = simPose.exhibitX + rHoriz * Math.sin(azRad)
    const eyeZ = simPose.exhibitZ + rHoriz * Math.cos(azRad)

    st.eyeCamera.position.set(eyeX, eyeY, eyeZ)
    st.eyeCamera.lookAt(simPose.exhibitX, 0.18, simPose.exhibitZ)

    // Rebuild carrier visual representation
    disposeObjects(st.carrierGroup)
    st.carrierGroup.clear()
    st.carrierGroup.position.set(eyeX, 0, eyeZ)
    st.carrierGroup.lookAt(simPose.exhibitX, 0, simPose.exhibitZ)

    if (customRobotGlbUrl) {
      const loader = new GLTFLoader()
      loader.load(
        customRobotGlbUrl,
        (gltf) => {
          st.carrierGroup.clear()
          gltf.scene.scale.setScalar(0.35)
          st.carrierGroup.add(gltf.scene)
          st.renderer.render(st.scene, st.studioCamera)
        },
        undefined,
        () => {
          const fallback =
            carrier === 'arm'
              ? buildArmVisualCarrier()
              : buildSnakeVisualCarrier(simPose.posture === 'raised' || simPose.elevationDeg >= 24)
          st.carrierGroup.add(fallback.root)
          st.renderer.render(st.scene, st.studioCamera)
        },
      )
    } else {
      const built =
        carrier === 'arm'
          ? buildArmVisualCarrier()
          : buildSnakeVisualCarrier(simPose.posture === 'raised' || simPose.elevationDeg >= 24)
      st.carrierGroup.add(built.root)
    }

    // Rebuild NBV trajectory waypoints
    disposeObjects(st.nbvGroup)
    st.nbvGroup.clear()
    if (nbvSteps.length > 0) {
      const pts: Vector3[] = []
      nbvSteps.forEach((step, idx) => {
        const p = step.chosen_pose
        const rad = (p.azimuth_deg * Math.PI) / 180
        const pos = new Vector3(
          simPose.exhibitX + p.radius_m * Math.sin(rad),
          p.height_m,
          simPose.exhibitZ + p.radius_m * Math.cos(rad),
        )
        pts.push(pos)
        const isCurrent = idx === activeNbvStepIndex
        const marker = new Mesh(
          new SphereGeometry(isCurrent ? 0.032 : 0.018, 12, 12),
          new MeshStandardMaterial({
            color: isCurrent ? '#f97316' : '#0d9488',
            emissive: isCurrent ? '#ea580c' : '#0f766e',
            emissiveIntensity: isCurrent ? 0.5 : 0.2,
          }),
        )
        marker.position.copy(pos)
        st.nbvGroup.add(marker)
      })
      if (pts.length > 1) {
        const lineGeom = new BufferGeometry().setFromPoints(pts)
        const line = new Line(
          lineGeom,
          new LineBasicMaterial({ color: '#0d9488', transparent: true, opacity: 0.75 }),
        )
        st.nbvGroup.add(line)
      }
    }

    st.renderer.render(st.scene, st.studioCamera)
  }, [carrier, simPose, nbvSteps, activeNbvStepIndex, customRobotGlbUrl])

  return (
    <div
      ref={containerRef}
      aria-label="双载体具身仿真三维视口"
      className="h-full min-h-[340px] w-full overflow-hidden bg-slate-100"
    />
  )
})

export default VirtualCameraCanvas
