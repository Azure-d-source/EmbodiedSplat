import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { materials } from './stage'

type Mats = ReturnType<typeof materials>

/** Lathe a 2D profile (x = radius, y = height) with true fillets: the basis of every machined part. */
export function filletProfile(rBottom: number, rTop: number, h: number, fillet: number, seg = 6) {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -h / 2)]
  const arc = (cx: number, cy: number, a0: number, a1: number) => {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg
      pts.push(new THREE.Vector2(cx + Math.cos(a) * fillet, cy + Math.sin(a) * fillet))
    }
  }
  arc(rBottom - fillet, -h / 2 + fillet, -Math.PI / 2, 0)
  arc(rTop - fillet, h / 2 - fillet, 0, Math.PI / 2)
  pts.push(new THREE.Vector2(0, h / 2))
  return pts
}

export function machined(rBottom: number, rTop: number, h: number, fillet: number, mat: THREE.Material, radial = 72) {
  const geo = new THREE.LatheGeometry(filletProfile(rBottom, rTop, h, fillet), radial)
  geo.computeVertexNormals()
  const m = new THREE.Mesh(geo, mat)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

/** Horizontal joint module: anodized drum, graphite end caps, status light ring, bolt circle. */
export function jointDrum(r: number, len: number, M: Mats, accent = false) {
  const g = new THREE.Group()
  const drum = machined(r, r, len, r * 0.22, M.anodized)
  drum.rotation.z = Math.PI / 2
  g.add(drum)
  for (const side of [-1, 1]) {
    const cap = machined(r * 0.86, r * 0.86, r * 0.12, r * 0.05, M.graphite)
    cap.rotation.z = Math.PI / 2
    cap.position.x = side * (len / 2 + r * 0.03)
    g.add(cap)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.66, r * 0.022, 8, 96), side > 0 && accent ? M.ledEmber : M.led)
    ring.rotation.y = Math.PI / 2
    ring.position.x = side * (len / 2 + r * 0.095)
    g.add(ring)
    const hub = machined(r * 0.32, r * 0.32, r * 0.06, r * 0.02, M.alu)
    hub.rotation.z = Math.PI / 2
    hub.position.x = side * (len / 2 + r * 0.1)
    g.add(hub)
    g.add(boltCircle(r * 0.48, 8, r * 0.035, M.brushed, side * (len / 2 + r * 0.1), 'x'))
  }
  return g
}

export function boltCircle(radius: number, count: number, size: number, mat: THREE.Material, offset: number, axis: 'x' | 'y') {
  const geo = new THREE.CylinderGeometry(size, size, size * 0.8, 6)
  const inst = new THREE.InstancedMesh(geo, mat, count)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  if (axis === 'x') q.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2))
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    const p = axis === 'x'
      ? new THREE.Vector3(offset, Math.cos(a) * radius, Math.sin(a) * radius)
      : new THREE.Vector3(Math.cos(a) * radius, offset, Math.sin(a) * radius)
    m.compose(p, q, new THREE.Vector3(1, 1, 1))
    inst.setMatrixAt(i, m)
  }
  inst.castShadow = true
  return inst
}

/** SJCAM C100+ style thumb camera: rounded capsule body, glass dome, ember trim. Lens looks along +Y. */
export function thumbCamera(M: Mats, scale = 1) {
  const g = new THREE.Group()
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.05, 12, 48), M.graphite)
  body.rotation.x = Math.PI / 2
  body.castShadow = true
  g.add(body)
  const bezel = machined(0.017, 0.017, 0.008, 0.003, M.alu)
  bezel.position.y = 0.019
  bezel.position.z = 0.012
  g.add(bezel)
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.glass)
  lens.position.set(0, 0.023, 0.012)
  g.add(lens)
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0016, 8, 48), M.ledEmber)
  trim.rotation.x = Math.PI / 2
  trim.position.set(0, 0.0235, 0.012)
  g.add(trim)
  const btn = machined(0.006, 0.006, 0.004, 0.0015, M.alu)
  btn.position.set(0, 0.021, -0.022)
  g.add(btn)
  const rec = new THREE.Mesh(new THREE.SphereGeometry(0.0025, 12, 8), M.ledEmber)
  rec.position.set(0.012, 0.012, 0.03)
  g.add(rec)
  g.scale.setScalar(scale)
  return g
}

