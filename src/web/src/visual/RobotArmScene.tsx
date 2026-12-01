import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createStage, damp, floor, materials, prefersReducedMotion, studioLights } from './stage'
import { boltCircle, frustum, jointDrum, loadPointCloud, machined, revealCloud, thumbCamera, withBloom } from './parts'

export interface ArmTelemetry {
  joints: number[]
  view: number
  total: number
  coverage: number
}

interface Props {
  cloudUrl: string
  /** called ~10×/s with live joint angles & capture progress */
  onTelemetry?: (t: ArmTelemetry) => void
  paused?: boolean
  className?: string
}

const H0 = 0.36 // shoulder height
const L1 = 0.46 // upper arm
const L2 = 0.4 // forearm
const L2E = L2 + 0.06 // forearm + roll module → pitch centre (j5)
const TOOL = 0.17 // j5 pitch centre → lens
const TARGET = new THREE.Vector3(0, 0.2, 0.6)
const VIEWS = 9

/** Next-best-view orbit around the exhibit: azimuth/elevation on a sphere, ordered like our planner output. */
function viewpoint(i: number) {
  const az = THREE.MathUtils.degToRad(-100 + (i / (VIEWS - 1)) * 200)
  const el = THREE.MathUtils.degToRad(18 + 22 * Math.sin(i * 1.3) ** 2)
  const r = 0.36
  // azimuth measured around TARGET; 0 = facing the robot base
  return new THREE.Vector3(Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r + 0.06, -Math.cos(az) * Math.cos(el) * r).add(TARGET)
}

/**
 * High-fidelity 6-axis collaborative arm, procedurally machined (lathed fillets, bolt circles,
 * status rings, dressed cable) and driven by analytic IK + spherical-wrist look-at so the
 * camera always aims at the exhibit while the point cloud accretes per capture.
 */
