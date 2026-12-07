import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { createStage, damp, floor, materials, prefersReducedMotion, studioLights } from './stage'
import { loadPointCloud, machined, revealCloud, thumbCamera, withBloom } from './parts'

export interface RoverTelemetry { station: number; total: number; heading: number; speed: number; coverage: number }

interface Props {
  cloudUrl: string
  onTelemetry?: (t: RoverTelemetry) => void
  className?: string
}

const STATIONS = 8
const RADIUS = 0.95

/** Two-wheel self-balancing STM32 rover with a mast-mounted thumb camera taking panoramic captures. */
function buildRover(M: ReturnType<typeof materials>) {
  const rover = new THREE.Group()
  const body = new THREE.Group() // pitches for balance
  rover.add(body)
  const acrylic = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0.85, roughness: 0.08, thickness: 0.006, ior: 1.49, clearcoat: 1 })
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 1, roughness: 0.3 })
  const chip = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.4, metalness: 0.3 })
  const oled = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7fe7ff).multiplyScalar(1.8) })
  const redPcb = new THREE.MeshStandardMaterial({ color: 0xb3121b, roughness: 0.5 })
  const bluePcb = new THREE.MeshStandardMaterial({ color: 0x0f3d8c, roughness: 0.5 })

  const wheels: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const w = new THREE.Group()
    w.position.set(side * 0.105, 0.068, 0)
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.018, 24, 96), M.rubber)
    tire.rotation.y = Math.PI / 2
    tire.castShadow = true
    w.add(tire)
    const tread = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.006, 0.01), M.rubber, 36)
    const m = new THREE.Matrix4()
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2
      m.makeRotationX(a).setPosition(0, Math.cos(a) * 0.069, Math.sin(a) * 0.069)
      tread.setMatrixAt(i, m)
    }
    w.add(tread)
    const rim = machined(0.042, 0.042, 0.022, 0.006, M.alu)
    rim.rotation.z = Math.PI / 2
    w.add(rim)
    for (let i = 0; i < 5; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.07, 0.008), M.graphite)
      spoke.rotation.x = (i / 5) * Math.PI
      spoke.position.x = side * 0.004
      w.add(spoke)
    }
    const hub = machined(0.012, 0.012, 0.03, 0.004, M.ember)
    hub.rotation.z = Math.PI / 2
    w.add(hub)
    rover.add(w)
    wheels.push(w)
    const motor = machined(0.021, 0.021, 0.07, 0.006, M.brushed)
    motor.rotation.z = Math.PI / 2
    motor.position.set(side * 0.055, 0.068, 0)
    body.add(motor)
  }

  const plateGeo = new RoundedBoxGeometry(0.17, 0.004, 0.11, 2, 0.01)
  ;[0.045, 0.115, 0.185].forEach((y) => {
    const p = new THREE.Mesh(plateGeo, acrylic)
    p.position.y = y
    body.add(p)
  })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const so = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.14, 6), brass)
    so.position.set(sx * 0.074, 0.115, sz * 0.045)
    body.add(so)
  }
  // lower deck: battery
  const batt = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.03, 0.06, 3, 0.006), M.graphite)
  batt.position.y = 0.064
  const label = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.0305, 0.0605), M.ember)
  label.position.set(0.02, 0.064, 0)
  body.add(batt, label)
  // mid deck: main STM32 board + IMU
  const pcb = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.004, 0.09, 1, 0.002), M.pcb)
  pcb.position.y = 0.121
  body.add(pcb)
  const mcu = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.006, 0.022), bluePcb)
  mcu.position.set(-0.02, 0.126, 0.01)
  const ic = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.003, 0.014), chip)
  ic.position.set(-0.02, 0.13, 0.01)
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 0.02), chip)
  screen.position.set(0.035, 0.126, 0.02)
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.024, 0.014), oled)
  glow.rotation.x = -Math.PI / 2
  glow.position.set(0.035, 0.1285, 0.02)
  body.add(mcu, ic, screen, glow)
  // top deck: driver + red sensor module
  const drv = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 0.03), redPcb)
  drv.position.set(0.04, 0.193, -0.02)
  const hc = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.02, 0.008), bluePcb)
  hc.position.set(0, 0.2, 0.05)
  for (const sx of [-1, 1]) {
    const eye = machined(0.008, 0.008, 0.012, 0.002, M.brushed)
    eye.rotation.x = Math.PI / 2
    eye.position.set(sx * 0.012, 0.2, 0.058)
    body.add(eye)
  }
  body.add(drv, hc)

  // mast + panoramic thumb camera
  const mast = machined(0.006, 0.006, 0.18, 0.002, M.alu)
  mast.position.set(0, 0.28, -0.02)
  const clamp = machined(0.012, 0.012, 0.016, 0.003, M.graphite)
  clamp.position.set(0, 0.195, -0.02)
  body.add(mast, clamp)
  const camMount = new THREE.Group()
  camMount.position.set(0, 0.395, -0.02)
  const cam = thumbCamera(M, 1.6)
  cam.rotation.set(Math.PI / 2, 0, 0) // lens forward (+Z)
  camMount.add(cam)
  body.add(camMount)
  rover.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true })
  return { rover, body, wheels, camMount }
}