/** Wireframe capture frustum along +Y (camera forward). */
export function frustum(len: number, w: number, h: number, color: number) {
  const a = new THREE.Vector3(0, 0, 0)
  const c = [
    new THREE.Vector3(-w, len, -h), new THREE.Vector3(w, len, -h),
    new THREE.Vector3(w, len, h), new THREE.Vector3(-w, len, h),
  ]
  const pts: THREE.Vector3[] = []
  c.forEach((p, i) => { pts.push(a, p, p, c[(i + 1) % 4]) })
  const geo = new THREE.BufferGeometry().setFromPoints(pts)
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false })
  return new THREE.LineSegments(geo, mat)
}

export function withBloom(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, strength = 0.22) {
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), strength, 0.32, 1.65)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  const sync = () => {
    const s = renderer.getSize(new THREE.Vector2())
    composer.setPixelRatio(renderer.getPixelRatio())
    composer.setSize(s.x, s.y)
  }
  return { composer, sync, bloom }
}

export interface CloudData { pos: Float32Array; col: Float32Array; count: number }

function quantileBounds(arr: Float32Array, low = 0.04, high = 0.96): [number, number] {
  const copy = Float32Array.from(arr).sort()
  return [copy[Math.floor(copy.length * low)], copy[Math.floor(copy.length * high)]]
}

/** Load any GLB point cloud (or high-precision synthetic CAD benchmark), quantile-trimmed, base resting at y=0. */
export async function loadPointCloud(url: string, size: number, maxPoints = 36000): Promise<CloudData | null> {
  if (url === '__cad_turbine__') return buildCadExhibit(size, maxPoints)
  try {
    const gltf = await new GLTFLoader().loadAsync(url)
    let geo: THREE.BufferGeometry | null = null
    gltf.scene.updateMatrixWorld(true)
    gltf.scene.traverse((o) => {
      const g = (o as THREE.Points).geometry
      if (!geo && g?.attributes?.position) geo = g.clone().applyMatrix4(o.matrixWorld)
    })
    if (!geo) return null
    const g = geo as THREE.BufferGeometry
    const p = g.attributes.position
    const ca = g.attributes.color
    const total = p.count
    const step = Math.max(1, Math.floor(total / maxPoints))
    const sampleCount = Math.min(maxPoints, Math.ceil(total / step))
    const xs = new Float32Array(sampleCount)
    const ys = new Float32Array(sampleCount)
    const zs = new Float32Array(sampleCount)
    for (let k = 0; k < sampleCount; k++) {
      const i = Math.min(k * step, total - 1)
      xs[k] = p.getX(i)
      ys[k] = p.getY(i)
      zs[k] = p.getZ(i)
    }
    const [x0, x1] = quantileBounds(xs)
    const [y0, y1] = quantileBounds(ys)
    const [z0, z1] = quantileBounds(zs)
    const cx = (x0 + x1) * 0.5
    const cz = (z0 + z1) * 0.5
    const span = Math.max(x1 - x0, y1 - y0, z1 - z0, 1e-4)
    const s = size / span
    const pos = new Float32Array(sampleCount * 3)
    const col = new Float32Array(sampleCount * 3)
    let outIdx = 0
    for (let k = 0; k < sampleCount; k++) {
      const i = Math.min(k * step, total - 1)
      const x = (p.getX(i) - cx) * s
      const y = (p.getY(i) - y0) * s
      const z = (p.getZ(i) - cz) * s
      // drop extreme far-field outliers beyond 1.25× normalized radius
      if (Math.abs(x) > size * 0.9 || y < -size * 0.1 || y > size * 1.2 || Math.abs(z) > size * 0.9) continue
      pos[outIdx * 3] = x
      pos[outIdx * 3 + 1] = Math.max(0, y)
      pos[outIdx * 3 + 2] = z
      col[outIdx * 3] = ca ? ca.getX(i) : 0.82
      col[outIdx * 3 + 1] = ca ? ca.getY(i) : 0.82
      col[outIdx * 3 + 2] = ca ? ca.getZ(i) : 0.82
      outIdx++
    }
    return {
      pos: pos.subarray(0, outIdx * 3),
      col: col.subarray(0, outIdx * 3),
      count: outIdx,
    }
  } catch {
    return null
  }
}

