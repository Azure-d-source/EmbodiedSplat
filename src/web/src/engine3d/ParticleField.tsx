import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { createStage, damp, prefersReducedMotion } from './stage'

const COUNT = 56000

const vert = /* glsl */ `
  attribute vec3 aCloud;
  attribute vec3 aRing;
  attribute vec3 aColor;
  attribute float aRand;
  attribute float aKind;

  uniform float uT;
  uniform float uCloud;
  uniform float uRing;
  uniform float uScatter;
  uniform float uBurst;
  uniform float uLightMode;
  uniform vec3 uMouse;
  uniform float uPx;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vDepth;
  varying float vLightMode;
  varying float vSpec;

  vec3 hash3(float n) {
    return fract(sin(vec3(n, n + 1.7, n + 3.1)) * 43758.5453) - 0.5;
  }

  void main() {
    vec3 p = mix(position, aCloud, uCloud);
    p = mix(p, aRing, uRing);

    float settle = max(uCloud, uRing);
    float radial = length(p.xz);

    // Subtle organic breathing + optical depth-scan ripple
    float wob = (1.0 - settle * 0.86) + uScatter * 0.85;
    float scanWave = sin(uT * 1.35 - radial * 2.45 + aRand * 0.6);
    p.y += scanWave * 0.032 * (1.0 - uCloud * 0.85);
    p += vec3(
      sin(uT * 0.52 + aRand * 40.0),
      cos(uT * 0.44 + aRand * 31.0),
      sin(uT * 0.38 + aRand * 17.0)
    ) * 0.036 * wob;

    // Tactile rotational swirl impulse when user switches formation
    float ang = uBurst * (1.15 + aRand * 1.35);
    float ca = cos(ang), sa = sin(ang);
    p.xz = mat2(ca, -sa, sa, ca) * p.xz;
    p += hash3(aRand * 991.0) * (uScatter * 2.9 + uBurst * 0.38);

    // Elevate slightly so lower editorial headline & console breathe cleanly
    p.y += 0.24;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);

    // Gentle spatial optical lens around pointer
    vec2 d = mv.xy / (-mv.z) - uMouse.xy;
    float f = exp(-dot(d, d) * 24.0) * uMouse.z;
    mv.xy += normalize(d + 1e-4) * f * 0.17 * (-mv.z) * 0.24;

    gl_Position = projectionMatrix * mv;

    // Depth factor for atmospheric perspective & depth-of-field realism (0 = near, 1 = far)
    float dist = max(-mv.z, 0.8);
    vDepth = clamp((dist - 2.35) / 3.9, 0.0, 1.0);

    // Crisp calibrated micro-splat sizing (slightly fuller in light mode for solid 3D presence)
    float baseSize = mix(1.35, 2.75, fract(aRand * 7.13));
    float modeBoost = mix(1.0, 1.18, uLightMode);
    float cloudDensity = mix(1.0, 1.14, uCloud * (1.0 - uRing));
    float heroNodes = mix(1.0, 1.35, step(0.86, aKind));
    gl_PointSize = clamp(
      baseSize * modeBoost * cloudDensity * heroNodes * uPx * (3.25 / dist) * (1.0 + f * 1.65 + uBurst * 0.48),
      1.6,
      14.0
    );

    // ── Dark-mode luminous palette (Observatory) ──
    vec3 dGold  = vec3(0.95, 0.72, 0.46);
    vec3 dIce   = vec3(0.52, 0.83, 1.00);
    vec3 dPearl = vec3(0.94, 0.93, 0.90);
    vec3 darkIdle = mix(dIce, dPearl, smoothstep(0.22, 0.86, aRand));
    darkIdle = mix(darkIdle, dGold, step(0.88, fract(aRand * 13.7)));
    vec3 darkCloud = clamp(aColor * 1.24 + 0.04, 0.0, 1.0);
    vec3 darkRing = mix(dIce, dGold, step(0.76, aKind));

    // ── Light mist-blue realistic architectural palette (Zero washout, rich depth) ──
    vec3 mDeep   = vec3(0.06, 0.19, 0.44);  // Prussian sapphire
    vec3 mCobalt = vec3(0.11, 0.37, 0.78);  // Optical cobalt
    vec3 mCerul  = vec3(0.05, 0.54, 0.78);  // Glacial cerulean
    vec3 mSlate  = vec3(0.18, 0.30, 0.48);  // Architectural slate
    vec3 mCopper = vec3(0.88, 0.38, 0.14);  // Calibrated NBV ember accent

    float band = smoothstep(-0.45, 0.55, p.y) * 0.6 + smoothstep(0.3, 2.4, radial) * 0.4;
    vec3 lightIdle = mix(mDeep, mCobalt, smoothstep(0.15, 0.72, band));
    lightIdle = mix(lightIdle, mCerul, smoothstep(0.55, 0.95, fract(aRand * 5.7)));
    lightIdle = mix(lightIdle, mSlate, 0.22 * (1.0 - aKind));
    lightIdle = mix(lightIdle, mCopper, step(0.91, fract(aRand * 13.7)));
    // Subtle pulse highlight traveling along scan wave
    lightIdle += max(0.0, scanWave) * vec3(0.06, 0.14, 0.22) * (1.0 - uCloud);

    // True-color preservation for real DL3DV point cloud on light background:
    // boost chroma slightly & anchor midtones so real room surfaces stay crisp and photographic
    float luma = dot(aColor, vec3(0.299, 0.587, 0.114));
    vec3 satCloud = clamp(mix(vec3(luma), aColor, 1.28), 0.0, 1.0);
    vec3 lightCloud = pow(satCloud, vec3(1.12)) * 0.88;
    // Gently pull near-white ceiling pixels toward crisp steel-blue-grey so they never disappear into mist
    float nearWhite = smoothstep(0.76, 0.98, luma);
    lightCloud = mix(lightCloud, vec3(0.24, 0.38, 0.56), nearWhite * 0.42);

    // Dual-height 24-station NBV ring palette on mist blue
    vec3 lightRing = mix(mCobalt, mCerul, smoothstep(0.15, 0.85, aRand));
    lightRing = mix(lightRing, mDeep, step(aKind, 0.25) * 0.65);
    lightRing = mix(lightRing, mCopper, step(0.76, aKind));

    vec3 idleCol  = mix(darkIdle, lightIdle, uLightMode);
    vec3 cloudCol = mix(darkCloud, lightCloud, uLightMode);
    vec3 ringCol  = mix(darkRing, lightRing, uLightMode);

    vec3 col = mix(idleCol, cloudCol, uCloud * (1.0 - uRing));
    col = mix(col, ringCol, uRing);

    // Interactive cursor refraction tint
    vec3 hoverTint = mix(vec3(0.95, 0.76, 0.52), vec3(0.92, 0.44, 0.18), uLightMode);
    col = mix(col, hoverTint, f * mix(0.65, 0.52, uLightMode));

    vColor = col;
    vLightMode = uLightMode;
    vSpec = mix(0.32, 0.62, step(0.72, aKind)) + f * 0.35;

    float baseAlpha = mix(0.60, 0.94, settle);
    float lightAlpha = mix(0.78, 0.96, settle);
    vAlpha = mix(baseAlpha, lightAlpha, uLightMode) * (1.0 - uScatter * 0.68);
  }
`

