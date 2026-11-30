# Stack, version facts and context

The model's training data is dominated by legacy three.js: `WebGLRenderer`, `ShaderMaterial` with GLSL strings,
`EffectComposer`. Left alone it blends those with the node-based stack and produces code that fails at import or
renders black. The fix is context and process, not a cleverer prompt.

## The modern stack (r187)

The pinned release is r187 (`three@0.187.0`, npm 2026-10-30). The node-based stack is three entry points:
`three/webgpu`, `three/tsl` and `three/addons/tsl/*`.

| Layer | Use | Import from |
|---|---|---|
| Renderer | `WebGPURenderer`, then `await renderer.init()` | `three/webgpu` |
| Materials | `MeshStandardNodeMaterial`, `MeshPhysicalNodeMaterial`, `MeshBasicNodeMaterial`, `SpriteNodeMaterial` | `three/webgpu` |
| Shaders | TSL `Fn()` graphs assigned to slots such as `colorNode`, `positionNode` | `three/tsl` |
| Post-processing | `RenderPipeline` + `pass()` + effect nodes | `three/webgpu`, `three/tsl`, `three/addons/tsl/display/*` |
| GPU simulation | `instancedArray()` + `Fn().compute(count)` + `renderer.compute()` | `three/tsl` |
| Timing | `Timer` (call `update()` once per frame), or the frame loop's delta | `three/webgpu` |
| Debugging | `renderer.inspector = new Inspector()` | `three/addons/inspector/Inspector.js` |

`WebGPURenderer` defaults to WebGPU and falls back to a WebGL 2 backend when WebGPU is missing; `forceWebGL: true`
forces the fallback for testing. `ShaderMaterial`, `RawShaderMaterial`, `onBeforeCompile()` and `EffectComposer` are
not supported on it, so legacy shader code must be ported to TSL.

Two caveats. The manual still calls `WebGPURenderer` experimental, and the official `llms.txt` names `WebGLRenderer`
the default, with `WebGPURenderer` for TSL, compute and node materials. This skill needs all three, so
`WebGPURenderer` is the baseline.

## Version facts (renames and removals that post-date most training data)

Source: the three.js migration guide. Deprecations warn for about 10 releases before removal, so old names often still
run and hide the drift. On r187, `PI2`, `label` and `directionToColor` are all still exported, so an export-list check
alone does not catch them; this table does.

| Release | npm date | Change |
|---|---|---|
| r187 | 2026-10-30 | TSL math operands are implicitly coerced to the broader common type. Custom lights register with `CustomLight.registerNode()`. |
| r186 | 2026-09-08 | `PCFSoftShadowMap` removed for `WebGPURenderer`; `PCFShadowMap` is soft. `Object3D` gains `dispose()`. |
| r185 | 2026-06-25 | `directionToColor()` is now `packNormalToRGB()`. With `SkinnedMesh`, use `positionGeometry` in `positionNode`. `AnamorphicNode` removed. |
| r183 | 2026-02-18 | `PostProcessing` renamed `RenderPipeline`. `Clock` deprecated for `Timer`. `WebGLCubeRenderTarget` replaced by `CubeRenderTarget`. |
| r182 | 2025-12-10 | `colorBufferType` renamed `outputBufferType`. |
| r181 | 2025-10-31 | `renderAsync()` and `computeAsync()` deprecated; call `render()` and `compute()` after init. TSL `PI2` renamed `TWO_PI`. GTAO output is in the `r` channel. |
| r180 | 2025-09-03 | `DepthOfFieldNode` has a new implementation and API. `RGBELoader` deprecated for `HDRLoader`. |
| r179 | 2025-08-01 | TSL `label()` renamed `setName()`. `TRAAPassNode` is now `TRAANode`. |

If the project pins a newer release than r187, re-read the migration guide for the releases in between before
trusting this table.

## Context pack

Before writing a line, have four kinds of context: the pinned stack block, live docs, ground truth from the
installed package, and the project's own primitives.

| Put in context | Why | Where it comes from |
|---|---|---|
| Stack block | Stops the drift to legacy APIs | The block in SKILL.md plus the version table above |
| Official LLM feed | Short index and rules written for models | `https://threejs.org/docs/llms.txt` |
| Full inline docs | Complete API and TSL text for retrieval | `https://threejs.org/docs/llms-full.txt` (~379,000 characters) |
| TSL reference | Exact `Fn`, `If`, `Loop`, slot and node names | `https://threejs.org/docs/TSL.html` |
| Installed source | Ground truth for effect signatures | `node_modules/three/examples/jsm/tsl/display/*.js` |
| Export list | Kills hallucinated imports | `npm run exports` (see `assets/project/scripts/dump-tsl-exports.ts`) |
| Project primitives | Reuse instead of duplicates | File tree plus existing factory signatures |