/** High-precision multi-part CNC aerospace turbine + optical housing point cloud (for razor-sharp robotic scan demo). */
export function buildCadExhibit(size: number, count = 32000): CloudData {
  const pos = new Float32Array(count * 3)
  const col = new Float32Array(count * 3)
  let o = 0
  const push = (x: number, y: number, z: number, r: number, g: number, b: number) => {
    if (o >= count) return
    pos[o * 3] = x * size
    pos[o * 3 + 1] = y * size
    pos[o * 3 + 2] = z * size
    col[o * 3] = r; col[o * 3 + 1] = g; col[o * 3 + 2] = b
    o++
  }
  // 1. Machined base flange & bolt ring (cool steel)
  for (let i = 0; i < 7000; i++) {
    const a = Math.random() * Math.PI * 2
    const r = Math.random() < 0.55 ? 0.44 : Math.sqrt(Math.random()) * 0.44
    const y = Math.random() < 0.55 ? Math.random() * 0.14 : (Math.random() < 0.5 ? 0.005 : 0.14)
    push(Math.cos(a) * r, y, Math.sin(a) * r, 0.62, 0.72, 0.84)
  }
  // 2. Central hyperbolic stator & cooling fins (titanium + copper accents)
  for (let i = 0; i < 12000; i++) {
    const t = Math.random()
    const a = Math.random() * Math.PI * 2
    const fin = Math.abs(Math.sin(a * 12)) > 0.82 ? 0.055 : 0
    const rad = (0.28 - Math.sin(t * Math.PI) * 0.07 + fin) * (0.98 + Math.random() * 0.02)
    const y = 0.14 + t * 0.58
    const isAccent = Math.abs(t - 0.5) < 0.04
    push(Math.cos(a) * rad, y, Math.sin(a) * rad, isAccent ? 0.92 : 0.78, isAccent ? 0.64 : 0.82, isAccent ? 0.36 : 0.88)
  }
  // 3. Sculpted turbine blades (cyan-silver)
  for (let i = 0; i < 9000; i++) {
    const blade = Math.floor(Math.random() * 9)
    const u = Math.random()
    const v = Math.random()
    const a = (blade / 9) * Math.PI * 2 + u * 0.45
    const r = 0.12 + u * 0.32
    const y = 0.72 + v * 0.18 + Math.sin(u * Math.PI) * 0.05
    push(Math.cos(a) * r, y, Math.sin(a) * r, 0.52 + u * 0.35, 0.82, 0.96)
  }
  // 4. Precision optical dome cap (warm champagne gold)
  while (o < count) {
    const u = Math.random()
    const v = Math.random() * Math.PI * 2
    const phi = Math.acos(1 - u * 0.85)
    const r = 0.18
    push(Math.sin(phi) * Math.cos(v) * r, 0.78 + Math.cos(phi) * r, Math.sin(phi) * Math.sin(v) * r, 0.94, 0.76, 0.5)
  }
  return { pos, col, count: o }
}

/** Points that reveal progressively with a crisp scan-front edge and true RGB surface colors. */
export function revealCloud(data: CloudData, threshold: Float32Array, size = 3.2) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(data.pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(data.col, 3))
  geo.setAttribute('aTh', new THREE.BufferAttribute(threshold, 1))
  const uniforms = {
    uReveal: { value: 0.18 },
    uSize: { value: size * Math.min(window.devicePixelRatio, 2) },
    uTint: { value: new THREE.Color(0x52d1ff) },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute float aTh; attribute vec3 color; uniform float uReveal; uniform float uSize; uniform vec3 uTint; varying vec3 vC; varying float vA;
      void main(){
        float k = smoothstep(aTh - 0.035, aTh + 0.015, uReveal);
        float fresh = exp(-max(uReveal - aTh, 0.0) * 26.0) * k;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uSize * (1.0 + fresh * 1.35) / max(-mv.z, 0.25), 1.5, 9.0);
        vec3 baseCol = max(color * 1.18, vec3(0.14));
        vC = mix(baseCol, uTint, fresh * 0.78);
        vA = k * 0.94;
      }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ vec2 c=gl_PointCoord-.5; if(dot(c,c)>.25||vA<.02) discard; gl_FragColor=vec4(vC, vA); }`,
  })
  const pts = new THREE.Points(geo, mat)
  pts.frustumCulled = false
  return { points: pts, uniforms }
}
