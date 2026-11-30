// scripts/build-single-file.mjs: node scripts/build-single-file.mjs [entry] [out]
// Bundles a TypeScript entry into one self-contained HTML page. Project code and small packages are
// inlined; three.js stays external and loads from a pinned CDN build through an import map.
import { writeFile } from 'node:fs/promises'
import { build } from 'esbuild'


const THREE = 'https://cdn.jsdelivr.net/npm/three@0.187.0'
const entry = process.argv[2] ?? 'src/main.ts'
const out   = process.argv[3] ?? 'dist/single.html'

const result = await build({
  entryPoints: [ entry ],
  bundle:      true,
  format:      'esm',
  target:      'es2022',
  minify:      true,
  write:       false,
  external:    [ 'three', 'three/*' ],
})
const code = result.outputFiles[0].text.replaceAll('</script', '<\\/script')

// "three" maps to the WebGPU build too: both builds share three.core.js, so classic addons that
// import 'three' (ImprovedNoise, loaders) and node code from 'three/webgpu' see one copy of the core.
const importMap = {
  imports: {
    'three':         `${THREE}/build/three.webgpu.js`,
    'three/webgpu':  `${THREE}/build/three.webgpu.js`,
    'three/tsl':     `${THREE}/build/three.tsl.js`,
    'three/addons/': `${THREE}/examples/jsm/`,
  },
}

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>scene</title>
<style>
  html, body { margin: 0; height: 100%; background: #0b0d10; overflow: hidden }
  main { position: fixed; inset: 0 }
  canvas { display: block; width: 100%; height: 100%; touch-action: none }
</style>
<script type="importmap">${JSON.stringify(importMap)}</script>
</head>
<body>
<main><canvas></canvas></main>
<script type="module">${code}</script>
</body>
</html>
`
await writeFile(out, html)
console.log(`${out}: ${(html.length / 1024).toFixed(0)} KB, three.js from ${THREE}`)