export function RobotArmScene({ cloudUrl, onTelemetry, paused, className }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const tele = useRef(onTelemetry)
  tele.current = onTelemetry
  const pausedRef = useRef(paused)
  pausedRef.current = paused

  useEffect(() => {
    const el = host.current
    if (!el) return
    const M = materials()
    const reduced = prefersReducedMotion()
    let bloomKit: ReturnType<typeof withBloom> | null = null

    // ── kinematic chain ──────────────────────────────────────────
    const root = new THREE.Group()
    const pedestal = machined(0.15, 0.12, 0.05, 0.012, M.graphite)
    pedestal.position.y = 0.025
    const plinth = machined(0.115, 0.105, 0.09, 0.02, M.anodized)
    plinth.position.y = 0.095
    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.0035, 8, 128), M.led)
    baseRing.rotation.x = Math.PI / 2
    baseRing.position.y = 0.052
    root.add(pedestal, plinth, baseRing, boltCircle(0.132, 12, 0.006, M.brushed, 0.052, 'y'))

    const j1 = new THREE.Group()
    j1.position.y = 0.14
    root.add(j1)
    const turret = machined(0.098, 0.088, 0.15, 0.03, M.anodized)
    turret.position.y = 0.075
    const turretCap = machined(0.09, 0.09, 0.012, 0.004, M.graphite)
    turretCap.position.y = 0.002
    j1.add(turret, turretCap)

    const j2 = new THREE.Group()
    j2.position.y = H0 - 0.14
    j1.add(j2)
    j2.add(jointDrum(0.085, 0.2, M, true))

    const upper = machined(0.062, 0.05, L1 - 0.1, 0.03, M.anodized)
    upper.position.y = L1 / 2
    const upperSleeve = machined(0.067, 0.067, 0.055, 0.012, M.graphite)
    upperSleeve.position.y = 0.095
    const upperBand = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.0032, 10, 64), M.ember)
    upperBand.rotation.x = Math.PI / 2
    upperBand.position.y = L1 * 0.56
    const upperSeam = machined(0.053, 0.053, 0.014, 0.004, M.graphite)
    upperSeam.position.y = L1 - 0.075
    j2.add(upper, upperSleeve, upperBand, upperSeam)

    const j3 = new THREE.Group()
    j3.position.y = L1
    j2.add(j3)
    j3.add(jointDrum(0.068, 0.16, M))
    const fore = machined(0.048, 0.04, L2 - 0.09, 0.024, M.anodized)
    fore.position.y = L2 / 2
    const foreSleeve = machined(0.053, 0.053, 0.044, 0.01, M.graphite)
    foreSleeve.position.y = 0.075
    const foreBand = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.0026, 10, 64), M.ember)
    foreBand.rotation.x = Math.PI / 2
    foreBand.position.y = L2 * 0.58
    j3.add(fore, foreSleeve, foreBand)

    const j4 = new THREE.Group() // wrist roll (about Y)
    j4.position.y = L2
    j3.add(j4)
    const wrist1 = machined(0.046, 0.046, 0.07, 0.016, M.anodized)
    wrist1.position.y = 0.0
    const wristRing = new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.0022, 8, 96), M.led)
    wristRing.rotation.x = Math.PI / 2
    wristRing.position.y = -0.03
    j4.add(wrist1, wristRing)

    const j5 = new THREE.Group() // wrist pitch (about X)
    j5.position.y = 0.06
    j4.add(j5)
    j5.add(jointDrum(0.042, 0.1, M, true))

    const j6 = new THREE.Group() // flange roll
    j6.position.y = 0.0
    j5.add(j6)
    const flange = machined(0.036, 0.032, 0.06, 0.012, M.anodized)
    flange.position.y = 0.06
    const tool = machined(0.03, 0.03, 0.012, 0.004, M.alu)
    tool.position.y = 0.095
    j6.add(flange, tool, boltCircle(0.022, 6, 0.0032, M.brushed, 0.101, 'y'))
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.03), M.graphite)
    bracket.position.y = 0.106
    j6.add(bracket)
    const cam = thumbCamera(M, 1.25)
    cam.position.set(0, 0.14, -0.006)
    j6.add(cam)
    const fr = frustum(0.32, 0.12, 0.09, 0xff7a3d)
    fr.position.y = 0.17
    j6.add(fr)
    const lensAnchor = new THREE.Object3D()
    lensAnchor.position.y = 0.17
    j6.add(lensAnchor)

    // ── exhibit: pedestal + accreting point cloud ───────────────
    const exhibit = new THREE.Group()
    exhibit.position.set(TARGET.x, 0, TARGET.z)
    const stand = machined(0.16, 0.14, 0.12, 0.012, M.graphite)
    stand.position.y = 0.06
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.004, 96), new THREE.MeshPhysicalMaterial({ color: 0x0b0c0e, roughness: 0.15, metalness: 0.2, clearcoat: 1 }))
    top.position.y = 0.122
    top.receiveShadow = true
    exhibit.add(stand, top)
    let cloud: ReturnType<typeof revealCloud> | null = null
    void loadPointCloud(cloudUrl, 0.26).then((d) => {
      if (!d) return
      // each point is "seen" by the viewpoint whose azimuth faces it — reveal order follows NBV order
      const th = new Float32Array(d.count)
      for (let i = 0; i < d.count; i++) {
        const az = Math.atan2(d.pos[i * 3], -d.pos[i * 3 + 2])
        const k = THREE.MathUtils.clamp((THREE.MathUtils.radToDeg(az) + 110) / 220, 0, 1)
        th[i] = k * 0.92 + Math.random() * 0.08
      }
      cloud = revealCloud(d, th, 2.7)
      cloud.uniforms.uReveal.value = 0.42
      cloud.points.position.y = 0.126
      exhibit.add(cloud.points)
    })

    // ghost frustums left at each captured station
    const ghosts = new THREE.Group()
    const ghostList: THREE.LineSegments[] = []
    for (let i = 0; i < VIEWS; i++) {
      const p = viewpoint(i)
      const g = frustum(0.06, 0.03, 0.022, 0x8fd3ff)
      g.position.copy(p)
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), TARGET.clone().sub(p).normalize())
      ;(g.material as THREE.LineBasicMaterial).opacity = 0
      ghosts.add(g)
      ghostList.push(g)
    }
    const pathGeo = new THREE.BufferGeometry().setFromPoints(
      new THREE.CatmullRomCurve3(Array.from({ length: VIEWS }, (_, i) => viewpoint(i))).getPoints(160),
    )
    const path = new THREE.Line(pathGeo, new THREE.LineDashedMaterial({ color: 0x8fd3ff, dashSize: 0.012, gapSize: 0.01, transparent: true, opacity: 0.45 }))
    path.computeLineDistances()

    // ── dressed cable: rebuilt along the chain ───────────────────
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6, metalness: 0.1 })
    let cable = new THREE.Mesh(new THREE.BufferGeometry(), cableMat)
    cable.castShadow = true
    const anchors = [
      { obj: root, p: new THREE.Vector3(0, 0.1, -0.11) },
      { obj: j1, p: new THREE.Vector3(-0.12, 0.2, -0.04) },
      { obj: j2, p: new THREE.Vector3(-0.13, 0.12, -0.04) },
      { obj: j2, p: new THREE.Vector3(-0.1, L1 - 0.06, -0.03) },
      { obj: j3, p: new THREE.Vector3(-0.1, 0.08, -0.03) },
      { obj: j3, p: new THREE.Vector3(-0.06, L2 - 0.05, -0.02) },
    ]
    const tmp = new THREE.Vector3()
    const rebuildCable = () => {
      const pts = anchors.map((a) => a.obj.localToWorld(tmp.copy(a.p)).clone())
      cable.geometry.dispose()
      cable.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4), 80, 0.0075, 10)
    }

    // ── IK ───────────────────────────────────────────────────────
    const pose = { j1: 0, j2: 0, j3: 0, j4: 0, j5: 0, j6: 0 }
    const solve = (lens: THREE.Vector3, dt: number) => {
      const dir = TARGET.clone().sub(lens).normalize()
      const w = lens.clone().addScaledVector(dir, -TOOL)
      const q1 = Math.atan2(w.x, w.z)
      const r = Math.hypot(w.x, w.z)
      const z = w.y - H0
      const D = THREE.MathUtils.clamp((r * r + z * z - L1 * L1 - L2E * L2E) / (2 * L1 * L2E), -1, 1)
      const q3 = Math.acos(D)
      const q2 = Math.atan2(r, z) - Math.atan2(L2E * Math.sin(q3), L1 + L2E * Math.cos(q3))
      const k = dt > 0 ? 9 : 1e6
      pose.j1 = damp(pose.j1, q1, k, dt || 1)
      pose.j2 = damp(pose.j2, q2, k, dt || 1)
      pose.j3 = damp(pose.j3, q3, k, dt || 1)
      j1.rotation.y = pose.j1
      j2.rotation.x = pose.j2
      j3.rotation.x = pose.j3
      j4.rotation.y = 0
      j5.rotation.x = 0
      j4.updateMatrixWorld(true)
      // spherical wrist: express aim direction in j4's parent frame and solve roll/pitch
      const local = j4.parent!.worldToLocal(j4.getWorldPosition(new THREE.Vector3()).add(dir)).sub(j4.position).normalize()
      const a = Math.atan2(local.x, local.z)
      const b = Math.acos(THREE.MathUtils.clamp(local.y, -1, 1))
      pose.j4 = damp(pose.j4, a, k, dt || 1)
      pose.j5 = damp(pose.j5, b, k, dt || 1)
      j4.rotation.y = pose.j4
      j5.rotation.x = pose.j5
      j6.rotation.y = -pose.j4 * 0.5
    }

    // ── scene assembly ───────────────────────────────────────────
    let clock = 0
    let frame = 0
    let controls: OrbitControls | null = null
    const stage = createStage(el, {
      fov: 30,
      studio: true,
      shadows: true,
      onFrame: (_t, dt, s) => {
        if (!bloomKit) { bloomKit = withBloom(s.renderer, s.scene, s.camera, 0.2) }
        const speed = pausedRef.current || reduced ? 0 : 1
        clock += dt * speed
        const seg = 2.6 // seconds per view (1.6 travel + 1.0 dwell)
        const cycle = VIEWS * seg + 2.4
        const ct = clock % cycle
        const idx = Math.min(Math.floor(ct / seg), VIEWS - 1)
        const local = ct - idx * seg
        const travel = Math.min(local / 1.6, 1)
        const e = travel * travel * (3 - 2 * travel)
        const from = viewpoint(Math.max(idx - 1, 0))
        const to = viewpoint(idx)
        const lens = ct > VIEWS * seg ? viewpoint(VIEWS - 1).lerp(viewpoint(0), Math.min((ct - VIEWS * seg) / 2.4, 1)) : from.clone().lerp(to, idx === 0 ? 1 : e)
        // lift the arc between views so the camera sweeps, not slides
        lens.y += Math.sin(e * Math.PI) * 0.05
        solve(lens, dt)

        const dwelling = local > 1.6 && ct < VIEWS * seg
        const flash = dwelling ? Math.max(0, 1 - (local - 1.6) * 3) : 0
        ;(fr.material as THREE.LineBasicMaterial).opacity = 0.25 + flash * 0.75
        const progress = ct >= VIEWS * seg ? 1 : (idx + (dwelling ? Math.min((local - 1.6) / 0.6, 1) : 0)) / VIEWS
        const displayReveal = ct < 0.1 ? 0.18 : Math.max(0.18, progress)
        if (cloud) cloud.uniforms.uReveal.value = damp(cloud.uniforms.uReveal.value, displayReveal, ct < 0.3 ? 12 : 4, dt)
        ghostList.forEach((g, i) => {
          const m = g.material as THREE.LineBasicMaterial
          const seen = i < idx || (i === idx && dwelling) || ct >= VIEWS * seg
          m.opacity = damp(m.opacity, seen ? 0.85 : 0, 6, dt)
        })
        baseRing.material = flash > 0.5 ? M.ledEmber : M.led

        frame++
        if (frame % 2 === 0) rebuildCable()
        if (frame % 6 === 0) {
          tele.current?.({
            joints: [pose.j1, pose.j2, pose.j3, pose.j4, pose.j5, pose.j6].map((v) => THREE.MathUtils.radToDeg(v)),
            view: Math.min(idx + (dwelling ? 1 : 0), VIEWS),
            total: VIEWS,
            coverage: progress,
          })
        }

        controls?.update()
        bloomKit.sync()
        bloomKit.composer.render()
        return true
      },
    })
    stage.camera.position.set(1.65, 0.96, 1.85)
    controls = new OrbitControls(stage.camera, stage.renderer.domElement)
    controls.target.set(0, 0.34, 0.32)
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.minDistance = 0.9
    controls.maxDistance = 4.2
    controls.maxPolarAngle = Math.PI * 0.48
    controls.autoRotate = !reduced
    controls.autoRotateSpeed = 0.35
    controls.update()

    studioLights(stage.scene)
    stage.scene.background = new THREE.Color(0x07090e)
    stage.scene.fog = new THREE.Fog(0x07090e, 3.6, 8)
    const spot = new THREE.SpotLight(0xffe9d2, 2.6, 3.2, 0.36, 0.65)
    spot.position.set(0.15, 1.9, 0.72)
    spot.target.position.copy(TARGET)
    stage.scene.add(spot, spot.target)
    stage.scene.add(floor(), root, exhibit, ghosts, path, cable)
    solve(viewpoint(0), 0)
    root.updateMatrixWorld(true)
    rebuildCable()

    return () => {
      controls?.dispose()
      bloomKit?.composer.dispose()
      stage.dispose()
    }
  }, [cloudUrl])

  return <div ref={host} className={className ?? 'absolute inset-0'} />
}
