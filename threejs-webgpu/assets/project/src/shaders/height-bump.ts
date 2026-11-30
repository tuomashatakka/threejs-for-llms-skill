// src/shaders/height-bump.ts
import type { Node } from 'three/webgpu'
import { Fn, faceDirection, normalView, positionView, vec2 } from 'three/tsl'

// Perturbs the view-space normal from any procedural height node, no UVs or normal map needed.
// Same derivative method the engine's bumpMap() uses, minus the texture requirement.
export const heightBump = /* @__PURE__ */ Fn(([ height, strength ]: [ Node<'float'>, Node<'float'> ]) => {
  const dHdxy  = vec2(height.dFdx(), height.dFdy()).mul(strength)
  const sigmaX = positionView.dFdx().normalize()
  const sigmaY = positionView.dFdy().normalize()
  const r1     = sigmaY.cross(normalView)
  const r2     = normalView.cross(sigmaX)
  const det    = sigmaX.dot(r1).mul(faceDirection)
  const grad   = det.sign().mul(dHdxy.x.mul(r1).add(dHdxy.y.mul(r2)))
  return det.abs().mul(normalView)
    .sub(grad)
    .normalize()
})
