# Generating three.js content with a model

Have the model fill a schema wherever its output is data, and keep free-form code generation for modules a person
will review.

| The model produces | Mechanism | What validates it |
|---|---|---|
| A scene plan: camera, lighting, features, tier | Structured output against a zod schema | The schema |
| A material, a placement or an effect chain | Recipe data, interpreted by fixed code | The schema, then the interpreter's own errors |
| A new module | Code generation (one module per request) | Types, lint, tests and the render check in `validation.md` |

## Recipes as data, not as TSL strings

A schema that stores each node as `recipe: z.string()` holding a TSL expression needs `eval` and lets the model name
functions that do not exist. `src/llm/recipe-schema.ts` closes the vocabulary instead: every operation is an enum
member of a discriminated union on `op`, so a hallucinated name fails validation with a path.

The vocabulary: `input` (`positionWorld`, `positionLocal`, `normalWorld`, `uv`, `time`, `fresnel`), `color` (hex),
`uniform` (value with min and max — becomes a tunable), `noise` (`fbm` | `worley` | `perlin`, with scale and 1–6
octaves), binary `add sub mul div pow min max`, unary `sin abs saturate oneMinus fract`, `mix`, `smoothstep`.
Arguments are a node id or a literal number. Slots: `color`, `roughness`, `metalness`, `emissive`, and `bump` (a
float height converted to a normal with `heightBump`). Base: `standard` or `physical`.

`src/llm/build-recipe-material.ts` turns validated recipe data into a node material: `shaderRecipeSchema.parse()`,
then a memoised recursive build with cycle detection, lookup tables for each op family, and `tunables` with getters
and setters wired to live uniforms. No `eval`, no generated source. It runs once at material creation, so the result
costs the same as a hand-written material. Extend the vocabulary by adding an enum member and a table entry together.

`assets/project/recipes/molten-rock.json` is a 19-node example (dark basalt, glowing ember pockets that pulse).
Verified behaviour (all in `npm test`):

| Input | Result |
|---|---|
| `molten-rock.json` | Builds a `MeshStandardNodeMaterial`; renders on both backends |
| A node with `op: 'curlNoise'` | Rejected: `nodes.swirl.op: Invalid discriminator value. Expected 'input' \| 'color' \| …` |
| A slot pointing at a missing id | `recipe "molten-rock": node "missing" is referenced but not defined` |
| Nodes that form a reference loop | `recipe "molten-rock": cycle through node "pulse"` |
| `tunables.heat.value = 9` | Updates the live uniform; `min` and `max` are ready for a GUI slider |

## Calling the model (AI SDK 7)

The current AI SDK is `ai` 7.0.186. `generateObject` has been deprecated since version 6 in favour of `generateText`
with `output: Output.object({ schema })`, and tools declare `inputSchema`, not `parameters`. `tool({ parameters })`
fails `tsc` on 7.0.186.

`src/llm/generate-recipe.ts` shows the call. It type-checks against `ai` 7.0.186 and `zod` 4.6.7 but has not been
executed (it needs a provider key). The model is a `LanguageModel` parameter on purpose — model names change faster
than this skill; never hard-code one.

```ts
const { output } = await generateText({
  model, seed, system: SYSTEM,
  prompt: `Material brief: ${brief}`,
  output: Output.object({ schema: shaderRecipeSchema }),
})
```

The system prompt for recipes is five lines: return only the object; every referenced id must exist; reuse noise
nodes; keep smoothstep edges ascending and invert with `oneMinus`; expose 1 to 3 uniforms an artist would tune.

**Determinism.** Store the brief, the seed, the model id and the schema version next to every generated recipe or
plan, so a regeneration can be diffed.

## Generation workflow

Split the work into a plan the model fills as data, code that arrives one module at a time, and gates that decide
acceptance. A failed gate sends its own report back into the next prompt; nothing is accepted on a compile alone.

1. **Brief.** The look, the quality tier and the budget, in two or three sentences.
2. **Plan.** Structured output, no code: features, where each motion runs, lighting, post chain, expected draw
   calls. (Template 1 in `prompt-templates.md`.)
3. **Choose data or code per item.** Materials, placements and effect chains come back as recipe data. New geometry
   builders and systems come back as one module each.
4. **Generate one module.** One factory, typed options, uniforms in `params`, a `dispose` and a `// perf:` note.
   (Template 2.)
5. **Run the gates.** Types, lint, Node tests, the render check on both backends, then the budget.
6. **Repair from the report.** Paste the tool output and the screenshot back. (Template 4.)
7. **Accept.** Store the brief, seed, model id and schema version beside any generated data.
