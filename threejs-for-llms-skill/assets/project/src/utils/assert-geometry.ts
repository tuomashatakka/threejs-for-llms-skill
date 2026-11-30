// src/utils/assert-geometry.ts
import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute } from 'three/webgpu'


type Attribute = BufferAttribute | InterleavedBufferAttribute

type GeometryReport = {
  vertices:  number
  triangles: number
  radius:    number
  megabytes: number
}

function checkPositions (position: Attribute | undefined, label: string) {
  if (!position || position.count === 0)
    throw new Error(`${label}: no position attribute or zero vertices`)
  for (const value of position.array)
    if (!Number.isFinite(value))
      throw new Error(`${label}: position contains NaN or Infinity`)
  return position
}

function checkIndex (index: BufferAttribute | null, vertexCount: number, label: string) {
  if (!index)
    return
  if (index.count % 3 !== 0)
    throw new Error(`${label}: index count ${index.count} is not a multiple of 3`)
  for (const vertex of index.array)
    if (vertex >= vertexCount)
      throw new Error(`${label}: index ${vertex} points past ${vertexCount} vertices`)
}

function byteSize (geometry: BufferGeometry) {
  let bytes = geometry.index?.array.byteLength ?? 0
  for (const attribute of Object.values(geometry.attributes))
    bytes += attribute.array.byteLength
  return bytes
}

// Cheap sanity gate for generated meshes. Throws with a message a model can act on.
export function assertGeometry (geometry: BufferGeometry, label = 'geometry'): GeometryReport {
  const position = checkPositions(geometry.attributes.position, label)
  if (!geometry.attributes.normal)
    throw new Error(`${label}: no normals, call computeVertexNormals() or write them`)
  checkIndex(geometry.index, position.count, label)
  geometry.computeBoundingSphere()

  const radius = geometry.boundingSphere?.radius ?? Number.NaN
  if (!Number.isFinite(radius) || radius <= 0)
    throw new Error(`${label}: bounding sphere radius is ${radius}`)
  return {
    vertices:  position.count,
    triangles: (geometry.index?.count ?? position.count) / 3,
    radius:    Math.round(radius * 100) / 100,
    megabytes: Math.round(byteSize(geometry) / 1048576 * 100) / 100,
  }
}
