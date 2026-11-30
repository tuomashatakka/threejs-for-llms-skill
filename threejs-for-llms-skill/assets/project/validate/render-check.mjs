// validate/render-check.mjs: node validate/render-check.mjs [tier]
// Renders the scene headlessly on both backends and fails loudly, with a report a model can act on.
import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { chromium } from 'playwright'


const BUDGET = {
  'mobile':   { drawCalls: 30, triangles: 500_000 },
  'desktop':  { drawCalls: 45, triangles: 2_000_000 },
  'high-end': { drawCalls: 60, triangles: 4_000_000 },
}
const CHROME_FLAGS = [
  '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox',
]
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' }

const tier = process.argv[2] ?? 'desktop'
const root = join(process.cwd(), 'dist')

const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname
    const body = await readFile(join(root, path))
    response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' })
    response.end(body)
  }
  catch {
    response.writeHead(404).end()
  }
}).listen(0)

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: CHROME_FLAGS })
const results = []

function judge (report, consoleErrors) {
  const failures = [ ...report.errors ?? [], ...consoleErrors ]
  if (!report.luminance)
    return [ ...failures, 'no frame was produced' ]

  const { mean, min, max } = report.luminance
  if (mean < 8)
    failures.push(`frame is black (mean luminance ${mean})`)
  if (mean > 247)
    failures.push(`frame is blown out (mean luminance ${mean})`)
  if (max - min < 24)
    failures.push(`frame is flat (luminance ${min}..${max}); the scene is probably not visible`)
  for (const [ metric, limit ] of Object.entries(BUDGET[tier]))
    if (report[metric] > limit)
      failures.push(`${metric} ${report[metric]} is over the ${tier} budget of ${limit}`)
  return failures
}

for (const backend of [ 'webgpu', 'webgl' ]) {
  const page          = await browser.newPage()
  const consoleErrors = []
  page.on('pageerror', error => consoleErrors.push(String(error)))
  page.on('console', message => {
    if (message.type() === 'error')
      consoleErrors.push(message.text())
  })
  await page.goto(`http://localhost:${server.address().port}/index.html?backend=${backend}&tier=${tier}`)
  await page.waitForFunction(() => window.report, null, { timeout: 300_000 })

  const { png, ...report } = await page.evaluate(() => window.report)
  if (png)
    await writeFile(`dist/check-${backend}-${tier}.png`, Buffer.from(png.split(',')[1], 'base64'))
  results.push({ ...report, failures: judge(report, consoleErrors) })
  await page.close()
}

await browser.close()
server.close()
console.log(JSON.stringify(results, null, 2))
process.exitCode = results.some(result => result.failures.length > 0) ? 1 : 0
