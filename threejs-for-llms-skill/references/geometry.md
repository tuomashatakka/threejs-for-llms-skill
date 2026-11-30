# Custom meshes

Generate geometry into typed arrays from a seeded factory, then choose the mesh class by how many copies you draw.

| Situation | Use |
|---|---|
| Fewer than about 50 copies | `Mesh` |
| One geometry, many transforms | `InstancedMesh` |
| Many geometries, one material | `BatchedMesh` |
| Per-instance variation in the shader | `hash(instanceIndex)`, or an `InstancedBufferAttribute` for authored data |

## Four rules

1. **One function of truth for shape.** The terrain mesh, the grass scatter and the crystal placement all sample the
   same CPU height function (`src/scene/terrain/height.ts`), so nothing floats or sinks.
2. **Counter-clockwise winding seen from outside.** A flat test surface must produce +y normals; that single
   assertion catches reversed triangles (it is in `validate/tests/logic.test.ts`).
3. **Indexed for smooth, non-indexed for facets.** `computeVertexNormals()` averages across shared vertices, so
   crystals stay non-indexed to keep sharp facets.
4. **Same seed, same mesh.** Every random choice comes from one seeded generator, `mulberry32(seed)` in
   `src/utils/rng.ts`. Never `Math.random()`.

Also: allocate scratch `Vector3` / `Quaternion` / `Object3D` objects at module scope, never per vertex or per frame;
call `computeBoundingSphere()` after writing positions; write instance matrices with a module-level `dummy`
`Object3D` and set `instanceMatrix.needsUpdate = true` once at the end.

## Sample builders (in `assets/project/src/scene/`)

| File | What it shows |
|---|---|
| `terrain/height.ts` | `createHeightSampler()`: seeded fbm from `ImprovedNoise` with an island falloff that sinks below y = 0 |
| `terrain/geometry.ts` | Indexed grid from a height sampler, two CCW triangles per quad, `Uint32Array` indices |
| `crystal/geometry.ts` | Non-indexed cluster of tilted hexagonal shards: 54 vertices per shard; instance the cluster, never one geometry per crystal |
| `../create-scene.ts` | Instanced placement on the height function with a bounded retry loop (`tries < 2000`) |

## The geometry gate

`src/utils/assert-geometry.ts` is a cheap sanity check for every generated mesh. It throws with messages a model can
act on — "position contains NaN or Infinity", "index 412 points past 400 vertices", "no normals, call
computeVertexNormals() or write them", "bounding sphere radius is 0" — and otherwise returns a report.

Verified output for the two sample meshes (reproduced by `npm test`):

| Mesh | Vertices | Triangles | Bounding radius | Size |
|---|---|---|---|---|
| Terrain, 180 segments | 32,761 | 64,800 | 63.76 | 1.49 MB |
| Crystal cluster, 7 shards | 378 | 126 | 1.19 | 0.01 MB |

Put the report numbers in the module's `// perf:` note.
