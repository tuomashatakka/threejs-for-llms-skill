// src/shaders/fresnel.ts
import type { Node } from 'three/webgpu'
import { Fn, normalView, positionViewDirection } from 'three/tsl'

// 0 facing the camera, 1 at grazing angles. View space, so it works on any mesh.
export const fresnel = /* @__PURE__ */ Fn(([ power ]: [ Node<'float'> ]) =>
  normalView.dot(positionViewDirection).saturate()
    .oneMinus()
    .pow(power))
