// src/create-scene.ts
import { InstancedMesh, Mesh, Object3D, PerspectiveCamera, PlaneGeometry, Scene, Vector3 } from 'three/webgpu'
import type { WebGPURenderer } from 'three/webgpu'
import { createPathCamera } from './camera/create-path-camera'
import { createCrystalMaterial } from './materials/crystal'
import { createOceanMaterial } from './materials/ocean'
import { createWeatheredRockMaterial } from './materials/weathered-rock'
import { createPipeline } from './post/create-pipeline'
import type { PipelineOptions, QualityTier } from './post/create-pipeline'
import { createCrystalGeometry } from './scene/crystal/geometry'
import { createDust } from './scene/dust/create-dust'
import { createGrass } from './scene/grass/create-grass'
import { createTerrainGeometry } from './scene/terrain/geometry'
import { createHeightSampler } from './scene/terrain/height'
import { createLighting } from './systems/lighting'
import type { FrameContext } from './systems/loop'
import { mulberry32 } from './utils/rng'


const COUNTS: Record<QualityTier, { grass: number, dust: number, waves: number, terrain: number }> = {
  'mobile':   { grass: 8000, dust: 4000, waves: 4, terrain: 96 },
  'desktop':  { grass: 40000, dust: 20000, waves: 8, terrain: 180 },
  'high-end': { grass: 90000, dust: 40000, waves: 8, terrain: 256 },
}

const dummy = new Object3D()

type SceneOptions = {
  seed?:   number
  tier?:   QualityTier
  aspect?: number
  look?:   Omit<PipelineOptions, 'tier'> // post-processing overrides
}

export function createScene (renderer: WebGPURenderer, {
  seed = 1, tier = 'desktop', aspect = 16 / 9, look = {},
}: SceneOptions = {}) {
  const counts   = COUNTS[tier]
  const rng      = mulberry32(seed)
  const scene    = new Scene()
  const camera   = new PerspectiveCamera(42, aspect, 0.5, 6000)
  const lighting = createLighting(renderer, scene, { shadowSize: tier === 'mobile' ? 1024 : 2048 })
  const height   = createHeightSampler({ seed })

  // Island: one custom mesh, one procedural material.
  const rock         = createWeatheredRockMaterial()
  const terrain      = new Mesh(createTerrainGeometry({ segments: counts.terrain, height }), rock.material)
  terrain.castShadow = terrain.receiveShadow = true
  scene.add(terrain)

  // Sea: a flat grid displaced in the vertex stage.
  const ocean    = createOceanMaterial({ waveCount: counts.waves })
  const seaPlane = new PlaneGeometry(600, 600, 256, 256).rotateX(-Math.PI / 2)
  const sea      = new Mesh(seaPlane, ocean.material)
  scene.add(sea)

  // Crystals: one generated cluster geometry, instanced across the island.
  const crystal  = createCrystalMaterial()
  const crystals = new InstancedMesh(createCrystalGeometry({ seed }), crystal.material, 28)
  let placed = 0
  for (let tries = 0; placed < crystals.count && tries < 2000; tries++) {
    const x = (rng() - 0.5) * 50
    const z = (rng() - 0.5) * 50
    const y = height(x, z)
    if (y < 1.2)
      continue
    dummy.position.set(x, y - 0.1, z)
    dummy.rotation.set(0, rng() * Math.PI * 2, 0)
    dummy.scale.setScalar(0.7 + rng() * 1.1)
    dummy.updateMatrix()
    crystals.setMatrixAt(placed++, dummy.matrix)
  }
  crystals.count      = placed
  crystals.castShadow = true
  scene.add(crystals)

  const grass = createGrass({ count: counts.grass, height, seed: seed + 1 })
  const dust  = createDust(renderer, { count: counts.dust })
  scene.add(grass.object, dust.object)

  const focus      = new Vector3(0, 4, 0)
  const moveCamera = createPathCamera(camera, {
    points: [ new Vector3(34, 7, 26), new Vector3(-30, 6, 34), new Vector3(-38, 11, -22), new Vector3(26, 7, -36) ],
    target: focus,
  })
  const post = createPipeline(renderer, scene, camera, { ...look, tier })

  const update = ({ elapsed, delta }: FrameContext) => {
    moveCamera(elapsed, delta)
    post.params.focusDistance.value = camera.position.distanceTo(focus) // keep the island in focus
    dust.update()
  }

  const dispose = () => {
    post.dispose()
    dust.dispose()
    grass.dispose()
    for (const part of [ rock, ocean, crystal, lighting ])
      part.dispose()
    for (const mesh of [ terrain, sea, crystals ])
      mesh.geometry.dispose()
    crystals.dispose()
  }

  return { scene, camera, post, update, dispose, parts: { rock, ocean, crystal, grass, dust, lighting }}
}
