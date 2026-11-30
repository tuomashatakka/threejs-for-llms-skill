// src/utils/dispose.ts
import type { Material, Mesh, Object3D } from 'three/webgpu'

// Last-resort sweep for whatever is left in a scene graph. Factories should still return their own
// dispose(): textures and storage buffers referenced inside node graphs are not reachable from here.
export function disposeObject (root: Object3D) {
  root.traverse(child => {
    const mesh = child as Mesh
    mesh.geometry?.dispose()

    const materials: Material[] = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [ mesh.material ] : []
    for (const material of materials)
      material.dispose()
  })
  root.removeFromParent()
}
