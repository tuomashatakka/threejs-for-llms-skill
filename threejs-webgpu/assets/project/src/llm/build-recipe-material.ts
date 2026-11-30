// src/llm/build-recipe-material.ts
import { Color, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu'
import type { Node } from 'three/webgpu'
import {
  float, max, min, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float,
  normalWorld, positionLocal, positionWorld, smoothstep, uniform, uv,
} from 'three/tsl'
import { fresnel } from '../shaders/fresnel'
import { heightBump } from '../shaders/height-bump'
import { toUnit } from '../shaders/unit'
import { shaderTime } from '../systems/shader-clock'
import { shaderRecipeSchema } from './recipe-schema'
import type { RecipeNode } from './recipe-schema'


const INPUTS: Record<string, () => Dyn> = {
  positionWorld: () => dyn(positionWorld),
  positionLocal: () => dyn(positionLocal),
  normalWorld:   () => dyn(normalWorld),
  uv:            () => dyn(uv()),
  time:          () => dyn(shaderTime),
  fresnel:       () => dyn(fresnel(float(5))),
}

const NOISE: Record<string, (at: Dyn, octaves: number) => unknown> = {
  fbm:    (at, octaves) => toUnit(mx_fractal_noise_float(at, octaves)),
  perlin: at => toUnit(mx_noise_float(at)),
  worley: at => mx_worley_noise_float(at),
}

const BINARY: Record<string, (a: Dyn, b: Dyn) => unknown> = {
  add: (a, b) => a.add(b),
  sub: (a, b) => a.sub(b),
  mul: (a, b) => a.mul(b),
  div: (a, b) => a.div(b),
  pow: (a, b) => a.pow(b),
  min: (a, b) => min(a, b),
  max: (a, b) => max(a, b),
}

const UNARY: Record<string, (a: Dyn) => unknown> = {
  sin:      a => a.sin(),
  abs:      a => a.abs(),
  saturate: a => a.saturate(),
  oneMinus: a => a.oneMinus(),
  fract:    a => a.fract(),
}

// Graph nodes are assembled from data, so their shader type is only known when the shader builds.
type Dyn = Node<'vec3'>
type Tunable = { value: number, min: number, max: number }

function dyn (node: unknown) {
  return node as Dyn
}

// Turns validated recipe data into a node material. No eval, no generated source code.
export function buildRecipeMaterial (input: unknown) {
  const recipe                            = shaderRecipeSchema.parse(input) // throws with the failing path on malformed output
  const built                             = new Map<string, Dyn>()
  const visiting                          = new Set<string>()
  const tunables: Record<string, Tunable> = {}

  const resolve = (value: string | number): Dyn => typeof value === 'number' ? dyn(float(value)) : build(value)

  const tunable = (id: string, spec: Tunable) => {
    const handle = uniform(spec.value)
    tunables[id] = {
      min: spec.min,
      max: spec.max,
      get value () {
        return handle.value
      },
      set value (next: number) {
        handle.value = next
      },
    }
    return handle
  }

  const create = (id: string, spec: RecipeNode): unknown => {
    switch (spec.op) {
      case 'input':
        return INPUTS[spec.name]()
      case 'color':
        return uniform(new Color(spec.hex))
      case 'uniform':
        return tunable(id, spec)
      case 'noise':
        return NOISE[spec.kind](build(spec.at).mul(spec.scale), spec.octaves)
      case 'mix':
        return mix(resolve(spec.a), resolve(spec.b), resolve(spec.t))
      case 'smoothstep':
        return smoothstep(resolve(spec.lo), resolve(spec.hi), resolve(spec.x))
      default:
        return 'b' in spec ? BINARY[spec.op](resolve(spec.a), resolve(spec.b)) : UNARY[spec.op](resolve(spec.a))
    }
  }

  function build (id: string): Dyn {
    const cached = built.get(id)
    if (cached)
      return cached

    const spec = recipe.nodes[id]
    if (!spec)
      throw new Error(`recipe "${recipe.name}": node "${id}" is referenced but not defined`)
    if (visiting.has(id))
      throw new Error(`recipe "${recipe.name}": cycle through node "${id}"`)
    visiting.add(id)

    const node = dyn(create(id, spec))
    visiting.delete(id)
    built.set(id, node)
    return node
  }

  const { slots }    = recipe
  const material     = recipe.base === 'physical' ? new MeshPhysicalNodeMaterial() : new MeshStandardNodeMaterial()
  material.name      = recipe.name
  material.colorNode = build(slots.color)
  if (slots.roughness !== undefined)
    material.roughnessNode = resolve(slots.roughness)
  if (slots.metalness !== undefined)
    material.metalnessNode = resolve(slots.metalness)
  if (slots.emissive)
    material.emissiveNode = build(slots.emissive)
  if (slots.bump)
    material.normalNode = heightBump(build(slots.bump) as unknown as Node<'float'>, float(0.6))

  return { material, recipe, tunables, dispose: () => material.dispose() }
}
// perf: same cost as a hand-written node material; the interpreter runs once, at material creation.