const frag = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vDepth;
  varying float vLightMode;
  varying float vSpec;

  void main() {
    vec2 uv = (gl_PointCoord - 0.5) * 2.0;
    float r2 = dot(uv, uv);
    if (r2 > 1.0) discard;

    // 3D micro-sphere / volumetric Gaussian splat normal reconstruction
    float z = sqrt(max(0.0, 1.0 - r2));
    vec3 N = normalize(vec3(uv.x, -uv.y, z));
    vec3 L = normalize(vec3(-0.42, 0.70, 0.78));
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));

    float diff = max(dot(N, L), 0.0);
    float spec = pow(max(dot(N, H), 0.0), 20.0);
    float rim  = pow(1.0 - z, 2.0);

    if (vLightMode > 0.5) {
      // Photorealistic micro-bead / 3DGS shading on pale-blue misty background
      // Softly anti-aliased silhouette with crisp solid core for depth-buffered occlusion
      float edge = smoothstep(1.0, 0.46, r2);
      if (edge < 0.08) discard;

      vec3 shaded = vColor * (0.64 + 0.46 * diff);
      shaded += vec3(0.96, 0.99, 1.0) * spec * vSpec;
      shaded -= vec3(0.06, 0.12, 0.22) * rim * 0.22;

      // Subtle misty aerial perspective so foreground pops and background breathes
      vec3 mistFog = vec3(0.83, 0.91, 0.98);
      shaded = mix(shaded, mistFog, vDepth * 0.34);

      gl_FragColor = vec4(clamp(shaded, 0.0, 1.0), edge * vAlpha * (1.0 - vDepth * 0.22));
    } else {
      // Luminous Gaussian splat on dark observatory background
      float gauss = exp(-r2 * 3.1);
      vec3 glow = vColor * (0.85 + 0.35 * diff) + vec3(0.96, 0.92, 0.85) * spec * 0.38;
      gl_FragColor = vec4(glow, gauss * vAlpha * (1.0 - vDepth * 0.24));
    }
  }
