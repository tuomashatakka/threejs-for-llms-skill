// src/scene/terrain/height.ts
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'


export type HeightSampler = (x: number, z: number) => number

type HeightOptions = {
  seed?:       number
  amplitude?:  number // peak height in world units
  frequency?:  number // base noise frequency
  octaves?:    number
  islandSize?: number // radius where land sinks below y = 0
}

// One CPU height function shared by the terrain mesh and by everything placed on it.
export function createHeightSampler ({
  seed = 1, amplitude = 9, frequency = 0.03, octaves = 5, islandSize = 34,
}: HeightOptions = {}): HeightSampler {
  const noise = new ImprovedNoise()
  const ox    = seed * 17.13
  const oz    = seed * 91.7
  return (x, z) => {
    let sum = 0,
      amp   = 1,
      freq  = frequency,
      norm  = 0
    for (let o = 0; o < octaves; o++) {
      sum += amp * noise.noise(x * freq + ox, o * 3.7, z * freq + oz)
      norm += amp
      amp *= 0.5
      freq *= 2
    }

    const falloff = Math.min(1, Math.hypot(x, z) / islandSize) ** 2
    return (sum / norm * 0.5 + 0.5) * amplitude * (1 - falloff) - 2.5 * falloff
  }
}