Attach `llms.txt` always. Attach the TSL reference for shader tasks. Use `llms-full.txt` through retrieval or grep;
it is too large to paste per request. When web fetch is available, fetch the live pages rather than trusting this
file's summary.

In an agentic setup the installed package beats any doc. Effect signatures live in JSDoc above each export, so one
grep answers "what are the arguments of `dof()`" for the pinned version:

```sh
grep -n "^export const" node_modules/three/examples/jsm/tsl/display/*.js
```

On r187 `three/tsl` exports 819 names. Post effects such as `bloom`, `dof`, `ao`, `fxaa` and `film` are not among
them; they live in `three/addons/tsl/display/*`. `curlNoise` is not exported at all.

## One prompt, one truth

Two system prompts that disagree (one allows R3F, the other forbids it; one bans GLSL while its samples ship GLSL
`ShaderPass` code) make a model oscillate. Merge them into one prompt on the stack block. Keep the system prompt
short: long samples belong in reference files or retrievable docs that load only when the task needs them.

## Samples teach too

Every code sample in a prompt or skill is a few-shot example, so a broken sample teaches the bug. Real cases found in
older prompts: an fbm sample that called `float()` and `Loop()` without importing them; a sprite batch that used
`positionLocal`, `cameraProjectionMatrix` and `cameraViewMatrix` without imports; a loop sample calling
`renderAsync()`, which the model then repeated in every file. Run every sample through the gates in
`validation.md` before it ships, and re-run them when three.js is upgraded.

## Failure modes

Stale or invented APIs a model reaches for most, each checked against the installed r187 package.

| The model writes | What happens on r187 | Write instead |
|---|---|---|
| `renderer.renderAsync()`, `renderer.computeAsync()` | Deprecated since r181, logs a warning | `render()` and `compute()` after `await renderer.init()` |
| `new PostProcessing(renderer)` | Renamed in r183, kept as a deprecated wrapper | `new RenderPipeline(renderer)` |
| `EffectComposer`, `ShaderPass`, `UnrealBloomPass`, `BokehPass` | Only work with `WebGLRenderer` | Node effects from `three/addons/tsl/display/` |
| GLSL strings in `ShaderPass` or `ShaderMaterial` | Not supported by `WebGPURenderer` | A TSL `Fn()`, as in `src/post/passes/glitch.ts` |
| `new Clock()` | Deprecated since r183 | `Timer`, or the frame loop's own delta |
| `PCFSoftShadowMap` | Removed for `WebGPURenderer` in r186 | `PCFShadowMap` |
| `renderer.capabilities.getMaxAnisotropy()` | `WebGPURenderer` has no `capabilities` property | `renderer.getMaxAnisotropy()` |
| `RGBELoader` | Deprecated since r180 | `HDRLoader` from `three/addons/loaders/HDRLoader.js` |
| `DataTexture3D` | Not exported | `Data3DTexture` |
| `curlNoise(p)` | Not exported from `three/tsl` | `mx_noise_vec3(p)` as a flow field, or your own `Fn` |
| `total = total.add(x)` inside `Loop` | A JS reassignment, not a shader assignment | `.toVar()`, then `.addAssign(x)` |
| `AnaglyphEffect`, `StereoEffect` | Only work with `WebGLRenderer` | `anaglyphPass()`, `stereoPass()` |
| `Lensflare` | Only works with `WebGLRenderer` | `LensflareMesh` from `three/addons/objects/LensflareMesh.js`, or `lensflare()` as a post node |
| `import { bloom } from 'three/tsl'` | Not exported there | `three/addons/tsl/display/BloomNode.js` |
| `Fn(([ p ]) => ...)` in TypeScript | `tsc` error TS2488 with `@types/three` 0.187 | Annotate the tuple: `([ p ]: [ Node<'vec3'> ])` |
| `chromaticAberration(node, strength)` | Throws when the shader builds (`center = null` default) | Add `vec2(0.5)` as the centre |
| `smoothstep(1, 0, x)` | Undefined in GLSL when the first edge is not below the second | `smoothstep(0, 1, x).oneMinus()` |
| TSL `time` for motion that must pause | Jumps after a pause and ignores fps caps | A uniform fed by the frame loop (`shaderTime`) |
| Several `render()` calls in one animation frame | Passes and effects update once per frame id | One render per frame |
| `generateObject`, `tool({ parameters })` | Deprecated since AI SDK 6; the second fails `tsc` on `ai` 7 | `generateText` with `Output.object`, and `inputSchema` |
| React Three Fiber, drei | Outside the pinned stack | Vanilla three.js factories |
