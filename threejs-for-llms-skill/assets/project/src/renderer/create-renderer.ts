// src/renderer/create-renderer.ts
import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace, WebGPURenderer } from 'three/webgpu'


type RendererOptions = {
  canvas:         HTMLCanvasElement
  antialias?:     boolean
  pixelRatioMax?: number
  forceWebGL?:    boolean
  exposure?:      number // an analytic sky is very bright; 0.5 keeps it from clipping
}

export async function createRenderer ({
  canvas, antialias = false, pixelRatioMax = 2, forceWebGL = false, exposure = 0.5,
}: RendererOptions) {
  const renderer = new WebGPURenderer({ canvas, antialias, forceWebGL })
  await renderer.init() // mandatory before render(), compute() or PMREM use

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatioMax))
  renderer.toneMapping         = ACESFilmicToneMapping
  renderer.toneMappingExposure = exposure
  renderer.outputColorSpace    = SRGBColorSpace
  renderer.shadowMap.enabled   = true
  renderer.shadowMap.type      = PCFShadowMap // soft since r182; PCFSoftShadowMap is gone on WebGPU
  return renderer
}
