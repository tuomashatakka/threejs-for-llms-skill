// validate/tests/logic.test.ts: the "logic without a GPU" gate. Bundled by esbuild, run with node --test.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { AnimationClip, BufferAttribute, BufferGeometry, MeshStandardNodeMaterial, Object3D, VectorKeyframeTrack } from 'three/webgpu'
import { buildRecipeMaterial } from '../../src/llm/build-recipe-material'
import { createCrystalGeometry } from '../../src/scene/crystal/geometry'
import { createTerrainGeometry } from '../../src/scene/terrain/geometry'
import { createHeightSampler } from '../../src/scene/terrain/height'
import { createClipPlayer } from '../../src/systems/animation'
import { assertGeometry } from '../../src/utils/assert-geometry'


const moltenRock = JSON.parse(readFileSync('recipes/molten-rock.json', 'utf8'))

function withNodes (patch: Record<string, unknown>, slots?: Record<string, unknown>) {
  return { ...moltenRock, nodes: { ...moltenRock.nodes, ...patch }, slots: { ...moltenRock.slots, ...slots }}
}

test('terrain: 180 segments matches the documented report', () => {
  const geometry = createTerrainGeometry({ segments: 180, height: createHeightSampler({ seed: 1 }) })
  assert.deepEqual(assertGeometry(geometry, 'terrain'), { vertices: 32761, triangles: 64800, radius: 63.76, megabytes: 1.49 })
})

test('terrain: a flat surface winds counter-clockwise, so every normal points +y', () => {
  const geometry = createTerrainGeometry({ segments: 4, height: () => 0 })
  const normals  = geometry.attributes.normal.array
  for (let i = 1; i < normals.length; i += 3)
    assert.ok(Math.abs(normals[i] - 1) < 1e-6, `normal ${(i - 1) / 3} has y = ${normals[i]}`)
})

test('crystal cluster: 7 shards matches the documented report', () => {
  assert.deepEqual(assertGeometry(createCrystalGeometry({ seed: 1 }), 'crystal'), { vertices: 378, triangles: 126, radius: 1.19, megabytes: 0.01 })
})

test('assertGeometry: a NaN position fails with an actionable message', () => {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([ 0, 0, 0, 1, Number.NaN, 0, 0, 1, 0 ]), 3))
  geometry.computeVertexNormals()
  assert.throws(() => assertGeometry(geometry, 'broken'), /broken: position contains NaN or Infinity/)
})

test('recipe: molten-rock builds a standard node material with a tunable', () => {
  const { material, tunables } = buildRecipeMaterial(moltenRock)
  assert.ok(material instanceof MeshStandardNodeMaterial)
  assert.deepEqual(Object.keys(tunables), [ 'heat' ])
  tunables.heat.value = 9
  assert.equal(tunables.heat.value, 9)
  assert.deepEqual([ tunables.heat.min, tunables.heat.max ], [ 0, 12 ])
})

test('recipe: an op outside the vocabulary is rejected at its path', () => {
  assert.throws(() => buildRecipeMaterial(withNodes({ swirl: { op: 'curlNoise', a: 'p' }})), (error: Error) => {
    assert.match(error.message, /"swirl"[\s\S]*"op"|nodes\.swirl\.op/)
    return true
  })
})

test('recipe: a slot pointing at a missing id names the id', () => {
  assert.throws(() => buildRecipeMaterial(withNodes({}, { color: 'missing' })), /recipe "molten-rock": node "missing" is referenced but not defined/)
})

test('recipe: a reference loop names the node it cycles through', () => {
  assert.throws(() => buildRecipeMaterial(withNodes({ wave: { op: 'sin', a: 'pulse' }})), /recipe "molten-rock": cycle through node "pulse"/)
})

test('clip player: a 0 to 2 slide over 1 s sits at x = 1 after update(0.5)', () => {
  const root   = new Object3D()
  const clip   = new AnimationClip('slide', 1, [ new VectorKeyframeTrack('.position', [ 0, 1 ], [ 0, 0, 0, 2, 0, 0 ]) ])
  const player = createClipPlayer(root, [ clip ])
  player.play('slide', 0)
  player.update(0.5)
  assert.ok(Math.abs(root.position.x - 1) < 1e-6, `x = ${root.position.x}`)
  player.dispose()
})
