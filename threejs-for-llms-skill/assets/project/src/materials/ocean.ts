// src/materials/ocean.ts
import { Color, MeshStandardNodeMaterial } from 'three/webgpu'
import type { ColorRepresentation, Node } from 'three/webgpu'
import {
  Fn, cameraFar, cameraNear, float, linearDepth, mix, positionGeometry, smoothstep,
  transformNormalToView, uniform, vec2, vec3, viewportLinearDepth,
} from 'three/tsl'
import { fresnel } from '../shaders/fresnel'
import { shaderTime } from '../systems/shader-clock'
import { mulberry32 } from '../utils/rng'


type OceanOptions = {
  shallow?:    ColorRepresentation
  deep?:       ColorRepresentation
  waveCount?:  number // unrolled at build time; 4 mobile, 8 desktop
  amplitude?:  number // world units, height of the largest wave
  wavelength?: number // world units, length of the largest wave
  clarity?:    number // world units of water you can see through
  seed?:       number
}

export function createOceanMaterial ({
  shallow = '#3fb8a6', deep = '#06283a',
  waveCount = 8, amplitude = 0.22, wavelength = 14, clarity = 3.5, seed = 7,
}: OceanOptions = {}) {
  const params = {
    shallow:   uniform(new Color(shallow)),
    deep:      uniform(new Color(deep)),
    amplitude: uniform(amplitude),
    clarity:   uniform(clarity),
    speed:     uniform(1),
  }

  // Wave set generated in JS from a seed. The JS loop inside waveHeight runs once at build time
  // and unrolls into straight-line shader code, so there is no per-pixel loop cost.
  const rng   = mulberry32(seed)
  const waves = Array.from({ length: waveCount }, (_, i) => {
    const angle  = (rng() - 0.5) * 1.6
    const length = wavelength / (1 + i * 0.75)
    return {
      direction: vec2(Math.cos(angle), Math.sin(angle)),
      k:         Math.PI * 2 / length,
      weight:    1 / (1 + i * 1.3),
      speed:     Math.sqrt(9.81 * Math.PI * 2 / length), // deep-water dispersion
    }
  })
  const weightSum = waves.reduce((sum, wave) => sum + wave.weight, 0)

  const waveHeight = Fn(([ xz ]: [ Node<'vec2'> ]) => {
    const height = float(0).toVar()
    const clock  = shaderTime.mul(params.speed)
    for (const wave of waves) {
      const phase = xz.dot(wave.direction).mul(wave.k)
        .add(clock.mul(wave.speed))
      height.addAssign(phase.sin().mul(wave.weight / weightSum))
    }
    return height.mul(params.amplitude)
  })

  // The plane is authored in XZ with y up (geometry.rotateX(-PI / 2)).
  const xz  = positionGeometry.xz
  const eps = 0.08
  const h   = waveHeight(xz)
  const hx  = waveHeight(xz.add(vec2(eps, 0)))
  const hz  = waveHeight(xz.add(vec2(0, eps)))

  // Water thickness in world units: opaque scene depth behind the surface minus surface depth.
  const depthRange = cameraFar.sub(cameraNear)
  const thickness  = viewportLinearDepth.sub(linearDepth()).mul(depthRange)
  const depthFade  = smoothstep(0, params.clarity, thickness)
  const foam       = smoothstep(0, 0.35, thickness).oneMinus()
    .mul(0.8)
  const rim  = fresnel(float(4))
  const body = mix(0.55, 0.96, depthFade)

  // transparent: the mesh draws after the opaque pass, so the depth behind it is readable.
  const material        = new MeshStandardNodeMaterial({ transparent: true })
  material.positionNode = vec3(positionGeometry.x, h, positionGeometry.z)
  material.normalNode   = transformNormalToView(vec3(h.sub(hx), eps, h.sub(hz)).normalize())
  material.colorNode    = mix(mix(params.shallow, params.deep, depthFade), vec3(1), foam)
  material.opacityNode  = body.add(foam).add(rim.mul(0.3))
    .saturate()
  material.roughnessNode = mix(0.06, 0.5, foam)
  material.metalnessNode = float(0)

  return { material, params, dispose: () => material.dispose() }
}
// perf: 1 draw call. Vertex cost is 3 wave evaluations of `waveCount` sines. Fragment cost medium:
// the normal is evaluated per pixel for crisp highlights. Needs the opaque depth copy (one extra blit per frame).
