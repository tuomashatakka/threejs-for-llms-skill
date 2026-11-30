// src/post/create-pipeline.ts
import { RenderPipeline } from 'three/webgpu'
import type { Camera, Node, Scene, WebGPURenderer } from 'three/webgpu'
import {
  Fn, builtinAOContext, emissive, mrt, normalView, output, pass, renderOutput, screenUV, smoothstep, uniform, vec2,
} from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { chromaticAberration } from 'three/addons/tsl/display/ChromaticAberrationNode.js'
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js'
import { film } from 'three/addons/tsl/display/FilmNode.js'
import { fxaa } from 'three/addons/tsl/display/FXAANode.js'
import { glitch } from './passes/glitch'


const DEFAULTS: Required<PipelineOptions> = {
  tier:          'desktop',
  bloomStrength: 0.7,
  bloomRadius:   0.5,
  focusDistance: 40,
  focalLength:   70,
  bokehScale:    1.2,
  aberration:    0.15,
  grain:         0.035,
  vignette:      0.6,
  glitch:        0,
}

// A custom effect is a TSL function. This one returns a 0..1 mask to multiply into the HDR image.
const vignetteMask = /* @__PURE__ */ Fn(([ amount ]: [ Node<'float'> ]) => {
  const falloff = smoothstep(0.25, 0.85, screenUV.sub(0.5).length()).oneMinus()
  return falloff.mul(amount).add(amount.oneMinus())
})

export type QualityTier = 'mobile' | 'desktop' | 'high-end'

export type PipelineOptions = {
  tier?:          QualityTier
  bloomStrength?: number
  bloomRadius?:   number
  focusDistance?: number // world units along the view direction
  focalLength?:   number // world units of sharp range around the focus
  bokehScale?:    number
  aberration?:    number
  grain?:         number
  vignette?:      number
  glitch?:        number // 0 leaves the glitch pass out of the chain
}

type Disposable = { dispose: () => void }

// Ambient occlusion from a normal + depth pre-pass, applied inside lighting instead of multiplied on top.
function addAmbientOcclusion (scene: Scene, camera: Camera, scenePass: ReturnType<typeof pass>): Disposable[] {
  const prePass = pass(scene, camera)
  prePass.setMRT(mrt({ output: normalView }))

  const aoPass           = ao(prePass.getTextureNode('depth'), prePass.getTextureNode(), camera)
  aoPass.resolutionScale = 0.5
  scenePass.contextNode  = builtinAOContext(aoPass.getTextureNode().sample(screenUV).r)
  return [ prePass, aoPass ]
}

export function createPipeline (renderer: WebGPURenderer, scene: Scene, camera: Camera, overrides: PipelineOptions = {}) {
  const options  = { ...DEFAULTS, ...overrides }
  const { tier } = options
  const params   = {
    focusDistance: uniform(options.focusDistance),
    focalLength:   uniform(options.focalLength),
    bokehScale:    uniform(options.bokehScale),
    aberration:    uniform(options.aberration),
    grain:         uniform(options.grain),
    vignette:      uniform(options.vignette),
    glitch:        uniform(options.glitch),
  }

  const pipeline                = new RenderPipeline(renderer)
  pipeline.outputColorTransform = false // tone mapping is placed by hand below

  // Beauty pass. The second render target collects emissive light only, for selective bloom.
  const scenePass = pass(scene, camera)
  scenePass.setMRT(mrt({ output, emissive }))

  const owned: Disposable[] = [ scenePass ] // pipeline.dispose() does not free effect render targets

  if (tier !== 'mobile')
    owned.push(...addAmbientOcclusion(scene, camera, scenePass))

  // Linear HDR chain: bloom, lens vignette, then lens effects.
  const glow = bloom(scenePass.getTextureNode('emissive'), options.bloomStrength, options.bloomRadius, 0)
  owned.push(glow)

  let hdr: Node = scenePass.getTextureNode('output').add(glow)
    .mul(vignetteMask(params.vignette))

  if (tier === 'high-end') {
    const blurred = dof(hdr, scenePass.getViewZNode(), params.focusDistance, params.focalLength, params.bokehScale)
    owned.push(blurred)
    hdr = blurred
  }
  if (tier !== 'mobile')
    hdr = chromaticAberration(hdr, params.aberration, vec2(0.5)) // r187: the documented `center = null` default throws
  if (options.glitch > 0)
    hdr = glitch(hdr, params.glitch)

  // Display chain: tone map + sRGB first, then the effects that expect display-referred colour.
  pipeline.outputNode = film(fxaa(renderOutput(hdr)), params.grain)

  const dispose = () => {
    for (const node of owned)
      node.dispose()
    pipeline.dispose()
  }

  return { pipeline, params, bloom: glow, render: () => pipeline.render(), dispose }
}
// perf: mobile = 1 scene pass + bloom. desktop adds a second scene pass (pre-pass) + half-res GTAO.
// high-end adds DoF. Fragment cost class: mobile medium, desktop expensive, high-end very expensive.
