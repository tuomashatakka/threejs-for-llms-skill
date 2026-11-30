// src/scene/dust/create-dust.ts
import { AdditiveBlending, Color, Sprite, SpriteNodeMaterial } from 'three/webgpu'
import type { ColorRepresentation, WebGPURenderer } from 'three/webgpu'
import {
  Fn, TWO_PI, hash, instanceIndex, instancedArray, mx_noise_vec3, smoothstep, uniform, uv, vec3,
} from 'three/tsl'
import { toUnit } from '../../shaders/unit'
import { shaderDelta, shaderTime } from '../../systems/shader-clock'


type DustOptions = {
  count?:   number
  bounds?:  number // half-size of the simulation box
  centerY?: number
  color?:   ColorRepresentation
  size?:    number
}

// GPU particles: positions live in a storage buffer and never touch the CPU after init.
export function createDust (renderer: WebGPURenderer, {
  count = 20000, bounds = 26, centerY = 5, color = '#ffe9b8', size = 0.07,
}: DustOptions = {}) {
  const params = {
    speed: uniform(0.6),
    color: uniform(new Color(color)),
    size:  uniform(size),
  }

  const positions = instancedArray(count, 'vec3')

  const init = Fn(() => {
    const p = vec3(hash(instanceIndex), hash(instanceIndex.add(count)), hash(instanceIndex.add(count * 2)))
    positions.element(instanceIndex).assign(p.sub(0.5).mul(bounds * 2))
  })().compute(count)
  renderer.compute(init)

  const simulate = Fn(() => {
    const p    = positions.element(instanceIndex)
    const flow = mx_noise_vec3(p.mul(0.18).add(shaderTime.mul(0.05))) // smooth 3D flow field
    p.addAssign(flow.add(vec3(0.15, 0.05, 0)).mul(params.speed)
      .mul(shaderDelta))
    p.assign(p.add(bounds).mod(bounds * 2)
      .sub(bounds)) // wrap inside the box
  })().compute(count)

  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending })
  const phase    = hash(instanceIndex).mul(TWO_PI)
  const twinkle  = toUnit(phase.add(shaderTime.mul(2)).sin())
  const disc     = smoothstep(0.1, 0.5, uv().sub(0.5)
    .length()).oneMinus()
  const variance = hash(instanceIndex.add(7)).mul(0.8)
    .add(0.4)
  material.positionNode = positions.toAttribute().add(vec3(0, centerY, 0))
  material.scaleNode    = params.size.mul(variance)
  material.colorNode    = params.color
  material.opacityNode  = disc.mul(twinkle.mul(0.56).add(0.24))

  const sprite         = new Sprite(material)
  sprite.count         = count
  sprite.frustumCulled = false

  return {
    object:  sprite,
    params,
    update:  () => renderer.compute(simulate),
    dispose: () => {
      material.dispose()
      init.dispose()
      simulate.dispose()
    },
  }
}
// perf: 1 draw call + 1 compute dispatch per frame. 20 000 particles = 240 KB of storage.
// Fragment cost is overdraw: keep `size` small or lower `count` on mobile.
