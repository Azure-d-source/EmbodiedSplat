export const R7 = {
  title: 'R7 环拍样件',
  baseUrl: '/showcase-media/r7',
  frameCount: 24,
  firstAngleDeg: -60,
  angleStepDeg: 15,
  pointCount: 14_799,
  gaussians: 17_534,
  steps: 2_400,
  holdoutAngle: 172.5,
  frontViews: 9,
  frontPsnr: 13.24,
  orbitPsnr: 30.43,
} as const

export function r7FrameUrl(index: number) {
  return `${R7.baseUrl}/frame-${String(index + 1).padStart(2, '0')}.webp`
}

export const R7_POSTER_URL = `${R7.baseUrl}/poster.webp`
export const R7_POINT_CLOUD_URL = `${R7.baseUrl}/points.glb`
export const R7_SPLAT_URL = `${R7.baseUrl}/scene.sog`

export const formatCount = new Intl.NumberFormat('zh-CN').format
