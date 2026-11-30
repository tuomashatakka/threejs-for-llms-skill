# Prompt templates

Four prompts cover the loop: plan, build, recipe and repair. Each assumes the stack block from SKILL.md is already in
the system prompt. Use them when driving another model, or as the checklist for your own work in each step.

## 1. Scene plan, no code

```text
Plan a three.js scene for this brief. Do not write code yet.

Brief: <what the viewer should see and feel, in two or three sentences>
Target: <mobile | desktop | high-end>, <fps>
Existing modules: <paste the file tree and each factory's signature>

Return:
1. Feature list. For each: name, kind (custom mesh, instanced field, particles, material, post effect),
   count estimate, and which existing module it reuses or which new file it needs.
2. Where each motion runs: vertex stage, fragment stage, compute pass or JavaScript.
3. Lighting: environment source, sun direction, shadow range in world units.
4. Post chain in order, with the tier at which each effect switches on.
5. Budget: expected draw calls and triangles per frame, against <limits>.
6. Open questions, at most three.
```

## 2. One module

```text
Write one module: <path>. Follow the plan item below and nothing else.

Plan item: <paste the feature>
Signatures it must match: <paste the factories it calls and the ones that call it>

Rules:
- One exported factory, one typed options object with defaults.
  It returns { object or material, params, update?, dispose }.
- Tunable values are TSL uniforms in `params`.
- Motion reads `shaderTime` and `shaderDelta` from systems/shader-clock, never TSL `time`.
- All randomness comes from mulberry32(seed).
- No allocation in anything called per frame. Scratch objects live at module scope.
- Type every Fn parameter as a tuple, for example ([ p ]: [ Node<'vec3'> ]).
- Keep smoothstep edges ascending and invert with oneMinus().
- Before using a TSL or addon name, check llm/context/tsl-exports.txt or grep the addon source.
- End with a `// perf:` comment: draw calls, fragment cost class, memory.

Then list every three.js name you used that you did not verify, or say "none".
```

The last line produces a short list of names to verify by hand first.

## 3. Material recipe

```text
Design a surface material as recipe data for this schema:
<paste src/llm/recipe-schema.ts>

Brief: <the look, the size of the object in world units, how it should change over time>
Constraints: at most <N> nodes, at most <M> noise nodes, 1 to 3 uniform nodes with sensible min and max.

Return the JSON object only.
```

## 4. Repair from a report

```text
The module below failed validation. Fix the cause, not the symptom.

Module: <path and current source>
Report: <paste the tsc output, the eslint output, or the JSON from validate/render-check.mjs>
Screenshot: <attach dist/check-<backend>-<tier>.png when the report says black, flat or blown out>

Rules:
- Change the smallest amount of code that fixes the report.
- If an API you used does not exist in the pinned version, say which one and what replaced it.
- Do not weaken the check, the budget or the types to make it pass.
```
