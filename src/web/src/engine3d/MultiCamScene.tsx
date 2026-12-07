import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createStage, damp, floor, materials, prefersReducedMotion, studioLights } from './stage'
import { frustum, loadPointCloud, machined, thumbCamera, withBloom } from './parts'

export const RIG_COLORS = ['#8fd3ff', '#ff7a3d', '#c8f169']

interface Props {
  cloudUrl: string
  active: boolean[]
  /** 0 = colour-coded by contributing camera, 1 = fused true colour */
  fused: boolean
  className?: string
}

const CAMS = [
  { az: -140, h: 0.62, r: 1.25 },
  { az: -20, h: 0.78, r: 1.15 },
  { az: 95, h: 0.55, r: 1.3 },
]

function tripod(M: ReturnType<typeof materials>, h: number) {
  const g = new THREE.Group()
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    const leg = machined(0.006, 0.009, h, 0.002, M.graphite, 16)
    leg.position.set(Math.cos(a) * 0.09, h / 2 - 0.01, Math.sin(a) * 0.09)
    leg.rotation.set(Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18)
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 8), M.rubber)
    foot.position.set(Math.cos(a) * 0.17, 0.006, Math.sin(a) * 0.17)
    g.add(leg, foot)
  }
  const col = machined(0.012, 0.012, 0.12, 0.003, M.alu, 32)
  col.position.y = h + 0.02
  const head = machined(0.022, 0.018, 0.03, 0.006, M.graphite, 32)
  head.position.y = h + 0.09
  g.add(col, head)
  return g
}