`

/**
 * Flagship Stage-01 Sculpture: Parametric Trefoil Möbius Ribbon Lattice + Geodesic Crystal Core.
 * Structured along crisp Frenet-Serret curves and wireframe edges so every fold, ridge,
 * and interlocking loop has unmistakable architectural silhouette & museum-grade 3D depth.
 */
function buildDepthField(n: number) {
  const pos = new Float32Array(n * 3)
  const kind = new Float32Array(n)

  // Helper: evaluate (2,3) torus-trefoil centerline at angle t
  const knotAt = (t: number) => {
    const x = (Math.sin(t) + 2.0 * Math.sin(2.0 * t)) * 0.42
    const y = Math.sin(3.0 * t) * 0.38
    const z = (Math.cos(t) - 2.0 * Math.cos(2.0 * t)) * 0.42
    return new THREE.Vector3(x, y, z)
  }

  // Extract crisp wireframe edges from a geodesic icosahedron core
  const ico = new THREE.IcosahedronGeometry(0.44, 1)
  const wire = new THREE.EdgesGeometry(ico, 1)
  const edgeAttr = wire.attributes.position
  const edgeCount = Math.floor(edgeAttr.count / 2)

  const ribbonCount = Math.floor(n * 0.68)
  const coreCount = Math.floor(n * 0.88)

  const tmpNext = new THREE.Vector3()
  const tangent = new THREE.Vector3()
  const normal = new THREE.Vector3()
  const binormal = new THREE.Vector3()
  const upVec = new THREE.Vector3(0, 1, 0)

  for (let i = 0; i < n; i++) {
    if (i < ribbonCount) {
      // Structured longitudinal rails + cross-ribs along the 3D trefoil ribbon
      const isRail = i % 5 < 3
      const t = isRail
        ? ((i / ribbonCount) * Math.PI * 2 * 13.0) % (Math.PI * 2)
        : (Math.floor((i / ribbonCount) * 180) / 180) * Math.PI * 2
      const p0 = knotAt(t)
      tmpNext.copy(knotAt(t + 0.004))
      tangent.subVectors(tmpNext, p0).normalize()
      normal.crossVectors(tangent, upVec)
      if (normal.lengthSq() < 1e-4) normal.set(1, 0, 0)
      normal.normalize()
      binormal.crossVectors(tangent, normal).normalize()

      // Ribbon width coordinate s in [-1, 1]; emphasize crisp outer edges + inner lattice
      const railLane = isRail ? ((i % 7) / 3 - 1.0) : (Math.random() * 2 - 1)
      const twist = t * 1.5
      const width = 0.24
      const thickness = (Math.random() - 0.5) * 0.018
      const dirX = Math.cos(twist) * normal.x + Math.sin(twist) * binormal.x
      const dirY = Math.cos(twist) * normal.y + Math.sin(twist) * binormal.y
      const dirZ = Math.cos(twist) * normal.z + Math.sin(twist) * binormal.z

      pos[i * 3] = p0.x + dirX * railLane * width + binormal.x * thickness
      pos[i * 3 + 1] = p0.y + dirY * railLane * width + binormal.y * thickness + 0.08
      pos[i * 3 + 2] = p0.z + dirZ * railLane * width + binormal.z * thickness
      // Edge rails glow slightly warmer/brighter
      kind[i] = Math.abs(railLane) > 0.78 ? 0.92 : 0.42 + 0.35 * Math.abs(railLane)
    } else if (i < coreCount && edgeCount > 0) {
      // Geodesic polyhedral crystal heart suspended inside the trefoil
      const e = i % edgeCount
      const u = Math.random()
      const ax = edgeAttr.getX(e * 2)
      const ay = edgeAttr.getY(e * 2)
      const az = edgeAttr.getZ(e * 2)
      const bx = edgeAttr.getX(e * 2 + 1)
      const by = edgeAttr.getY(e * 2 + 1)
      const bz = edgeAttr.getZ(e * 2 + 1)
      const j = (Math.random() - 0.5) * 0.008
      pos[i * 3] = ax + (bx - ax) * u + j
      pos[i * 3 + 1] = ay + (by - ay) * u + 0.08 + j
      pos[i * 3 + 2] = az + (bz - az) * u + j
      kind[i] = 0.95
    } else {
      // Precision tilted optical meridian & equatorial calibration rings
      const isOuter = i % 2 === 0
      const r = (isOuter ? 1.74 : 1.48) + (Math.random() - 0.5) * 0.01
      const t =
        Math.random() < 0.25
          ? (Math.floor(Math.random() * 36) / 36) * Math.PI * 2
          : Math.random() * Math.PI * 2
      const tilt = isOuter ? 0.26 : -0.42
      const x = Math.cos(t) * r
      const z = Math.sin(t) * r
      pos[i * 3] = x
      pos[i * 3 + 1] = z * Math.sin(tilt) + 0.08
      pos[i * 3 + 2] = z * Math.cos(tilt)
      kind[i] = 0.85
    }
  }

  ico.dispose()
  wire.dispose()
  return { pos, kind }
}

/**
 * Sculpted Aizawa 3D Strange Attractor manifold + twin tilted optical gyroscope rings:
 * Silky toroidal vortex ribbons wrapping a central axial plume, evoking multi-view
 * camera manifolds and continuous volumetric light fields.
 */
function buildOrbitRing(n: number) {
  const out = new Float32Array(n * 3)
  const a = 0.95
  const b = 0.7
  const c = 0.6
  const d = 3.5
  const e = 0.25
  const f = 0.1
  const dt = 0.011

  let x = 0.1
  let y = 0.0
  let z = 0.0
  // Warm up onto the attractor manifold
  for (let w = 0; w < 600; w++) {
    const dx = (z - b) * x - d * y
    const dy = d * x + (z - b) * y
    const dz = c + a * z - (z * z * z) / 3 - (x * x + y * y) * (1 + e * z) + f * z * x * x * x
    x += dx * dt
    y += dy * dt
    z += dz * dt
  }

  const attractorCount = Math.floor(n * 0.78)
  for (let i = 0; i < attractorCount; i++) {
    const dx = (z - b) * x - d * y
    const dy = d * x + (z - b) * y
    const dz = c + a * z - (z * z * z) / 3 - (x * x + y * y) * (1 + e * z) + f * z * x * x * x
    x += dx * dt
    y += dy * dt
    z += dz * dt
    // Guard against rare numerical drift
    if (!Number.isFinite(x) || Math.abs(x) > 4 || Math.abs(y) > 4 || Math.abs(z) > 4) {
      x = 0.1
      y = 0.0
      z = 0.0
    }
    const jitter = (Math.random() - 0.5) * 0.022
    const scale = 0.88
    // Map attractor z (vertical axis in standard Aizawa) to Three.js Y
    out.set([x * scale + jitter, (z - 0.68) * scale * 0.96 + jitter, y * scale + jitter], i * 3)
  }

  // Remaining 22%: twin tilted optical gyroscope star-rings with 24 nodal stations
  const stations = 24
  for (let i = attractorCount; i < n; i++) {
    const idx = i - attractorCount
    const isSecondary = idx % 3 === 0
    const r = (isSecondary ? 1.56 : 1.78) + (Math.random() - 0.5) * 0.025
    const t =
      Math.random() < 0.35
        ? (Math.floor(Math.random() * stations) / stations) * Math.PI * 2 + (Math.random() - 0.5) * 0.025
        : Math.random() * Math.PI * 2
    const tilt = isSecondary ? -0.34 : 0.24
    const rx = Math.cos(t) * r
    const rz = Math.sin(t) * r
    const ry = rz * Math.sin(tilt) + (Math.random() - 0.5) * 0.015
    out.set([rx, ry, rz * Math.cos(tilt)], i * 3)
  }
  return out
}

function fallbackCloud(n: number) {
  const pos = new Float32Array(n * 3)
  const col = new Float32Array(n * 3)
  const knot = new THREE.TorusKnotGeometry(0.58, 0.19, 240, 36)
  const src = knot.attributes.position
  for (let i = 0; i < n; i++) {
    const j = Math.floor(Math.random() * src.count)
    pos.set([src.getX(j), src.getY(j), src.getZ(j)], i * 3)
    col.set([0.18, 0.46, 0.82], i * 3)
  }
  knot.dispose()
  return { pos, col }
}

async function loadCloud(url: string, n: number) {
  try {
    const gltf = await new GLTFLoader().loadAsync(url)
    let geo: THREE.BufferGeometry | null = null
    gltf.scene.traverse((o) => {
      const g = (o as THREE.Points).geometry
      if (!geo && g?.attributes?.position) geo = g.clone().applyMatrix4(o.matrixWorld)
    })
    if (!geo) return fallbackCloud(n)
    const g = geo as THREE.BufferGeometry
    const p = g.attributes.position
    const ca = g.attributes.color
    const total = p.count
    // Quantile trim outliers so real DA3 indoor scenes center cleanly
    const step = Math.max(1, Math.floor(total / 26000))
    const m = Math.ceil(total / step)
    const xs = new Float32Array(m)
    const ys = new Float32Array(m)
    const zs = new Float32Array(m)
    for (let k = 0; k < m; k++) {
      const idx = Math.min(k * step, total - 1)
      xs[k] = p.getX(idx)
      ys[k] = p.getY(idx)
      zs[k] = p.getZ(idx)
    }
    xs.sort()
    ys.sort()
    zs.sort()
    const q = (a: Float32Array, f: number) => a[Math.floor(a.length * f)]
    const cx = (q(xs, 0.05) + q(xs, 0.95)) * 0.5
    const cy = (q(ys, 0.05) + q(ys, 0.95)) * 0.5
    const cz = (q(zs, 0.05) + q(zs, 0.95)) * 0.5
    const span = Math.max(q(xs, 0.95) - q(xs, 0.05), q(ys, 0.95) - q(ys, 0.05), q(zs, 0.95) - q(zs, 0.05), 1e-4)
    const s = 2.15 / span
    const pos = new Float32Array(n * 3)
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const j = Math.floor((i / n) * total) % total
      const jitter = total < n ? 0.004 : 0
      pos.set(
        [
          THREE.MathUtils.clamp((p.getX(j) - cx) * s, -1.7, 1.7) + (Math.random() - 0.5) * jitter,
          THREE.MathUtils.clamp((p.getY(j) - cy) * s, -1.12, 1.12) + (Math.random() - 0.5) * jitter,
          THREE.MathUtils.clamp((p.getZ(j) - cz) * s, -1.7, 1.7) + (Math.random() - 0.5) * jitter,
        ],
        i * 3,
      )
      if (ca) col.set([ca.getX(j), ca.getY(j), ca.getZ(j)], i * 3)
      else col.set([0.24, 0.48, 0.78], i * 3)
    }
    return { pos, col }
  } catch {
    return fallbackCloud(n)
  }
}

interface Props {
  cloudUrl: string
  /** Controlled 3D formation: 0 = DA3 depth field, 1 = DL3DV real cloud, 2 = 24-station dual-height NBV orbit */
  phase: number
  /** 0 → 1 as the user scrolls past the hero; particles disperse */
  scrollRef: React.MutableRefObject<number>
  /** Light misty blue backdrop mode (uses depth-occluded micro-sphere shading & NormalBlending to prevent washout) */
  lightMode?: boolean
}

export function ParticleField({ cloudUrl, phase, scrollRef, lightMode = true }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const targetPhase = useRef(phase)
  const burstRef = useRef(0)
  const lightRef = useRef(lightMode)
  const matRef = useRef<THREE.ShaderMaterial | null>(null)

  useEffect(() => {
    if (targetPhase.current !== phase) {
      targetPhase.current = phase
      burstRef.current = 1
    }
  }, [phase])

  useEffect(() => {
    lightRef.current = lightMode
    const mat = matRef.current
    if (mat) {
      mat.blending = lightMode ? THREE.NormalBlending : THREE.AdditiveBlending
      mat.depthWrite = lightMode
      mat.needsUpdate = true
    }
  }, [lightMode])

  useEffect(() => {
    const el = host.current
    if (!el) return
    const reduced = prefersReducedMotion()
    const geo = new THREE.BufferGeometry()
    const rand = new Float32Array(COUNT).map(() => Math.random())
    const field = buildDepthField(COUNT)
    geo.setAttribute('position', new THREE.BufferAttribute(field.pos, 3))
    geo.setAttribute('aKind', new THREE.BufferAttribute(field.kind, 1))
    geo.setAttribute('aCloud', new THREE.BufferAttribute(fallbackCloud(COUNT).pos, 3))
    geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(COUNT * 3).fill(0.45), 3))
    geo.setAttribute('aRing', new THREE.BufferAttribute(buildOrbitRing(COUNT), 3))
    geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1))

    const uniforms = {
      uT: { value: 0 },
      uCloud: { value: 0 },
      uRing: { value: 0 },
      uScatter: { value: 0 },
      uBurst: { value: 0 },
      uLightMode: { value: lightRef.current ? 1 : 0 },
      uMouse: { value: new THREE.Vector3() },
      uPx: { value: Math.min(window.devicePixelRatio, 2) * 1.5 },
    }
    const mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms,
      transparent: true,
      depthTest: true,
      depthWrite: lightRef.current,
      blending: lightRef.current ? THREE.NormalBlending : THREE.AdditiveBlending,
    })
    matRef.current = mat

    const points = new THREE.Points(geo, mat)
    points.frustumCulled = false
    let loaded = false
    void loadCloud(cloudUrl, COUNT).then(({ pos, col }) => {
      geo.setAttribute('aCloud', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
      loaded = true
    })

    const rot = new THREE.Vector2()
    const stage = createStage(el, {
      fov: 38,
      alpha: true,
      onFrame: (t, dt, s) => {
        uniforms.uT.value = t
        const ph = targetPhase.current
        const cloudT = loaded && ph === 1 ? 1 : 0
        const ringT = ph === 2 ? 1 : 0
        uniforms.uCloud.value = damp(uniforms.uCloud.value, cloudT, 2.2, dt)
        uniforms.uRing.value = damp(uniforms.uRing.value, ringT, 2.0, dt)
        uniforms.uScatter.value = damp(uniforms.uScatter.value, scrollRef.current, 6, dt)
        uniforms.uLightMode.value = damp(uniforms.uLightMode.value, lightRef.current ? 1 : 0, 6, dt)
        burstRef.current = damp(burstRef.current, 0, 3.2, dt)
        uniforms.uBurst.value = reduced ? 0 : burstRef.current

        const m = uniforms.uMouse.value
        m.x = damp(m.x, s.pointer.x * 0.62, 8, dt)
        m.y = damp(m.y, s.pointer.y * 0.36, 8, dt)
        m.z = damp(m.z, 1, 2, dt)
        rot.x = damp(rot.x, s.pointer.y * 0.16, 2.5, dt)
        rot.y = damp(rot.y, s.pointer.x * 0.32, 2.5, dt)
        points.rotation.y = (reduced ? 0 : t * 0.062) + rot.y
        points.rotation.x = 0.16 - rot.x
        s.camera.position.set(0, 0.34, 4.4 - scrollRef.current * 1.15)
        s.camera.lookAt(0, 0.08, 0)
      },
    })
    stage.scene.add(points)
    return () => {
      matRef.current = null
      stage.dispose()
    }
  }, [cloudUrl, scrollRef])

  return <div ref={host} className="absolute inset-0" aria-hidden="true" />
}
