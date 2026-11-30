// src/materials/crystal.ts
import { Color, MeshPhysicalNodeMaterial } from 'three/webgpu'
import type { ColorRepresentation } from 'three/webgpu'
import { TWO_PI, float, hash, instanceIndex, mix, positionGeometry, uniform } from 'three/tsl'
import { fresnel } from '../shaders/fresnel'
import { toUnit } from '../shaders/unit'
import { shaderTime } from '../systems/shader-clock'


type CrystalOptions = {
  colorA?: ColorRepresentation
  colorB?: ColorRepresentation
  glow?:   number
}

export function createCrystalMaterial ({ colorA = '#62e8ff', colorB = '#c77dff', glow = 3 }: CrystalOptions = {}) {
  const params = {
    colorA: uniform(new Color(colorA)),
    colorB: uniform(new Color(colorB)),
    glow:   uniform(glow),
  }

  const seed = hash(instanceIndex) // stable 0..1 per instance
  const tint = mix(params.colorA, params.colorB, seed)

  // Bands of light climbing each shard, phase-shifted per instance.
  const climb  = positionGeometry.y.mul(5).sub(shaderTime.mul(1.6))
  const bands  = toUnit(climb.add(seed.mul(TWO_PI)).sin())
  const rim    = fresnel(float(2.5)).mul(0.5)
  const energy = bands.pow(6).add(rim)
    .add(0.06)

  const material           = new MeshPhysicalNodeMaterial()
  material.colorNode       = tint.mul(0.18)
  material.emissiveNode    = tint.mul(tint).mul(energy.mul(params.glow)) // feeds the emissive MRT, so only crystals bloom
  material.roughnessNode   = float(0.12)
  material.metalnessNode   = float(0)
  material.clearcoatNode   = float(1)
  material.iridescenceNode = float(0.6)

  return { material, params, dispose: () => material.dispose() }
}
// perf: 1 material for every crystal instance. Fragment cost cheap to medium (physical BRDF with clearcoat).