/** Multi-view rig (as sketched): three calibrated cameras converge on one subject; the fused cloud shows each view's contribution. */
export function MultiCamScene({ cloudUrl, active, fused, className }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const state = useRef({ active, fused })
  state.current = { active, fused }

  useEffect(() => {
    const el = host.current
    if (!el) return
    const M = materials()
    const reduced = prefersReducedMotion()
    const target = new THREE.Vector3(0, 0.28, 0)
    const rigs: { group: THREE.Group; fr: THREE.LineSegments; rays: THREE.LineSegments; color: THREE.Color }[] = []
    CAMS.forEach((c, i) => {
      const color = new THREE.Color(RIG_COLORS[i])
      const a = THREE.MathUtils.degToRad(c.az)
      const p = new THREE.Vector3(Math.sin(a) * c.r, 0, Math.cos(a) * c.r)
      const group = new THREE.Group()
      group.position.copy(p)
      group.add(tripod(M, c.h))
      const head = new THREE.Group()
      head.position.y = c.h + 0.13
      const camWorld = p.clone().setY(c.h + 0.13)
      head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), target.clone().sub(camWorld).normalize())
      head.add(thumbCamera(M, 2.2))
      const fr = frustum(camWorld.distanceTo(target) * 0.92, 0.26, 0.2, color.getHex())
      fr.position.y = 0.05
      head.add(fr)
      group.add(head)
      // sight rays (dashed, animated)
      const rayPts: THREE.Vector3[] = []
      for (let k = 0; k < 18; k++) {
        const off = new THREE.Vector3((Math.random() - 0.5) * 0.3, Math.random() * 0.4 - 0.15, (Math.random() - 0.5) * 0.3)
        rayPts.push(camWorld.clone(), target.clone().add(off))
      }
      const rays = new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(rayPts),
        new THREE.LineDashedMaterial({ color, dashSize: 0.03, gapSize: 0.05, transparent: true, opacity: 0.35, depthWrite: false }),
      )
      rays.computeLineDistances()
      rigs.push({ group, fr, rays, color })
    })

    const uniforms = {
      uActive: { value: new THREE.Vector3(1, 1, 1) },
      uFused: { value: 0 },
      uT: { value: 0 },
      uSize: { value: 3.4 * Math.min(window.devicePixelRatio, 2) },
      uC0: { value: rigs[0].color }, uC1: { value: rigs[1].color }, uC2: { value: rigs[2].color },
    }
    const cloudGroup = new THREE.Group()
    cloudGroup.position.y = 0.08
    void loadPointCloud(cloudUrl, 0.5).then((d) => {
      if (!d) return
      const owner = new Float32Array(d.count)
      const dirs = CAMS.map((c) => { const a = THREE.MathUtils.degToRad(c.az); return new THREE.Vector2(Math.sin(a), Math.cos(a)) })
      for (let i = 0; i < d.count; i++) {
        const v = new THREE.Vector2(d.pos[i * 3], d.pos[i * 3 + 2]).normalize()
        let best = 0
        let bd = -2
        dirs.forEach((dd, k) => { const s = dd.dot(v) + (Math.random() - 0.5) * 0.35; if (s > bd) { bd = s; best = k } })
        owner[i] = best
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(d.pos, 3))
      geo.setAttribute('color', new THREE.BufferAttribute(d.col, 3))
      geo.setAttribute('aOwner', new THREE.BufferAttribute(owner, 1))
      const mat = new THREE.ShaderMaterial({
        uniforms, transparent: true, depthWrite: false,
        vertexShader: `attribute float aOwner; attribute vec3 color; uniform vec3 uActive; uniform float uFused; uniform float uT; uniform float uSize; uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; varying vec3 vC; varying float vA;
          void main(){ float on = aOwner<.5?uActive.x:(aOwner<1.5?uActive.y:uActive.z);
            vec3 rc = aOwner<.5?uC0:(aOwner<1.5?uC1:uC2);
            vec3 p = position; p.y += (1.-on)*(.15 + fract(sin(dot(position.xz,vec2(12.9,78.2)))*437.)*.2);
            vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv; gl_PointSize = uSize/(-mv.z);
            vC = mix(rc*1.1, color*1.2, uFused); vA = on; }`,
        fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 c=gl_PointCoord-.5; if(dot(c,c)>.25||vA<.02) discard; gl_FragColor=vec4(vC, vA); }`,
      })
      const pts = new THREE.Points(geo, mat)
      pts.frustumCulled = false
      cloudGroup.add(pts)
    })
    const disc = machined(0.32, 0.3, 0.04, 0.01, new THREE.MeshPhysicalMaterial({ color: 0x0c0d10, roughness: 0.2, clearcoat: 1 }))
    disc.position.y = 0.02

    let bloomKit: ReturnType<typeof withBloom> | null = null
    let controls: OrbitControls | null = null
    const stage = createStage(el, {
      fov: 30, studio: true, shadows: true,
      onFrame: (t, dt, s) => {
        if (!bloomKit) bloomKit = withBloom(s.renderer, s.scene, s.camera, 0.2)
        const { active: act, fused: fu } = state.current
        const u = uniforms.uActive.value
        u.x = damp(u.x, act[0] ? 1 : 0, 6, dt)
        u.y = damp(u.y, act[1] ? 1 : 0, 6, dt)
        u.z = damp(u.z, act[2] ? 1 : 0, 6, dt)
        uniforms.uFused.value = damp(uniforms.uFused.value, fu ? 1 : 0, 4, dt)
        rigs.forEach((r, i) => {
          const on = [u.x, u.y, u.z][i]
          ;(r.fr.material as THREE.LineBasicMaterial).opacity = 0.15 + on * 0.6
          const rm = r.rays.material as THREE.LineDashedMaterial
          rm.opacity = on * 0.4
          ;(rm as unknown as { dashOffset?: number }).dashOffset = -t * 0.3
        })
        controls?.update()
        bloomKit.sync()
        bloomKit.composer.render()
        return true
      },
    })
    stage.camera.position.set(1.9, 1.55, 2.45)
    controls = new OrbitControls(stage.camera, stage.renderer.domElement)
    controls.target.set(0, 0.34, 0)
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.minDistance = 1.2
    controls.maxDistance = 5.5
    controls.maxPolarAngle = Math.PI * 0.48
    controls.autoRotate = !reduced
    controls.autoRotateSpeed = 0.35
    controls.update()

    studioLights(stage.scene)
    stage.scene.background = new THREE.Color(0x07090e)
    stage.scene.fog = new THREE.Fog(0x07090e, 4.2, 9.5)
    stage.scene.add(floor(), disc, cloudGroup, ...rigs.flatMap((r) => [r.group, r.rays]))
    return () => { controls?.dispose(); bloomKit?.composer.dispose(); stage.dispose() }
  }, [cloudUrl])

  return <div ref={host} className={className ?? 'absolute inset-0'} />
}
