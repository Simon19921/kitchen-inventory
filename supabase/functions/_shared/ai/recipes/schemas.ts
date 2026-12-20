// Recipes: what the AI must return (JSON Schema sent to the model, zod on the way back) and
// what the app sends. Snake_case on the wire to the model, as for photos and typed changes.
import { z } from 'zod'
import { LANGUAGES } from '../schemas.ts'

export const MEAL_TYPES = ['breakfast', 'lunch', 'supper', 'starter', 'dessert', 'snack'] as const
export type MealType = (typeof MEAL_TYPES)[number]
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]
/** The ready-made prompt buttons (Spec 5, owner addition 2026-12-18). */
export const PROMPT_KEYS = ['expiring', 'quick', 'freezer', 'leftovers', 'nocook'] as const
export type PromptKey = (typeof PROMPT_KEYS)[number]
/** Seasons and Québec holidays (M10, owner request 2026-12-17). The app offers the current
 *  season and the holidays in date order; the season comes from the app, not the server. */
export const OCCASIONS = ['winter', 'spring', 'summer', 'fall', 'christmas', 'newyear', 'valentine', 'sugar', 'easter', 'stjean', 'bbq', 'thanksgiving', 'halloween'] as const
export type Occasion = (typeof OCCASIONS)[number]
/** Default suggestions once the household has favorites (M7): from what you have, close to the
 *  favorites, and unlike them. */
export const SECTIONS = ['have', 'like', 'new'] as const
export type Section = (typeof SECTIONS)[number]

export const recipesJsonSchema = {
  type: 'object',
  properties: {
    recipes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: "Recipe name in the user's language." },
          meal_type: { type: 'string', enum: [...MEAL_TYPES] },
          total_minutes: { type: 'integer', description: 'Preparation plus cooking time, in minutes.' },
          difficulty: { type: 'string', enum: [...DIFFICULTIES] },
          servings: { type: 'integer' },
          ingredients: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string', description: "In the user's language." },
                quantity: { type: 'string', description: 'Amount with its unit, e.g. "250 g", "2", "1 tbsp". Metric.' },
                item_id: { type: 'string', description: 'id of the inventory item used for this ingredient. Leave out if the household does not have it.' },
                staple: { type: 'boolean', description: 'True for water, salt, pepper and cooking oil (assumed to be in every kitchen).' },
                substitute: { type: 'string', description: 'Only for an ingredient the household does not have: one common replacement, preferably an inventory item. Leave out if none.' },
                substitute_item_id: { type: 'string', description: 'id of the inventory item used as the substitute. Leave out if it is not in the inventory.' },
              },
              required: ['name'],
            },
          },
          steps: { type: 'array', items: { type: 'string' }, description: "Short steps in the user's language." },
          section: { type: 'string', enum: [...SECTIONS], description: 'Only when sections are asked for.' },
        },
        required: ['title', 'meal_type', 'total_minutes', 'difficulty', 'servings', 'ingredients', 'steps'],
      },
    },
  },
  required: ['recipes'],
} as const

const text = (max: number) => z.string().trim().min(1).max(max)
const optText = (max: number) =>
  z.string().trim().max(max).nullish().transform((v) => (v ? v : undefined))

export const ingredientOut = z.object({
  name: text(120),
  quantity: optText(40),
  item_id: optText(64),
  staple: z.boolean().nullish().transform((v) => v ?? false),
  substitute: optText(80),
  substitute_item_id: optText(64),
})
export const recipeOut = z.object({
  title: text(200),
  meal_type: z.enum(MEAL_TYPES).catch('supper'),
  total_minutes: z.number().int().min(1).max(24 * 60),
  difficulty: z.enum(DIFFICULTIES).catch('medium'),
  servings: z.number().int().min(1).max(50).catch(4),
  ingredients: z.array(ingredientOut).min(1).max(40),
  steps: z.array(text(600)).min(1).max(25),
  section: z.enum(SECTIONS).nullish().catch(undefined).transform((v) => v ?? undefined),
})
export const recipesOut = z.object({ recipes: z.array(recipeOut).max(10) })
export type RecipeOut = z.infer<typeof recipeOut>

// ---- Requests from the app ------------------------------------------------

const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/

export const suggestRecipesRequest = z
  .object({
    language: z.enum(LANGUAGES),
    /** The household asking; needed only when the person is in several. */
    household_id: z.uuid().optional(),
    /** suggest: the default suggestions; prompt: a ready-made prompt; chat: a typed request;
     *  ingredients: "Choose ingredients" → Suggest with the AI; occasion: a season or holiday;
     *  plan: the week plan generator (2026-12-19), `count` recipes for one meal. */
    mode: z.enum(['suggest', 'prompt', 'chat', 'ingredients', 'occasion', 'plan']),
    meal_type: z.enum(MEAL_TYPES),
    prompt_key: z.enum(PROMPT_KEYS).optional(),
    occasion: z.enum(OCCASIONS).optional(),
    text: z.string().trim().min(1).max(300).optional(),
    item_ids: z.array(z.uuid()).min(1).max(10).optional(),
    /** With ingredients: the site picked, searched on the web while the day's searches last. */
    site: z.string().max(100).regex(DOMAIN).optional(),
    max_minutes: z.number().int().min(5).max(24 * 60).optional(),
    difficulties: z.array(z.enum(DIFFICULTIES)).min(1).max(3).optional(),
    /** Pulled down to refresh: make new ones even if some are kept for today. */
    refresh: z.boolean().optional(),
    /** More suggestions (owner request 2026-12-19): the titles already on screen, to make
     *  different ones. The answer is not kept for the day (the kept one stays). */
    shown_titles: z.array(z.string().trim().min(1).max(200)).min(1).max(30).optional(),
    /** plan: how many recipes (one per day), at most 7 per request (owner choice 2026-12-19). */
    count: z.number().int().min(1).max(7).optional(),
    /** plan: each supper makes extra portions for the next workday's lunch. */
    leftovers: z.boolean().optional(),
    /** No cooking (2026-12-20): no stove, oven or barbecue; the microwave or toaster only. */
    no_cook: z.boolean().optional(),
  })
  .refine((r) => (r.mode === 'plan') === (r.count !== undefined), { path: ['count'] })
  .refine((r) => r.mode !== 'prompt' || r.prompt_key !== undefined, { path: ['prompt_key'] })
  .refine((r) => r.mode !== 'occasion' || r.occasion !== undefined, { path: ['occasion'] })
  .refine((r) => r.mode !== 'chat' || r.text !== undefined, { path: ['text'] })
  .refine((r) => r.mode !== 'ingredients' || r.item_ids !== undefined, { path: ['item_ids'] })
export type SuggestRecipesRequest = z.infer<typeof suggestRecipesRequest>
