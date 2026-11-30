// scripts/dump-tsl-exports.ts: write the real export list for the model to check against
import { mkdir, writeFile } from 'node:fs/promises'
import * as TSL from 'three/tsl'
import * as THREE from 'three/webgpu'


await mkdir('llm/context', { recursive: true })
await writeFile('llm/context/tsl-exports.txt', Object.keys(TSL).sort()
  .join('\n'))
await writeFile('llm/context/webgpu-exports.txt', Object.keys(THREE).sort()
  .join('\n'))
