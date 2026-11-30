# TSL shader patterns

A TSL shader is a JavaScript function that returns a node graph. Six rules prevent most mistakes.

| You want | Write | Not |
|---|---|---|
| Math | `a.mul(b).add(c)` | `a * b + c` |
| A per-pixel branch | `If(cond, () => { })` inside `Fn`, or `select(cond, a, b)` | JS `if` or `?:`, which run once at build time |
| A GPU loop | `Loop(count, ({ i }) => { })` | JS `for`, unless you want it unrolled at build time |
| Mutation | `const v = x.toVar()` then `v.addAssign(y)` | `v = v.add(y)` inside `If` or `Loop` |
| A dynamic index | `array.element(i)` | `array[i]` |
| Typed parameters | `Fn(([ p ]: [ Node<'vec3'> ]) => p.mul(2))` | `Fn(([ p ]) => p.mul(2))` |

Rows one to five come from the TSL reference. Row six is a TypeScript fact: with `@types/three` 0.187 the untyped
form fails `tsc` with *Type 'NodeBuilder' must have a '[Symbol.iterator]()' method* (TS2488). Import `Node` as a type
from `three/webgpu`.

Style notes from the official feed: prefer method chaining, pass plain numbers as function arguments, keep `float()`
for chain starts and direct slot assignment, and use `.toVar()` only when a real variable is needed.

Keep `smoothstep` edges ascending and invert with `.oneMinus()`. Mark module-level `Fn` helpers
`/* @__PURE__ */` so bundlers can drop unused ones.

## Three habits that make shaders better

**Use build-time JavaScript on purpose.** The ocean loops over a seeded JS array of waves inside `Fn`. The loop runs
once and emits straight-line shader code with no per-pixel loop cost. A JS `if` inside `Fn` likewise picks a branch
once, at build time — useful for tier switches, a bug when you meant a per-pixel branch.

**Reach for built-in noise.** `mx_fractal_noise_float`, `mx_worley_noise_float`, `mx_noise_float` and
`mx_noise_vec3` ship in `three/tsl`. Signed noise is -1..1; map it with `toUnit()`. `mx_worley_noise_float` returns
the distance to the nearest cell point, so it draws pits and cells, not crack lines. `curlNoise` does not exist.

**Shade in world space when there are no UVs.** Generated meshes rarely have good UVs; `positionWorld` lookups need
none. For objects that move, switch to `positionLocal` so the pattern travels with them.

## Material contract

Every material factory takes one typed options object with defaults and returns
`{ material, params, dispose }`. Tunables are `uniform()` nodes in `params`, so a GUI or the frame loop can change
them without rebuilding the shader. Motion reads `shaderTime` / `shaderDelta` from `src/systems/shader-clock.ts`,
never TSL `time` (see `motion.md`). End the file with a `// perf:` note.

## Reusable nodes (in `assets/project/src/shaders/`)

| File | What it gives you |
|---|---|
| `unit.ts` | `toUnit(signed)`: a plain JS helper (not `Fn`) that maps -1..1 to 0..1; inlined at build time |
| `fresnel.ts` | `fresnel(power)`: 0 facing the camera, 1 at grazing angles; view space, works on any mesh |
| `height-bump.ts` | `heightBump(height, strength)`: perturbs the view-space normal from any procedural height node with screen-space derivatives; no UVs or normal map needed |

## Sample materials (in `assets/project/src/materials/`)

**`weathered-rock.ts` — procedural rock, no textures, no UVs.** Three noise layers in world space (fbm strata, fine
grain, Worley pits) build a height that drives colour, AO and a `heightBump` normal. Moss sits on upward faces
(`normalWorld.y`), sand takes over near the waterline (`positionWorld.y`). Roughness, metalness and AO are nodes too.
Perf: one shared material, 3 noise lookups / 11 octaves; drop `grain` on mobile.

**`ocean.ts` — vertex waves, per-pixel normals, depth-aware colour.** A seeded set of deep-water sine waves is
unrolled at build time. `positionNode` displaces the grid; the normal comes from finite differences of the same
height function, evaluated per pixel for crisp highlights. Water thickness is
`viewportLinearDepth.sub(linearDepth()).mul(cameraFar.sub(cameraNear))` — the opaque depth already drawn behind the
surface minus the surface itself — and drives the colour fade and shoreline foam with no extra render pass. The
material must be `transparent: true` so it draws after the opaque pass and the depth behind it is readable. The plane
is authored in XZ with y up (`geometry.rotateX(-Math.PI / 2)`).

**`crystal.ts` — emissive bands per instance.** `hash(instanceIndex)` gives every instance its own tint and phase
without an extra attribute buffer. Bands climb `positionGeometry.y`; the emissive output feeds the emissive MRT
target, so only crystals bloom (see `lighting-and-post.md`). Physical material with clearcoat and iridescence.

Material values used throughout: metalness 0 for every dielectric (rock, water, grass, crystal; metals are 1).
Roughness: water 0.06, crystal 0.12, rock 0.72–0.95, grass 0.8.

## Porting legacy GLSL

| Legacy | TSL |
|---|---|
| `ShaderMaterial` with vertex/fragment strings | A `Mesh*NodeMaterial` with `positionNode`, `colorNode`, `normalNode`, `emissiveNode`, `opacityNode` … |
| `onBeforeCompile` string patching | Assign the slot you wanted to patch |
| `uniforms: { uTime: { value } }` | `const uTime = uniform(0)`; update `.value` |
| `varying` | Compute in the vertex-stage node; TSL inserts varyings (use `varying()` only to force one) |
| `gl_FragCoord`, `vUv` | `screenUV`, `uv()` |
| `texture2D(map, uv)` | `texture(map, uv)` or `node.sample(uv)` |
| A `ShaderPass` | A function from an input node to an output node; `convertToTexture(input)` when it must sample at shifted UVs (see `src/post/passes/glitch.ts`) |
