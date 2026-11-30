// src/scene/crystal/geometry.ts
import { BufferAttribute, BufferGeometry, Quaternion, Vector3 } from 'three/webgpu'
import { mulberry32 } from '../../utils/rng'


const SIDES           = 6
const VERTS_PER_SHARD = SIDES * 9 // 2 side triangles + 1 cap triangle per side
const UP              = new Vector3(0, 1, 0)
const scratch         = new Vector3()
const tiltAxis        = new Vector3()
const tilt            = new Quaternion()

type CrystalGeometryOptions = {
  shardCount?:  number
  heightRange?: [ number, number ]
  spread?:      number
  seed?:        number
}

// A cluster of hexagonal shards. Non-indexed on purpose: every face gets its own normal, so facets stay sharp.
export function createCrystalGeometry ({
  shardCount = 7, heightRange = [ 0.8, 2.6 ], spread = 0.55, seed = 1,
}: CrystalGeometryOptions = {}) {
  const rng       = mulberry32(seed)
  const positions = new Float32Array(shardCount * VERTS_PER_SHARD * 3)
  let cursor = 0

  for (let s = 0; s < shardCount; s++) {
    const height = heightRange[0] + rng() * (heightRange[1] - heightRange[0])
    const radius = 0.12 + rng() * 0.16
    const reach  = Math.sqrt(rng()) * spread
    const around = rng() * Math.PI * 2
    const ox     = Math.cos(around) * reach
    const oz     = Math.sin(around) * reach

    // Outer shards lean away from the centre.
    tiltAxis.set(-oz, 0, ox).normalize()
    tilt.setFromAxisAngle(reach > 1e-4 ? tiltAxis : UP, reach * 0.9 + rng() * 0.15)

    const put = (x: number, y: number, z: number) => {
      scratch.set(x, y, z).applyQuaternion(tilt)
      positions[cursor++] = scratch.x + ox
      positions[cursor++] = scratch.y
      positions[cursor++] = scratch.z + oz
    }
    const ring = (i: number, y: number, r: number) => {
      const a = i % SIDES / SIDES * Math.PI * 2
      put(Math.cos(a) * r, y, Math.sin(a) * r)
    }

    const shoulder = height * 0.78
    for (let i = 0; i < SIDES; i++) {
      ring(i, 0, radius); ring(i, shoulder, radius * 0.86); ring(i + 1, 0, radius) // side, lower
      ring(i + 1, 0, radius); ring(i, shoulder, radius * 0.86); ring(i + 1, shoulder, radius * 0.86) // side, upper
      ring(i, shoulder, radius * 0.86); put(0, height, 0); ring(i + 1, shoulder, radius * 0.86) // cap
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.computeVertexNormals() // non-indexed: flat per-face normals
  geometry.computeBoundingSphere()
  return geometry
}
// perf: shardCount * 54 vertices. 7 shards = 378 vertices. Instance the cluster; never build one geometry per crystal.
