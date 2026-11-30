# Motion, the frame loop and the shader clock

Put motion where it is cheapest: the vertex stage for crowds of similar things, a compute pass for particles, and
JavaScript only for the few objects that need logic.

| What moves | Where it runs | CPU work per frame | Sample |
|---|---|---|---|
| 40,000 grass blades | Vertex stage, `positionNode` | None | `src/scene/grass/create-grass.ts` |
| Ocean surface | Vertex stage plus per-pixel normals | None | `src/materials/ocean.ts` |
| Crystal light bands | Fragment stage | None | `src/materials/crystal.ts` |
| 20,000 dust motes | Compute pass on a storage buffer | One `renderer.compute()` call | `src/scene/dust/create-dust.ts` |
| Camera | JavaScript | One curve lookup | `src/camera/create-path-camera.ts` |
| Authored clips from glTF | `AnimationMixer` | Per animated bone | `src/systems/animation.ts` |

## Two facts about `positionNode`

- On an `InstancedMesh`, instancing is applied before `positionNode` runs: `positionLocal` already includes the
  instance matrix, while `positionGeometry` is the raw vertex. Use `positionGeometry.y` for "how far up the blade".
- On a `SkinnedMesh`, `positionLocal` inside `positionNode` no longer updates since r185; use `positionGeometry`.

## The baseline modules (in `assets/project/src/`)

Every scene starts from four modules: an initialised renderer, one shader clock, one frame loop and a resize
observer. `src/main.ts` wires them together.

**`renderer/create-renderer.ts`.** `new WebGPURenderer({ canvas, antialias, forceWebGL })`, then
`await renderer.init()` — mandatory before `render()`, `compute()` or any PMREM use. Pixel ratio capped at 2,
ACES filmic tone mapping, sRGB output, `PCFShadowMap`. `antialias` is off because the pipeline runs FXAA. Exposure
0.5 is measured: at 1.0 the analytic sky clipped to white.

**`systems/shader-clock.ts`.** Two uniforms, `shaderTime` and `shaderDelta`, set by the frame loop. TSL's built-in
`time` advances by wall time between renders, so it jumps by the whole pause after a pause and ignores fps caps and
fixed-step screenshots. Every shader in this skill reads `shaderTime` instead.

**`systems/loop.ts`.** The only driver is `frameLoopManager` from `@tuomashatakka/canvas-loop-framecapper`.
`onFrame(cb)` subscribes systems in order (simulation before the render callback); `startRenderLoop({ render,
fpsCap })` starts the live loop and returns a stop function; `stepFrame(delta)` ticks once for tests and
screenshots. Two lessons are built in:

- On version 1.0.0 the manager's first tick after `resume()` reported a negative `deltaTime` in two of three test
  runs (-1.1 ms and -15.5 ms): `resume()` stamps `performance.now()` and the first `requestAnimationFrame` timestamp
  is earlier. Unclamped, it crashed the path camera with a negative curve position. The loop clamps both values to
  ≥ 0; the lasting fix belongs in the package.
- Render once per browser animation frame. `WebGPURenderer` advances its frame id from its own animation loop, and
  passes and effects update once per frame id. Three `render()` calls in one task redrew only the final quad in
  testing (1 draw call instead of 30).

**`systems/resize.ts`.** A `ResizeObserver` on the canvas container, not `window`: it catches layout changes and
devtools docking. `renderer.setSize(w, h, false)` so the stylesheet owns the CSS size.

**`utils/dispose.ts`.** A last-resort traversal that disposes geometries and materials. Factories still return their
own `dispose()`: textures and storage buffers referenced inside node graphs are not reachable from a traversal.
`Object3D.dispose()` exists since r186, but geometries, materials and textures still need disposing separately. The
rule: whoever allocates returns the `dispose`.

## Samples

**Wind in the vertex stage (`create-grass.ts`).** One tapered 10-vertex blade, instanced. `positionNode` adds a
noise gust that drifts with the wind plus a per-instance flutter phase from `hash(instanceIndex)`, scaled by
`along²` so roots stay planted. Normals are forced up (`transformNormalToView(vec3(0, 1, 0))`) so blades light like
the ground. `StaticDrawUsage`, `frustumCulled = false` (one field-sized batch). 1 draw call, zero CPU work and zero
uploads per frame.

**Particles in a compute pass (`create-dust.ts`).** Positions live in `instancedArray(count, 'vec3')` and never touch
the CPU after init. An init kernel seeds them with `hash`; a simulate kernel advects them through an `mx_noise_vec3`
flow field scaled by `shaderDelta` and wraps them in a box with `.mod()`. A `Sprite` with `SpriteNodeMaterial` draws
them all: `positionNode = positions.toAttribute()`, `sprite.count = count`. `update()` is one `renderer.compute()`
call. Dispose the material and both compute nodes. The same code ran without errors on the WebGL 2 fallback, so no
separate CPU path is needed.

**Camera on a path (`create-path-camera.ts`).** A closed centripetal `CatmullRomCurve3`, sampled with
`MathUtils.euclideanModulo(elapsed / duration, 1)` (stays in 0..1 even for negative time), smoothed with
`1 - Math.exp(-stiffness * delta)` so the motion is identical at 30, 60 or 144 fps.

**Authored clips (`systems/animation.ts`).** glTF skeletal or keyframe clips stay on the CPU `AnimationMixer`, fed
the loop's delta. `play(name, fade)` crossfades; `dispose()` stops all actions and uncaches the root. A clip sliding
x from 0 to 2 over one second sits at x = 1 after `update(0.5)` (in `npm test`).

## Input (not covered by the source guide)

The guide ships no pointer controls. Keep the house rules for any you add: `pointer*` events only, never `mouse*` or
`touch*`; `touch-action: none` on the canvas; `setPointerCapture` on `pointerdown`; no allocation in move handlers.
