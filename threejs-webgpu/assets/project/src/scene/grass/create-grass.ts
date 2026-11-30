// src/scene/grass/create-grass.ts
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, MeshStandardNodeMaterial, Object3D, StaticDrawUsage,
} from 'three/webgpu'
import type { ColorRepresentation } from 'three/webgpu'
import {
  Fn, TWO_PI, float, hash, instanceIndex, mix, mx_noise_float, positionGeometry, positionLocal,
  transformNormalToView, uniform, vec2, vec3,
} from 'three/tsl'
import { shaderTime } from '../../systems/shader-clock'
import type { HeightSampler } from '../terrain/height'
import { mulberry32 } from '../../utils/rng'


const SEGMENTS = 4
const dummy    = new Object3D()

type GrassOptions = {
  count?: number
  area?:  number // edge length of the square to scatter in
  height: HeightSampler
  minY?:  number // keep blades above the waterline
  maxY?:  number
  root?:  ColorRepresentation
  tip?:   ColorRepresentation
  seed?:  number
}

// One tapered blade, 1 unit tall, root at y = 0.
function createBladeGeometry () {
  const positions: number[] = []
  const indices: number[]   = []
  for (let i = 0; i <= SEGMENTS; i++) {
    const t = i / SEGMENTS
    const w = 0.045 * (1 - t * t)
    positions.push(-w, t, 0, w, t, 0)
    if (i < SEGMENTS) {
      const a = i * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function createGrass ({
  count = 40000, area = 60, height, minY = 0.7, maxY = 5.5, root = '#1f3d12', tip = '#9bc24a', seed = 3,
}: GrassOptions) {
  const params = {
    windDirection: uniform(vec2(0.8, 0.6)),
    windStrength:  uniform(0.35),
    root:          uniform(new Color(root)),
    tip:           uniform(new Color(tip)),
  }

  const material = new MeshStandardNodeMaterial({ side: DoubleSide })
  const along    = positionGeometry.y // 0 at the root, 1 at the tip, before instancing
  const seedNode = hash(instanceIndex)

  // Vertex animation: positionLocal already includes the instance matrix when positionNode runs.
  material.positionNode = Fn(() => {
    const drift   = params.windDirection.mul(shaderTime.mul(0.7))
    const gust    = mx_noise_float(positionLocal.xz.mul(0.12).add(drift))
    const flutter = shaderTime.mul(5).add(seedNode.mul(TWO_PI))
      .sin()
      .mul(0.12)
    const bend = along.mul(along) // roots stay planted
    const push = gust.add(flutter).mul(params.windStrength)
      .mul(bend)
    const sideway = params.windDirection.mul(push)
    return positionLocal.add(vec3(sideway.x, push.abs().mul(-0.25), sideway.y))
  })()
  material.colorNode     = mix(params.root, params.tip, along).mul(mix(0.75, 1.2, seedNode))
  material.roughnessNode = float(0.8)
  material.normalNode    = transformNormalToView(vec3(0, 1, 0)) // light blades like the ground under them

  const mesh = new InstancedMesh(createBladeGeometry(), material, count)
  mesh.instanceMatrix.setUsage(StaticDrawUsage)
  mesh.frustumCulled = false // one field-sized batch; per-instance culling does not apply
  mesh.receiveShadow = true

  const rng = mulberry32(seed)
  let placed = 0
  for (let tries = 0; placed < count && tries < count * 20; tries++) {
    const x = (rng() - 0.5) * area
    const z = (rng() - 0.5) * area
    const y = height(x, z)
    if (y < minY || y > maxY)
      continue
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, rng() * Math.PI * 2, 0)
    dummy.scale.set(1, 0.5 + rng() * 0.9, 1)
    dummy.updateMatrix()
    mesh.setMatrixAt(placed++, dummy.matrix)
  }
  mesh.count                      = placed
  mesh.instanceMatrix.needsUpdate = true

  const dispose = () => {
    mesh.geometry.dispose()
    material.dispose()
    mesh.dispose()
  }
  return { object: mesh, params, dispose }
}
// perf: 1 draw call for the whole field. 10 vertices per blade, so 40 000 blades = 400 000 vertices.
// All motion is in the vertex stage: zero CPU work and zero buffer uploads per frame.
