// src/shaders/unit.ts
import type { Node } from 'three/webgpu'

// Plain JS helper, not Fn(): it is inlined into the graph at build time. Maps -1..1 noise to 0..1.
export function toUnit (signed: Node<'float'>) {
  return signed.mul(0.5).add(0.5)
}
