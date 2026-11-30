// validate/harness.ts: in-page half of the render check, bundled to dist/harness.js
import { NoColorSpace, RenderTarget } from 'three/webgpu'
import { createScene } from '../src/create-scene'
import type { QualityTier } from '../src/post/create-pipeline'
import { createRenderer } from '../src/renderer/create-renderer'
import { onFrame, stepFrame } from '../src/systems/loop'


const FRAMES = 3
const STEP   = 1 / 30

function nextAnimationFrame () {
  return new Promise(resolve => {
    requestAnimationFrame(resolve)
  })
}

function summarize (pixels: ArrayLike<number>) {
  let sum   = 0,
    low     = 255,
    high    = 0,
    samples = 0
  for (let i = 0; i < pixels.length; i += 4 * 97) {
    const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3
    sum += value
    low = Math.min(low, value)
    high = Math.max(high, value)
    samples += 1
  }
  return { mean: Math.round(sum / samples), min: Math.round(low), max: Math.round(high) }
}

function toPng (pixels: ArrayLike<number>, width: number, height: number, bottomUp: boolean) {
  const canvas  = document.createElement('canvas')
  canvas.width  = width
  canvas.height = height

  const context = canvas.getContext('2d')
  if (!context)
    return ''

  const image = context.createImageData(width, height)
  for (let row = 0; row < height; row++) {
    const source = (bottomUp ? height - 1 - row : row) * width * 4
    for (let i = 0; i < width * 4; i++)
      image.data[row * width * 4 + i] = pixels[source + i]
  }
  context.putImageData(image, 0, 0)
  return canvas.toDataURL('image/png')
}

export async function renderCheck (canvas: HTMLCanvasElement, backend: string, tier: QualityTier) {
  const { width, height } = canvas
  const renderer          = await createRenderer({ canvas, forceWebGL: backend === 'webgl' })
  renderer.setPixelRatio(1)
  renderer.setSize(width, height, false)
  renderer.info.autoReset = false // we reset once per frame, so counts cover every pass

  const world = createScene(renderer, { tier, aspect: width / height })
  onFrame(world.update)

  // The pipeline already outputs display-referred colour, so the readback target stays in NoColorSpace.
  const target              = new RenderTarget(width, height)
  target.texture.colorSpace = NoColorSpace

  for (let frame = 1; frame <= FRAMES; frame++) {
    // The renderer advances its frame id once per animation frame. Passes and effects update once per
    // frame id, so several render() calls in one task would redraw only the final quad.
    await nextAnimationFrame()
    stepFrame(STEP) // fixed step: same input, same frame
    renderer.info.reset()
    renderer.setRenderTarget(frame === FRAMES ? target : null)
    world.post.render()
  }

  const { drawCalls, triangles, frameCalls } = renderer.info.render // read before the readback adds its own draw
  renderer.setRenderTarget(null)

  // Read back through the render target. A WebGPU canvas screenshot can come back black in headless Chrome.
  const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height)
  world.dispose()
  target.dispose()

  return {
    backend:     'isWebGPUBackend' in renderer.backend ? 'webgpu' : 'webgl2',
    tier,
    drawCalls,
    triangles,
    renderCalls: frameCalls,
    luminance:   summarize(pixels),
    png:         toPng(pixels, width, height, backend === 'webgl'),
  }
}
