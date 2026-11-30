# threejs-for-llms-skill

A Claude skill for writing, porting, reviewing and validating modern vanilla three.js on the node-based stack:
`WebGPURenderer` with its WebGL 2 fallback, TSL shaders, node materials, `RenderPipeline` post-processing and GPU
compute, pinned to three r187 and TypeScript. It replaces the older `threejs-scenes` skill.

Built from the field guide *Modern three.js + TSL with LLMs* (Nov 2026): pin the stack, attach current docs, and
render and check every output before accepting it.

## Install

**claude.ai / Claude app:** download `threejs-for-llms-skill.zip` from the latest
[release](https://github.com/tuomashatakka/threejs-for-llms-skill/releases) (or build it with
`scripts/package-skill.sh`), then Customize › Skills › + › Create skill › Upload a skill. Turn off `threejs-scenes`,
and delete any copy installed under the skill's earlier name `threejs-webgpu`, so only one of them triggers. Skills
enabled there also sync to Claude Code.

**Claude Code only:** copy the `threejs-for-llms-skill/` folder to `~/.claude/skills/` (or a project's `.claude/skills/`).

## Layout

```text
threejs-for-llms-skill/
  SKILL.md                 stack block, top mistakes, workflow, module contract, index
  references/              loaded on demand: versions, TSL, geometry, motion, lighting and post,
                           LLM generation, prompt templates, validation, single-file delivery
  assets/project/          verified r187 TypeScript project: 28 src modules, render-check harness,
                           Node logic tests, export dump, single-file builder, example recipe
  assets/reference-frames/ verified frame per quality tier
scripts/package-skill.sh   builds dist/threejs-for-llms-skill.zip without node_modules or build output
```

## Develop

```sh
cd threejs-for-llms-skill/assets/project
npm ci
npm run typecheck && npm run lint && npm test
npx playwright install chrome && npm run check -- desktop   # headless render check, WebGPU + WebGL 2
```

CI runs types, lint and the Node tests on every push and uploads the packaged skill as a build artifact. Pushing a
`v*` tag also publishes a release with the zip attached. Re-run the render check locally before tagging; it needs
Chrome and takes a few minutes per tier on software rendering.

Upgrading three.js: bump `three` and `@types/three` together, run `npm run exports` and
`scripts/grep-effect-signatures.sh`, read the migration guide for the releases in between, then update
`references/stack-and-versions.md` and re-run every gate.
