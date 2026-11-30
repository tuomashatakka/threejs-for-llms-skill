# Single-file HTML delivery

For a chat artifact, a CodePen-style demo or anything that must open without a build step. Not part of the source
guide; built and tested for this skill on r187 (headless Chrome 158, software rendering: all modules resolved, one
shared core, 20 frames in 60 s, zero errors or warnings).

## Preferred: author in TypeScript, bundle to one page

Write the scene as normal modules in a copy of `assets/project/` (so every gate in `validation.md` still applies),
then:

```sh
npm run build:single                       # src/main.ts -> dist/single.html
node scripts/build-single-file.mjs src/other-entry.ts dist/other.html
```

`scripts/build-single-file.mjs` bundles and minifies the entry with esbuild, inlines project code and small packages
(the frame-loop package included), keeps `three` external, and writes a page with an import map to a pinned CDN
build. The sample island scene comes out at 27 KB.

## The import map

```html
<script type="importmap">
{
  "imports": {
    "three":         "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.webgpu.js",
    "three/webgpu":  "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.webgpu.js",
    "three/tsl":     "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.tsl.js",
    "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/"
  }
}
</script>
```

- Map bare `three` to the **WebGPU** build. `three.webgpu.js` and `three.tsl.js` both import `three.core.js`, and
  classic addons (`ImprovedNoise`, loaders) import `'three'`; with this map everything shares one core. Mapping
  `three` to `three.module.js` also shares the core but pulls in the WebGL renderer for nothing.
- Pin an exact version everywhere, the same one as `package.json`. Never `@latest` or a range.
- jsDelivr's `/npm/` path is allowed by claude.ai's published-artifact policy; esm.sh and unpkg are not. Prefer it.
- Keep the page chrome minimal: a `<main>` that fills the viewport, a canvas with `touch-action: none`, and let
  `observeResize` size the drawing buffer from the container.

## Hand-written single file (when there is no build step)

Write a `<script type="module">` that imports from `three/webgpu`, `three/tsl` and `three/addons/...` through the
same map, and inline the baseline modules as plain JS (drop the type annotations; TSL `Fn` tuple types are a
TypeScript concern only). Keep every other rule: `await renderer.init()`, one render per animation frame, the shader
clock instead of TSL `time`, dispose what you allocate. You lose the type gate, so check imports against the export
list by hand.

## Testing a single page

Serve the HTML from a local HTTP server (module scripts do not load from `file://`), open it in headless Chrome with
the flags from `validate/render-check.mjs`, and collect `pageerror` and console errors and warnings. Count
`requestAnimationFrame` callbacks with an init script to prove the loop runs. Do not rely on `page.screenshot()` of a
live software-rendered scene (it times out); for an image, use the harness.
