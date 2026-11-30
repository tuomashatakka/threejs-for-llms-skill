// src/llm/generate-recipe.ts
import { Output, generateText } from 'ai'
import type { LanguageModel } from 'ai'
import { shaderRecipeSchema } from './recipe-schema'


const SYSTEM = [
  'You design surface materials for three.js as a small node graph.',
  'Return only the structured object. Every id you reference must exist in `nodes`.',
  'Build with few nodes: reuse a noise node instead of declaring it twice.',
  'Keep smoothstep edges in ascending order (lo < hi) and invert with oneMinus when needed.',
  'Expose 1 to 3 `uniform` nodes for the values an artist would want to tune.',
].join('\n')

type GenerateRecipeOptions = {
  model: LanguageModel // any AI SDK provider model, for example google('<model id>')
  brief: string
  seed?: number
}

export async function generateRecipe ({ model, brief, seed = 1 }: GenerateRecipeOptions) {
  const { output } = await generateText({
    model,
    seed,
    system: SYSTEM,
    prompt: `Material brief: ${brief}`,
    output: Output.object({ schema: shaderRecipeSchema }),
  })
  return output // already validated against the schema by the SDK
}
