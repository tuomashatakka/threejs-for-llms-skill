// src/systems/loop.ts
import { frameLoopManager } from '@tuomashatakka/canvas-loop-framecapper'
import { setShaderClock } from './shader-clock'


const subscribers       = new Set<FrameTickFn>()
const ctx: FrameContext = { delta: 0, elapsed: 0, frame: 0 }

export type FrameContext = { delta: number, elapsed: number, frame: number }
type FrameTickFn = (ctx: FrameContext) => void

type RenderLoopOptions = {
  render:  () => void // pipeline.render() or renderer.render(scene, camera)
  fpsCap?: number
}

function tick (delta: number, elapsed: number) {
  ctx.delta   = delta
  ctx.elapsed = elapsed
  ctx.frame += 1
  setShaderClock(elapsed, delta)
  for (const cb of subscribers)
    cb(ctx)
}

// The manager's first tick after resume() can report a slightly negative delta, so clamp both values.
function onManagerTick (manager: typeof frameLoopManager) {
  tick(Math.max(manager.deltaTime, 0), Math.max(manager.totalTime, 0))
}

// Subscribe a system. Runs in subscription order, so add simulation before the render callback.
export function onFrame (cb: FrameTickFn) {
  subscribers.add(cb)
  return () => {
    subscribers.delete(cb)
  }
}

// Live loop, driven by the shared frameLoopManager. Returns a stop function.
export function startRenderLoop ({ render, fpsCap = 0 }: RenderLoopOptions) {
  const offRender = onFrame(render)
  if (fpsCap > 0)
    frameLoopManager.setFixedFrameRate(fpsCap)
  frameLoopManager.registerSyncCallback(onManagerTick)
  frameLoopManager.resume()
  return () => {
    offRender()
    frameLoopManager.unregisterSyncCallback(onManagerTick)
    frameLoopManager.pause()
  }
}

// Fixed-step tick for tests and screenshots: same input, same frame. Does not start the live loop.
export function stepFrame (delta: number) {
  tick(delta, ctx.elapsed + delta)
}
