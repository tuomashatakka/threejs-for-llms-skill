// src/scene/terrain/geometry.ts
import { BufferAttribute, BufferGeometry } from 'three/webgpu'
import type { HeightSampler } from './height'


type TerrainOptions = {
  size?:     number // world units per edge
  segments?: number // quads per edge
  height:    HeightSampler
}

export function createTerrainGeometry ({ size = 90, segments = 180, height }: TerrainOptions) {
  const n         = segments + 1
  const positions = new Float32Array(n * n * 3)
  const indices   = new Uint32Array(segments * segments * 6)

  for (let j = 0, v = 0; j < n; j++)
    for (let i = 0; i < n; i++, v += 3) {
      const x          = (i / segments - 0.5) * size
      const z          = (j / segments - 0.5) * size
      positions[v]     = x
      positions[v + 1] = height(x, z)
      positions[v + 2] = z
    }

  for (let j = 0, k = 0; j < segments; j++)
    for (let i = 0; i < segments; i++, k += 6) {
      const a = j * n + i
      const b = a + 1
      const c = a + n
      const d = c + 1
      indices.set([ a, c, b, b, c, d ], k) // two triangles, counter-clockwise seen from +y
    }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setIndex(new BufferAttribute(indices, 1))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}
// perf: 1 draw call, (segments + 1)^2 vertices. 180 segments = 32 761 vertices, 64 800 triangles, 1.5 MB.
