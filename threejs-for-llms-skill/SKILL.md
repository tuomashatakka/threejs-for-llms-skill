---
name: threejs-for-llms-skill
description: >
  Write, port, review and validate modern vanilla three.js on the node-based stack: WebGPURenderer (with its automatic
  WebGL 2 fallback), TSL shaders, node materials, RenderPipeline post-processing and GPU compute, pinned to three r187
  and TypeScript. Use it whenever a request involves three.js or 3D in the browser in any form: scenes, procedural or
  custom geometry, terrain, instancing or BatchedMesh, grass, particles, shaders or materials, water, sky, lighting
  and shadows, bloom, depth of field, chromatic aberration, glitch, film grain, god rays, lens flares, SSR, anaglyph or
  stereo, camera paths, animation clips, performance and draw-call budgets, or a black or broken three.js canvas. Also
  use it to port legacy code (ShaderMaterial, GLSL strings, onBeforeCompile, EffectComposer, ShaderPass, Clock,
  renderAsync) to TSL, to generate three.js content with an LLM (scene plans, material recipes as schema data, AI SDK
  calls), and to set up headless render checks. Supersedes the older threejs-scenes skill.
---

# three.js on WebGPU + TSL

A model writes good modern three.js when three things hold: **the version is pinned, current docs are in context, and
every output is rendered and checked before it is accepted.** Training data is dominated by legacy three.js
(`WebGLRenderer`, GLSL `ShaderMaterial`, `EffectComposer`); left alone it blends those with the node-based stack and
produces code that fails at import or renders black. Everything below serves one of the three conditions.

## The stack (pinned — do not deviate)

```text
STACK (pinned, do not deviate)
- three@0.187.0 (r187). Vanilla three.js, TypeScript. No react-three-fiber, no drei.
- Renderer: WebGPURenderer from 'three/webgpu'. `await renderer.init()` before first use.
  WebGL 2 fallback is automatic. Call renderer.render() and renderer.compute() (the *Async forms are deprecated).
- Shaders: TSL only, from 'three/tsl'. Node materials only (MeshStandardNodeMaterial, MeshPhysicalNodeMaterial,
  MeshBasicNodeMaterial, SpriteNodeMaterial). Never ShaderMaterial, onBeforeCompile, GLSL or WGSL strings.
- Post: RenderPipeline + pass() + effect nodes from 'three/addons/tsl/display/*'. Never EffectComposer or ShaderPass.
- Timing: Timer, not Clock. Shader motion reads the loop-driven shaderTime/shaderDelta uniforms, not TSL `time`.
- TSL rules: operators are methods (.add .mul .sub .div). Per-pixel branches use If()/select(), loops use Loop(),
  mutation uses .assign()/.addAssign() on a .toVar(). A JS `if` inside Fn() runs once at build time.
- Before using any TSL or addon name, confirm it exists in the export list or the addon source.
  If it is missing, say so. Do not invent a replacement.
- Every module: one typed factory, one options object with defaults, returns { object, update?, dispose }.
```

If the user's project pins a different three.js version, use theirs, then check `references/stack-and-versions.md`
and the migration guide for every release in between. When web access is available, read
`https://threejs.org/docs/llms.txt` (always) and `https://threejs.org/docs/TSL.html` (shader work) instead of
trusting recall.

## The mistakes that matter most

| Never | Instead |
|---|---|
| `renderAsync()` / `computeAsync()`, rendering before `init()` | `await renderer.init()`, then `render()` / `compute()` |
| `EffectComposer`, `ShaderPass`, `UnrealBloomPass`, `new PostProcessing()` | `RenderPipeline` + node effects from `three/addons/tsl/display/` |
| `import { bloom } from 'three/tsl'` | `three/addons/tsl/display/BloomNode.js` (post effects are not in `three/tsl`) |
| `curlNoise`, invented TSL names | `mx_noise_vec3`, `mx_fractal_noise_float`, `mx_worley_noise_float`; check the export list |
| `Fn(([ p ]) => …)` in TypeScript | `Fn(([ p ]: [ Node<'vec3'> ]) => …)` — the untyped form fails `tsc` (TS2488) |
| `v = v.add(x)` inside `If` / `Loop`, JS `if` for per-pixel logic | `.toVar()` + `.addAssign()`, `If()` / `select()` |
| `chromaticAberration(node, strength)` | pass `vec2(0.5)` as the centre — the null default throws on r187 |
| `smoothstep(1, 0, x)` | `smoothstep(0, 1, x).oneMinus()` |
| TSL `time` for motion | `shaderTime` from the frame loop (TSL `time` jumps after a pause) |
| Several `render()` calls per animation frame | exactly one; passes update once per frame id |
| `PCFSoftShadowMap`, `Clock`, `RGBELoader` | `PCFShadowMap`, `Timer`, `HDRLoader` |
| `pipeline.dispose()` alone | also dispose every pass and effect node (they own render targets) |
| `generateObject`, `tool({ parameters })` (AI SDK) | `generateText` + `Output.object({ schema })`, `inputSchema` |

The full table, with the release each change landed in, is in `references/stack-and-versions.md`.

