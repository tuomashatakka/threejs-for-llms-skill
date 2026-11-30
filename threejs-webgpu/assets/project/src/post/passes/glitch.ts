// src/post/passes/glitch.ts
import type { Node } from 'three/webgpu'
import { Fn, convertToTexture, floor, hash, screenUV, step, vec2, vec4 } from 'three/tsl'
import { shaderTime } from '../../systems/shader-clock'


type GlitchOptions = {
  blockSize?: number // blocks across the screen
  rate?:      number // pattern changes per second
}

// Block displacement + RGB split, written as a node graph instead of a GLSL ShaderPass.
// `intensity` 0 leaves the image untouched, so the effect can stay in the chain and be ramped.
export function glitch (input: Node, intensity: Node<'float'>, { blockSize = 28, rate = 12 }: GlitchOptions = {}) {
  const source = convertToTexture(input) // gives the effect a texture it can sample at shifted UVs

  return Fn(() => {
    const block     = floor(screenUV.mul(vec2(blockSize, blockSize * 0.4)))
    const frame     = floor(shaderTime.mul(rate))
    const roll      = hash(block.x.add(block.y.mul(57)).add(frame.mul(131))) // 0..1 per block per tick
    const threshold = intensity.mul(0.4).oneMinus()
    const active    = step(threshold, roll)
    const shift     = roll.sub(threshold).mul(0.3)
      .mul(active)
    const split = intensity.mul(0.004).add(shift.abs().mul(0.15))

    const red   = source.sample(screenUV.add(vec2(shift.add(split), 0))).r
    const green = source.sample(screenUV.add(vec2(shift, 0))).g
    const blue  = source.sample(screenUV.add(vec2(shift.sub(split), 0))).b
    return vec4(red, green, blue, 1)
  })()
}
// perf: 1 extra fullscreen pass, 3 texture taps. Fragment cost cheap.
