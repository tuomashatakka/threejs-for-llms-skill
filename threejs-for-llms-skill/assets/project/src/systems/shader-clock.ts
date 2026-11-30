// src/systems/shader-clock.ts
// One clock for every shader. TSL's built-in `time` follows wall time between renders,
// so it ignores pause, fps caps and fixed-step screenshots. These uniforms follow the frame loop.
import { uniform } from 'three/tsl'


export const shaderTime = uniform(0)
export const shaderDelta = uniform(0)

export function setShaderClock (elapsed: number, delta: number) {
  shaderTime.value  = elapsed
  shaderDelta.value = delta
}
