// src/materials/weathered-rock.ts
import { Color, MeshStandardNodeMaterial } from 'three/webgpu'
import type { ColorRepresentation } from 'three/webgpu'
import {
  float, mix, mx_fractal_noise_float, mx_worley_noise_float, normalWorld, positionWorld, smoothstep, uniform,
} from 'three/tsl'
import { heightBump } from '../shaders/height-bump'
import { toUnit } from '../shaders/unit'


type WeatheredRockOptions = {
  rock?:         ColorRepresentation
  moss?:         ColorRepresentation
  sand?:         ColorRepresentation
  scale?:        number // noise frequency in world units
  bumpStrength?: number
  mossAmount?:   number // 0..1
  sandLevel?:    number // world y where sand gives way to rock
}

export function createWeatheredRockMaterial ({
  rock = '#6b6660', moss = '#4c6b2f', sand = '#c9b48a',
  scale = 0.35, bumpStrength = 0.6, mossAmount = 0.85, sandLevel = 0.6,
}: WeatheredRockOptions = {}) {
  const params = {
    rock:         uniform(new Color(rock)),
    moss:         uniform(new Color(moss)),
    sand:         uniform(new Color(sand)),
    scale:        uniform(scale),
    bumpStrength: uniform(bumpStrength),
    mossAmount:   uniform(mossAmount),
    sandLevel:    uniform(sandLevel),
  }

  // World-space lookups: no UVs needed, so any generated mesh can wear this material.
  // For objects that move, swap positionWorld for positionLocal so the pattern travels with them.
  const p      = positionWorld.mul(params.scale)
  const strata = toUnit(mx_fractal_noise_float(p, 5, 2, 0.5)) // broad shapes, 0..1
  const grain  = toUnit(mx_fractal_noise_float(p.mul(9), 3, 2, 0.5)) // fine grain, 0..1
  const pits   = smoothstep(0, 0.18, mx_worley_noise_float(p.mul(2.2))) // 0 inside a pit
  const relief = strata.mul(0.6).add(grain.mul(0.15))
  const height = relief.add(pits.mul(0.25))

  // Moss sits on upward faces, broken up by noise. Sand takes over near the waterline.
  const upward   = smoothstep(0.55, 0.9, normalWorld.y)
  const mossMask = upward.mul(smoothstep(0.35, 0.65, strata)).mul(params.mossAmount)
  const aboveSea = smoothstep(params.sandLevel.sub(0.3), params.sandLevel.add(0.5), positionWorld.y)
  const sandMask = aboveSea.oneMinus()

  const rockTone  = mix(0.55, 1.15, strata).mul(mix(0.6, 1, pits))
  const rockColor = params.rock.mul(rockTone)
  const mossColor = params.moss.mul(grain.add(0.4))
  const surface   = mix(mix(rockColor, mossColor, mossMask), params.sand, sandMask)

  const material         = new MeshStandardNodeMaterial()
  material.colorNode     = surface
  material.roughnessNode = mix(mix(0.72, 0.95, mossMask), 0.9, sandMask)
  material.metalnessNode = float(0)
  material.aoNode        = mix(0.55, 1, pits)
  material.normalNode    = heightBump(height, params.bumpStrength.mul(aboveSea))

  return { material, params, dispose: () => material.dispose() }
}
// perf: 1 material shared by all rock meshes. Fragment cost medium (3 noise lookups, 11 octaves total).
// No textures, so memory is the shader only. Drop `grain` on the mobile tier.
