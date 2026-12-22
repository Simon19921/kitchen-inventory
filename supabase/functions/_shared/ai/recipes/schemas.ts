// Recipes: what the AI must return (JSON Schema sent to the model, zod on the way back) and
// what the app sends. Snake_case on the wire to the model, as for photos and typed changes.
import { z } from 'zod'
import { LANGUAGES } from '../schemas.ts'

export const MEAL_TYPES = ['breakfast', 'lunch', 'supper', 'starter', 'dessert', 'snack'] as const
export type MealType = (typeof MEAL_TYPES)[number]
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]
/** How recipe sites sort recipes (owner request 2026-12-21): cuisine, main ingredient, kind of
 *  dish and equipment. The AI tags every recipe; the filters keep the ones that match. */
export const CUISINES = ['quebec', 'french', 'italian', 'mediterranean', 'middle_eastern', 'mexican', 'caribbean', 'american', 'indian', 'chinese', 'japanese', 'korean', 'thai', 'vietnamese', 'other'] as const
export type Cuisine = (typeof CUISINES)[number]
export const MAINS = ['poultry', 'beef', 'pork', 'fish', 'eggs', 'legumes', 'vegetables', 'other'] as const
export type Main = (typeof MAINS)[number]
export const DISHES = ['soup', 'salad', 'pasta', 'pizza', 'sandwich', 'bowl', 'stir_fry', 'stew', 'casserole', 'pie', 'tacos', 'plate', 'baking', 'other'] as const
export type Dish = (typeof DISHES)[number]
export const METHODS = ['one_pot', 'oven', 'slow_cooker', 'pressure_cooker', 'air_fryer', 'bbq'] as const
export type Method = (typeof METHODS)[number]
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
          cuisine: { type: 'string', enum: [...CUISINES], description: 'The cuisine it comes from. quebec: Québec and French-Canadian home cooking; mediterranean: Greek, Spanish and the like; other: none of these or a mix.' },
          main: { type: 'string', enum: [...MAINS], description: 'The main ingredient. poultry: chicken, turkey, duck; fish: fish and seafood; legumes: tofu, beans, lentils, chickpeas; vegetables: vegetables, grains or cheese without the others; other: none of these.' },
          dish: { type: 'string', enum: [...DISHES], description: 'The kind of dish. sandwich: sandwiches and wraps; stew: stews, curries and chilis; casserole: gratins and baked dishes; pie: pies, tourtières and quiches; plate: meat, fish or tofu served with sides; baking: cakes, muffins, cookies and breads; other: none of these.' },
          methods: { type: 'array', items: { type: 'string', enum: [...METHODS] }, description: 'The equipment it needs, any that apply: one_pot (everything in one pot, pan or sheet), oven, slow_cooker, pressure_cooker (Instant Pot), air_fryer, bbq. Empty when none apply.' },
          tip: { type: 'string', description: "Chef Popote's tip: one short, practical cooking tip for this recipe (one sentence), in the user's language." },
          meatless: { type: 'boolean', description: 'True when it has no meat, poultry, fish or seafood, and no broth or sauce made from them.' },
        },
        required: ['title', 'meal_type', 'total_minutes', 'difficulty', 'servings', 'ingredients', 'steps', 'cuisine', 'main', 'dish', 'meatless'],
      },
    },
  },
  required: ['recipes'],
} as const

const optText = (max: number) =>
  z.string().trim().max(max).nullish().transform((v) => (v ? v : undefined))

/** An over-long text in an answer is cut (between characters), never a reason to reject it. */
const cut = (s: string, max: number) => {
  const chars = Array.from(s)
  return chars.length > max ? `${chars.slice(0, max - 1).join('').trimEnd()}…` : s
}
const outText = (max: number) => z.string().trim().min(1).transform((v) => cut(v, max))
const optOutText = (max: number) =>
  z.string().trim().nullish().transform((v) => (v ? cut(v, max) : undefined))

export const ingredientOut = z.object({
  name: outText(120),
  quantity: optOutText(40),
  item_id: optText(64),
  staple: z.boolean().nullish().transform((v) => v ?? false),
  substitute: optOutText(80),
  substitute_item_id: optText(64),
})
export const recipeOut = z.object({
  title: outText(200),
  meal_type: z.enum(MEAL_TYPES).catch('supper'),
  total_minutes: z.number().int().min(1).max(24 * 60),
  difficulty: z.enum(DIFFICULTIES).catch('medium'),
  servings: z.number().int().min(1).max(50).catch(4),
  ingredients: z.array(ingredientOut).min(1).max(40),
  steps: z.array(outText(600)).min(1).max(25),
  section: z.enum(SECTIONS).nullish().catch(undefined).transform((v) => v ?? undefined),
  // Tags (2026-12-21): optional, so an answer without them still works (the filters then drop it).
  cuisine: z.enum(CUISINES).nullish().catch(undefined).transform((v) => v ?? undefined),
  main: z.enum(MAINS).nullish().catch(undefined).transform((v) => v ?? undefined),
  dish: z.enum(DISHES).nullish().catch(undefined).transform((v) => v ?? undefined),
  methods: z.array(z.string()).nullish().catch(undefined)
    .transform((v) => (v ?? []).filter((m): m is Method => (METHODS as readonly string[]).includes(m)).filter((m, i, a) => a.indexOf(m) === i)),
  meatless: z.boolean().nullish().catch(undefined).transform((v) => v ?? undefined),
  // Chef Popote's tip (2026-12-21): dropped when missing or too long, never an error.
  tip: z.string().trim().max(240).nullish().catch(undefined).transform((v) => v || undefined),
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
    /** Recipes one at a time, as server-sent events (older apps don't send it). */
    stream: z.boolean().optional(),
    /** More suggestions (owner request 2026-12-19): the titles already on screen, to make
     *  different ones. The answer is not kept for the day (the kept one stays). */
    shown_titles: z.array(z.string().trim().min(1).max(200)).min(1).max(30).optional(),
    /** plan: how many recipes (one per day), at most 7 per request (owner choice 2026-12-19). */
    count: z.number().int().min(1).max(7).optional(),
    /** plan: each supper makes extra portions for the next workday's lunch. */
    leftovers: z.boolean().optional(),
    /** No cooking (2026-12-20): no stove, oven or barbecue; the microwave or toaster only. */
    no_cook: z.boolean().optional(),
    /** How recipe sites sort recipes (2026-12-21): any of these cuisines, main ingredients, kinds
     *  of dish or equipment; meatless: no meat, poultry or fish. */
    cuisines: z.array(z.enum(CUISINES)).min(1).max(CUISINES.length).optional(),
    mains: z.array(z.enum(MAINS)).min(1).max(MAINS.length).optional(),
    dishes: z.array(z.enum(DISHES)).min(1).max(DISHES.length).optional(),
    methods: z.array(z.enum(METHODS)).min(1).max(METHODS.length).optional(),
    meatless: z.boolean().optional(),
  })
  .refine((r) => (r.mode === 'plan') === (r.count !== undefined), { path: ['count'] })
  .refine((r) => r.mode !== 'prompt' || r.prompt_key !== undefined, { path: ['prompt_key'] })
  .refine((r) => r.mode !== 'occasion' || r.occasion !== undefined, { path: ['occasion'] })
  .refine((r) => r.mode !== 'chat' || r.text !== undefined, { path: ['text'] })
  .refine((r) => r.mode !== 'ingredients' || r.item_ids !== undefined, { path: ['item_ids'] })
export type SuggestRecipesRequest = z.infer<typeof suggestRecipesRequest>
