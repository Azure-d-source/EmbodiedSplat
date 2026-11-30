import type { Material, Object3D, Texture } from 'three'
import { Mesh } from 'three'

function disposeMaterial(material: Material) {
  for (const value of Object.values(material)) {
    if (value && typeof value === 'object' && 'isTexture' in value) {
      ;(value as Texture).dispose()
    }
  }
  material.dispose()
}

export function disposeObjects(root: Object3D) {
  root.traverse((object) => {
    if ('geometry' in object && object.geometry && typeof object.geometry === 'object') {
      const geom = object.geometry as { dispose?: () => void }
      geom.dispose?.()
    }
    if (object instanceof Mesh && object.material) {
      const mats = Array.isArray(object.material) ? object.material : [object.material]
      mats.forEach((m) => disposeMaterial(m))
    } else if ('material' in object && object.material) {
      const mat = object.material
      if (Array.isArray(mat)) mat.forEach((m) => disposeMaterial(m as Material))
      else disposeMaterial(mat as Material)
    }
  })
}
