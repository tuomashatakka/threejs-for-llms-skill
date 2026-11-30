// src/llm/recipe-schema.ts
import { z } from 'zod'


const ref = z.string().regex(/^[a-z][a-zA-Z0-9]*$/)
  .describe('id of another node in `nodes`')
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const arg = z.union([ ref, z.number() ]).describe('a node id or a literal number')

// The whole shader vocabulary. A name outside these enums cannot be produced, so it cannot be hallucinated.
export const recipeNodeSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('input'), name: z.enum([ 'positionWorld', 'positionLocal', 'normalWorld', 'uv', 'time', 'fresnel' ]) }),
  z.object({ op: z.literal('color'), hex }),
  z.object({ op: z.literal('uniform'), value: z.number(), min: z.number(), max: z.number() }),
  z.object({
    op:      z.literal('noise'),
    kind:    z.enum([ 'fbm', 'worley', 'perlin' ]),
    at:      ref,
    scale:   z.number().positive(),
    octaves: z.number().int()
      .min(1)
      .max(6)
      .default(4),
  }),
  z.object({ op: z.enum([ 'add', 'sub', 'mul', 'div', 'pow', 'min', 'max' ]), a: arg, b: arg }),
  z.object({ op: z.enum([ 'sin', 'abs', 'saturate', 'oneMinus', 'fract' ]), a: arg }),
  z.object({ op: z.literal('mix'), a: arg, b: arg, t: arg }),
  z.object({ op: z.literal('smoothstep'), lo: arg, hi: arg, x: arg }),
])

export const shaderRecipeSchema = z.object({
  name:        z.string().regex(/^[a-z][a-z0-9-]*$/),
  description: z.string().max(200),
  base:        z.enum([ 'standard', 'physical' ]),
  nodes:       z.record(ref, recipeNodeSchema),
  slots:       z.object({
    color:     ref,
    roughness: arg.optional(),
    metalness: arg.optional(),
    emissive:  ref.optional(),
    bump:      ref.optional().describe('a float height node; converted to a normal'),
  }),
})

export type RecipeNode = z.infer<typeof recipeNodeSchema>
export type ShaderRecipe = z.infer<typeof shaderRecipeSchema>
