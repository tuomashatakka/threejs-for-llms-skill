# Lighting and post-processing

## Realism comes from lighting order, not more lights

Environment first, one sun with a tight shadow frustum, plausible material values, then tone mapping with a chosen
exposure. `src/systems/lighting.ts` does it in four steps:

1. **Analytic sky as the background.** `SkyMesh` from `three/addons/objects/SkyMesh.js` (the WebGPU sky addon; in
   r187 it also draws clouds). Scale 4000, turbidity 5, rayleigh 1.6, mie 0.004 / 0.82.
2. **The same sky, prefiltered, lights the scene.** `PMREMGenerator.fromScene()` on a scene holding only the sky,
   with the sun disc hidden while baking to avoid fireflies; assign to `scene.environment`. Shadows then fill with
   sky-coloured light.
3. **One `DirectionalLight` for the sun** with a tight shadow frustum.
4. **Aerial perspective:** `scene.fogNode = fog(color, rangeFogFactor(120, 1400))`. Fog is a node too.

| Lever | Setting used | Why |
|---|---|---|
| Environment light | PMREM of the sky, `environmentIntensity` 1 | Coloured fill and reflections for every PBR material |
| Sun | One `DirectionalLight`, intensity 3.2, elevation 22° | One shadow pass |
| Shadow frustum | 96 units wide, 2048 map (1024 on mobile) | Texel density decides shadow quality |
| Shadow type | `PCFShadowMap` | Soft by default; `PCFSoftShadowMap` was removed for `WebGPURenderer` in r186 |
| Shadow bias | None, `normalBias` 0.04 | r183 improved WebGPU shadows; the migration guide says reduce or remove bias |
| Tone mapping | ACES filmic, exposure 0.5 | Exposure 1.0 clipped the analytic sky to white |
| Ambient occlusion | GTAO through `builtinAOContext` | Feeds each material's own AO input instead of darkening the final image |
| Metalness | 0 for every dielectric | Dielectrics are 0, metals are 1 |

Asset rules: colour textures are `SRGBColorSpace`; data textures (normal, roughness, ORM) stay `NoColorSpace`. HDR
environment files load with `HDRLoader` (`three/addons/loaders/HDRLoader.js`); `RGBELoader` is deprecated since r180.

## The post pipeline (`src/post/create-pipeline.ts`)

Post-processing is a node graph on `RenderPipeline`: one beauty pass with extra render targets, effects composed as
function calls, and tone mapping placed exactly once. Chain order:

1. Scene pass with MRT `{ output, emissive }` — the second target collects emissive light only.
2. Ambient occlusion (desktop and up): a normal + depth pre-pass, `ao()` at half resolution, applied **inside
   lighting** via `scenePass.contextNode = builtinAOContext(aoTexture.sample(screenUV).r)`.
3. Bloom from the emissive target only — selective bloom with no layers or second scene render.
4. Lens vignette (a custom `Fn` mask multiplied into the HDR image).
5. Depth of field (high-end): `dof(hdr, scenePass.getViewZNode(), focusDistance, focalLength, bokehScale)`.
6. Chromatic aberration (desktop and up) — always pass `vec2(0.5)` as the centre.
7. Optional glitch (`src/post/passes/glitch.ts`; intensity 0 leaves it out).
8. `renderOutput()` — tone mapping + sRGB, once. Set `pipeline.outputColorTransform = false` so it is not applied
   twice.
9. FXAA, after `renderOutput()`, because it must be computed in sRGB.
10. Film grain.

Tiers: mobile = 1 scene pass + bloom; desktop adds the pre-pass and half-res GTAO; high-end adds DoF. Fragment cost:
mobile medium, desktop expensive, high-end very expensive.

### What the test runs taught

- **Dispose effect nodes yourself.** `pipeline.dispose()` frees only its own quad material. Pass, bloom, AO and DoF
  nodes each own render targets and have their own `dispose()`; the pipeline factory keeps them in an `owned` list.
  After `dispose()` on desktop, render targets fell from 19 to 3 and textures from 30 to 9.
- **Pass a centre to `chromaticAberration`.** On r187 the documented `center = null` default throws "Cannot read
  properties of null" when the shader builds.
- **Do arithmetic before the last effects.** With `@types/three` 0.187, `FXAANode` and `FilmNode` are typed as plain
  nodes without `.mul()` / `.add()`. Multiply on the pass texture, as the vignette does.
- **Update post uniforms from the scene.** The composition root sets `focusDistance` from the camera every frame.

## A custom effect in TSL

A post effect is a function from an input node to an output node. `src/post/passes/glitch.ts` replaces the RGB-shift
and block-displacement GLSL `ShaderPass`es: `convertToTexture(input)` gives it a texture it can sample at shifted
UVs, then a `Fn` computes block ids from `floor(screenUV * size)`, rolls a per-block `hash` each tick of
`shaderTime`, and samples r, g and b at split offsets. Cost: 1 extra fullscreen pass, 3 taps.

## Effects that ship with r187

Signatures copied from the installed addon sources, all under `three/addons/tsl/display/`. Re-grep them when the
version changes (`scripts/grep-effect-signatures.sh`).

| Effect | Call | File |
|---|---|---|
| Bloom | `bloom(node, strength, radius, threshold)` | `BloomNode.js` |
| Depth of field | `dof(node, viewZ, focusDistance, focalLength, bokehScale)` | `DepthOfFieldNode.js` |
| Ambient occlusion | `ao(depth, normal, camera)` | `GTAONode.js` |
| Chromatic aberration | `chromaticAberration(node, strength, center, scale)` | `ChromaticAberrationNode.js` |
| Film grain | `film(node, intensity, uv)` | `FilmNode.js` |
| God rays | `godrays(depth, camera, light)` | `GodraysNode.js` |
| Lens flare | `lensflare(node, params)` | `LensflareNode.js` |
| RGB shift | `rgbShift(node, amount, angle)` | `RGBShiftNode.js` |
| Motion blur | `motionBlur(node, velocity, samples)` | `MotionBlur.js` |
| Reflections | `ssr(color, depth, normal, options)` | `SSRNode.js` |
| Global illumination | `ssgi(beauty, depth, normal, camera)` | `SSGINode.js` |
| Colour grading | `lut3D(node, lut, size, intensity)` | `Lut3DNode.js` |
| Anti-aliasing | `fxaa(node)`, `smaa(node)`, `traa(beauty, depth, velocity, camera)` | `FXAANode.js`, `SMAANode.js`, `TRAANode.js` |
| Stereo | `anaglyphPass(scene, camera)`, `stereoPass(scene, camera)` | `AnaglyphPassNode.js`, `StereoPassNode.js` |
| Scene transition | `transition(a, b, mixTexture, mixRatio, threshold, useTexture)` | `TransitionNode.js` |

## Composition root (`src/create-scene.ts`)

Wires everything with a per-tier `COUNTS` table (grass, dust, wave count, terrain segments), one seeded RNG, one
height sampler shared by terrain, grass and crystal placement, and a `post` pipeline. `update()` moves the camera,
keeps DoF focused on the island and dispatches the dust compute. `dispose()` releases every part it created.
