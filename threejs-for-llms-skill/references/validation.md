# Validation loop

Accept generated code only after it passes five gates, and hand the failures back to the model as text. All commands
run from a copy of `assets/project/` after `npm install`.

| Gate | Command | What it catches |
|---|---|---|
| Types | `npm run typecheck` (`tsc --noEmit`, strict) | Untyped `Fn` parameters, wrong node types, stale API shapes |
| Lint | `npm run lint` (`@tuomashatakka/eslint-config` 4.2.0) | Style, declaration order, complexity above 14 |
| Logic without a GPU | `npm test` (esbuild bundle + `node --test`) | NaN vertices, bad winding, invalid recipes, mixer timing |
| Render | `npm run check -- <tier>` on WebGPU and WebGL 2 | Shader build errors, black or flat frames |
| Budget | the same script, from `renderer.info` | Draw calls and triangles over the tier limit |

`npm run check` needs Chrome: `npx playwright install chrome` (Playwright's `channel: 'chrome'`). It works in a Linux
sandbox with software rendering (SwiftShader for both Vulkan/WebGPU and ANGLE/WebGL).

## How the render check works

`validate/harness.ts` (bundled to `dist/harness.js`) runs in the page: it creates the renderer with
`forceWebGL` set from the query string, sets `renderer.info.autoReset = false`, builds the scene, then renders three
fixed-step frames (`stepFrame(1 / 30)`), one per `requestAnimationFrame`. The last frame goes into a `RenderTarget`
in `NoColorSpace` (the pipeline already output display-referred colour) and is read back with
`readRenderTargetPixelsAsync`. It reports draw calls, triangles and render calls read **before** the readback, a
luminance summary and a PNG.

`validate/render-check.mjs` serves `dist/`, launches headless Chrome with the SwiftShader flags, runs both backends,
writes `dist/check-<backend>-<tier>.png`, judges each report and exits non-zero on failure. Its JSON is the message to
paste back to the model (template 4).

Judging: mean luminance < 8 → black; > 247 → blown out; max − min < 24 → flat ("the scene is probably not
visible"); any console error or page error; any budget metric over its tier limit.

| Tier | Draw calls | Triangles |
|---|---|---|
| mobile | 30 | 500,000 |
| desktop | 45 | 2,000,000 |
| high-end | 60 | 4,000,000 |

Triangles are summed over every pass in a frame, including shadow and pre-pass.

## Results for the sample project

Measured on r187 at 1280×720 with software rendering. The source guide measured on Chrome 153; this skill's build
re-ran it on Chrome 158 and got identical structure, with luminance within one step:

| Tier | Draw calls | Triangles | Render calls | Mean luminance, WebGPU / WebGL 2 |
|---|---|---|---|---|
| mobile | 22 | 247,018 | 16 | 176 / 176 |
| desktop | 30 | 1,187,168 | 19 | 175 / 175 |
| high-end | 40 | 2,265,994 | 29 | 178 / 178 |

All six runs: no console errors, no failures. Run times on the software rasteriser: about 50 s (mobile), 100 s
(desktop) and 150 s (high-end) for both backends. Reference frames for each tier (WebGPU) are in `assets/reference-frames/`; compare a new frame against them by eye
or with a tolerance. Use those numbers as the regression baseline: a change that moves
draw calls or triangles without a reason in its `// perf:` note needs one.

## What the loop caught

Each of these compiled, or looked right in review, before the check ran.

| Problem | Caught by | Fix |
|---|---|---|
| `Fn(([ p ]) => ...)` without parameter types | tsc | Tuple annotation with `Node<'type'>` |
| `chromaticAberration(node, strength)` threw at shader build | Render, console error | Pass `vec2(0.5)` as the centre |
| WebGPU canvas screenshot was black while the frame was correct | Luminance check | Read back through a `RenderTarget` |
| Washed-out frame from encoding sRGB twice | Looking at the image | Keep the readback target in `NoColorSpace` when the pipeline calls `renderOutput()` |
| Flat grey frame and 1 draw call when three renders ran in one task | Luminance and budget checks | One render per animation frame |
| Camera crash on a negative first `deltaTime` | Live run, console error | Clamp in the loop, positive modulo on the path |
| Effect render targets left after `pipeline.dispose()` | `renderer.info.memory` before and after | Dispose pass and effect nodes explicitly |
| Analytic sky clipped to white | Looking at the image | Exposure 0.5 |

## Limits of this check

- **Compare frames with a tolerance, not a hash.** Two runs with identical inputs differed by a mean of 1.95/255 per
  channel (8 at most), because film grain and the sky's clouds use the engine's own clock. WebGPU and WebGL 2 frames
  of the same input differed by a mean of 2.33, with 4.3% of pixels more than 8 apart.
- **It does not measure speed.** One desktop-tier readback took about 27 s on the software rasteriser. Draw calls and
  triangles are structural budgets; frame time needs a real GPU.
- **No physical device was tested.** The mobile tier is a budget, not a measured frame rate.
- **A luminance check cannot judge beauty.** It rejects black, blown-out and flat frames. Art direction still needs
  the screenshot in front of a person or a vision model — view the PNG.
- **Screenshots of a live page time out.** On software rendering a continuously animating page never settles, so
  `page.screenshot()` on the live scene times out. Use the harness (fixed-step frames, readback) for images; for a
  live page, check for errors and count `requestAnimationFrame` callbacks instead.
