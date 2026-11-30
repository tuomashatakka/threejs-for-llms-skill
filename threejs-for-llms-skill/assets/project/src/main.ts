// src/main.ts
import { createScene } from './create-scene'
import type { QualityTier } from './post/create-pipeline'
import { createRenderer } from './renderer/create-renderer'
import { onFrame, startRenderLoop } from './systems/loop'
import { observeResize } from './systems/resize'


const canvas = document.querySelector('canvas')
if (!canvas?.parentElement)
  throw new Error('main: expected a <canvas> inside a container element')

const renderer   = await createRenderer({ canvas })
const world      = createScene(renderer, { tier: pickTier(), seed: 1 })
const stopResize = observeResize(renderer, world.camera, canvas.parentElement)
const offUpdate  = onFrame(world.update) // simulation first
const stopLoop   = startRenderLoop({ render: world.post.render }) // draw last

function pickTier (): QualityTier {
  if (matchMedia('(pointer: coarse)').matches)
    return 'mobile'
  return navigator.hardwareConcurrency >= 12 ? 'high-end' : 'desktop'
}

export function teardown () {
  stopLoop()
  offUpdate()
  stopResize()
  world.dispose()
  renderer.dispose()
}