## How to work a request

1. **Question or build?** Answer conceptual questions directly, using the references for facts. For anything that
   produces code, continue.
2. **Load only the references the task needs** (index below). Shader work → `tsl.md`. New scene → `motion.md` for the
   baseline, plus what the scene contains.
3. **Reuse before writing.** `assets/project/` is a complete, verified r187 project. Copy and adapt its modules
   rather than re-deriving them; read the file with `view` first.
4. **Plan before code** for anything bigger than one module: features, where each motion runs (vertex, fragment,
   compute, JS), lighting, post chain per tier, expected draw calls and triangles.
5. **One module at a time**, each following the contract below.
6. **Run the gates** whenever a shell is available (`references/validation.md`): types, lint, Node tests, the
   headless render check on both backends, the budget. Feed failures back as text and fix the cause, not the
   symptom; never weaken a check, budget or type to pass. View the PNG — luminance cannot judge beauty.
7. **Deliver**: a TypeScript project (copy `assets/project/`), or one HTML page for chat artifacts and demos
   (`references/single-file.md`). State which gates ran and which did not.

## Module contract

- One exported factory with one typed options object and defaults; returns `{ object | material, params,
  update?, dispose }`.
- Tunable values are TSL `uniform()`s in `params`; JS-side tunables never require a shader rebuild.
- All randomness from `mulberry32(seed)`; same seed, same output.
- No allocation in anything called per frame; scratch objects live at module scope.
- Whoever allocates returns the `dispose` (geometries, materials, textures, compute nodes, render targets).
- End with a `// perf:` comment: draw calls, fragment cost class, memory.
- House style: `@tuomashatakka/eslint-config` (no semicolons, single quotes, aligned keys and assignments).

## References

| File | Read when |
|---|---|
| `references/stack-and-versions.md` | Any version question, porting legacy code, building a context pack or system prompt, reviewing for stale APIs |
| `references/tsl.md` | Writing or porting shaders and materials; TSL rules, noise, world-space shading, the sample materials |
| `references/geometry.md` | Custom meshes, terrain, instancing choice, the geometry gate |
| `references/motion.md` | Renderer setup, frame loop, shader clock, resize, disposal; vertex animation, compute particles, camera paths, clips |
| `references/lighting-and-post.md` | Sky, environment, sun and shadows, fog, tone mapping; the post pipeline and the r187 effect catalogue |
| `references/llm-generation.md` | Generating content with a model: schemas vs code, the recipe vocabulary and interpreter, AI SDK 7, the workflow |
| `references/prompt-templates.md` | Driving another model: plan, module, recipe and repair prompts |
| `references/validation.md` | Running the gates, render-check details, budgets, baseline numbers, what the checks cannot see |
| `references/single-file.md` | Shipping one self-contained HTML page with a pinned import map |

## Assets: the verified sample project (`assets/project/`)

An island scene (terrain, procedural rock, animated ocean, up to 90,000 grass blades, compute dust, crystals, full
post chain) in 28 `src` files plus tests and tooling. `package.json` pins every version.

| Path | Contents |
|---|---|
| `src/renderer/`, `src/systems/` | Renderer, shader clock, frame loop, resize, lighting, clip player |
| `src/shaders/` | `toUnit`, `fresnel`, `heightBump` |
| `src/materials/` | Weathered rock, ocean, crystal |
| `src/scene/`, `src/camera/` | Height sampler, terrain and crystal geometry, grass, dust, path camera |
| `src/post/` | `RenderPipeline` chain with tiers, custom glitch effect |
| `src/llm/` | Recipe schema, recipe interpreter, AI SDK 7 call |
| `src/utils/` | `mulberry32`, geometry assert, dispose sweep |
| `src/create-scene.ts`, `src/main.ts` | Composition root and entry point |
| `validate/` | Render-check harness and runner, Node logic tests |
| `scripts/` | Export-list dump, effect-signature grep, single-file builder |
| `recipes/molten-rock.json` | Example material recipe |

`assets/reference-frames/` holds the verified frame for each tier, for comparing a new render by eye.

To use it: copy `assets/project/` to a working directory, `npm install`, then `npm run typecheck`, `npm run lint`,
`npm test`, `npx playwright install chrome` and `npm run check -- desktop`. Do not ship `node_modules` or `dist`.

**Verified for this skill** (r187, Node 22, Chrome 158, software rendering): strict `tsc` clean, lint clean, 9/9 Node
tests, render check passing on all three tiers on WebGPU and WebGL 2 with draw calls and triangles identical to the
source guide, and the single-file build loading and running with zero errors. `src/llm/generate-recipe.ts`
type-checks but has never been run against a provider.

## Outside this skill's samples

Isometric or orthographic cameras, voxel meshing, infinite or chunked worlds, pointer and touch camera controls, UI
overlays and glTF loading have no samples here. Build them with the same stack, contract and gates — never by
falling back to `WebGLRenderer`, GLSL or `EffectComposer`. For input: `pointer*` events only, `touch-action: none` on
the canvas, `setPointerCapture` on `pointerdown`, no allocation in move handlers.