function panoSphere() {
  const g = new THREE.Group()
  const mat = new THREE.LineBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0, depthWrite: false })
  for (let i = 1; i < 6; i++) {
    const lat = -Math.PI / 2 + (i / 6) * Math.PI
    const c = new THREE.EllipseCurve(0, 0, Math.cos(lat), Math.cos(lat)).getPoints(64)
    const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(c.map((p) => new THREE.Vector3(p.x, Math.sin(lat), p.y))), mat)
    g.add(l)
  }
  for (let i = 0; i < 8; i++) {
    const c = new THREE.EllipseCurve(0, 0, 1, 1).getPoints(64)
    const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(c.map((p) => new THREE.Vector3(p.x, p.y, 0))), mat)
    l.rotation.y = (i / 8) * Math.PI
    g.add(l)
  }
  return { g, mat }
}

export function RoverScene({ cloudUrl, onTelemetry, className }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const tele = useRef(onTelemetry)
  tele.current = onTelemetry

  useEffect(() => {
    const el = host.current
    if (!el) return
    const M = materials()
    const reduced = prefersReducedMotion()
    const { rover, body, wheels, camMount } = buildRover(M)
    const pano = panoSphere()
    const markers = new THREE.Group()
    const markerMats: THREE.MeshBasicMaterial[] = []
    for (let i = 0; i < STATIONS; i++) {
      const a = (i / STATIONS) * Math.PI * 2
      const mm = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff7a3d).multiplyScalar(2), transparent: true, opacity: 0.15 })
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.035, 0.042, 48), mm)
      ring.rotation.x = -Math.PI / 2
      ring.position.set(Math.cos(a) * RADIUS, 0.002, Math.sin(a) * RADIUS)
      markers.add(ring)
      markerMats.push(mm)
    }
    const track = new THREE.Mesh(new THREE.RingGeometry(RADIUS - 0.002, RADIUS + 0.002, 256), new THREE.MeshBasicMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0.25 }))
    track.rotation.x = -Math.PI / 2
    track.position.y = 0.001

    const exhibit = new THREE.Group()
    let cloud: ReturnType<typeof revealCloud> | null = null
    void loadPointCloud(cloudUrl, 0.6).then((d) => {
      if (!d) return
      const th = new Float32Array(d.count)
      for (let i = 0; i < d.count; i++) {
        const a = (Math.atan2(d.pos[i * 3 + 2], d.pos[i * 3]) + Math.PI * 2) % (Math.PI * 2)
        th[i] = (a / (Math.PI * 2)) * 0.9 + Math.random() * 0.1
      }
      cloud = revealCloud(d, th, 3)
      exhibit.add(cloud.points)
    })
    const plinth = machined(0.34, 0.32, 0.03, 0.008, new THREE.MeshPhysicalMaterial({ color: 0x0c0d10, roughness: 0.2, clearcoat: 1 }))
    plinth.position.y = -0.016
    exhibit.add(plinth)
    exhibit.position.y = 0.03

    let bloomKit: ReturnType<typeof withBloom> | null = null
    let controls: OrbitControls | null = null
    let clock = 0
    let frame = 0
    let prevAngle = 0
    const stage = createStage(el, {
      fov: 32,
      studio: true,
      shadows: true,
      onFrame: (t, dt, s) => {
        if (!bloomKit) bloomKit = withBloom(s.renderer, s.scene, s.camera, 0.22)
        clock += reduced ? 0 : dt
        const seg = 2.2 // drive 1.4s, capture 0.8s
        const cycle = STATIONS * seg
        const ct = clock % cycle
        const idx = Math.floor(ct / seg)
        const local = ct - idx * seg
        const driving = local < 1.4
        const k = driving ? local / 1.4 : 1
        const e = k * k * (3 - 2 * k)
        const angle = ((idx + e) / STATIONS) * Math.PI * 2
        const pos = new THREE.Vector3(Math.cos(angle) * RADIUS, 0, Math.sin(angle) * RADIUS)
        rover.position.copy(pos)
        // camera faces the exhibit; rover heading tangent to the circle
        rover.rotation.y = -angle
        const vel = (angle - prevAngle + Math.PI * 4) % (Math.PI * 2)
        prevAngle = angle
        const speed = (vel * RADIUS) / Math.max(dt, 1e-3)
        wheels.forEach((w) => { w.rotation.x += (speed * dt) / 0.07 })
        const lean = driving ? Math.sin(k * Math.PI) * 0.14 : Math.sin(t * 9) * 0.012
        body.rotation.x = damp(body.rotation.x, lean, 8, dt)
        camMount.rotation.y = -Math.PI / 2 // look inward at the exhibit
        // panoramic capture pulse
        const cap = driving ? 0 : (local - 1.4) / 0.8
        const camWorld = camMount.getWorldPosition(new THREE.Vector3())
        pano.g.position.copy(camWorld)
        pano.g.scale.setScalar(0.05 + cap * 0.55)
        pano.mat.opacity = driving ? 0 : (1 - cap) * 0.9
        markerMats.forEach((m, i) => { m.opacity = damp(m.opacity, i < idx || (i === idx && !driving) ? 0.95 : 0.12, 5, dt) })
        const coverage = (idx + (driving ? 0 : Math.min(cap * 1.5, 1))) / STATIONS
        if (cloud) cloud.uniforms.uReveal.value = damp(cloud.uniforms.uReveal.value, Math.max(0.22, coverage), ct < 0.3 ? 12 : 3, dt)
        if (++frame % 6 === 0) tele.current?.({ station: Math.min(idx + (driving ? 0 : 1), STATIONS), total: STATIONS, heading: (THREE.MathUtils.radToDeg(angle) + 90) % 360, speed: driving ? speed : 0, coverage })

        controls?.update()
        bloomKit.sync()
        bloomKit.composer.render()
        return true
      },
    })
    stage.camera.position.set(1.6, 1.35, 2.05)
    controls = new OrbitControls(stage.camera, stage.renderer.domElement)
    controls.target.set(0, 0.18, 0)
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.minDistance = 1.0
    controls.maxDistance = 4.8
    controls.maxPolarAngle = Math.PI * 0.48
    controls.autoRotate = !reduced
    controls.autoRotateSpeed = 0.3
    controls.update()

    studioLights(stage.scene)
    stage.scene.background = new THREE.Color(0x07090e)
    stage.scene.fog = new THREE.Fog(0x07090e, 3.8, 8.5)
    stage.scene.add(floor(), track, markers, exhibit, rover, pano.g)
    return () => { controls?.dispose(); bloomKit?.composer.dispose(); stage.dispose() }
  }, [cloudUrl])

  return <div ref={host} className={className ?? 'absolute inset-0'} />
}
