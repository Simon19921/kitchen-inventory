import { describe, expect, it } from 'vitest'
import { FakeProvider } from '../ai/fake.ts'
import { AIError, type AIProvider } from '../ai/provider.ts'
import { EDIT_PROMPT_VERSION, editOut, editSystemPrompt, editUserText, recipeLanguage, type RecipeEdit, type RecipeToEdit } from '../ai/recipes/edit.ts'
import type { RecipeInventoryItem } from '../ai/recipes/prompts.ts'
import { DAILY_LIMITS } from '../limits.ts'
import { handleEditRecipe } from './edit.ts'
import type { RecipeDb } from './handler.ts'

const MILK = '33333333-3333-4333-8333-333333333333'
const H2 = '44444444-4444-4444-8444-444444444444'
const inventory: RecipeInventoryItem[] = [
  { id: MILK, name: 'Milk 2%', canonicalName: 'milk', quantity: 2, unit: 'L', location: 'fridge', expiresOn: '2026-12-26' },
]
const recipe: RecipeToEdit = {
  title: 'Creamy penne',
  meal_type: 'supper',
  minutes: 30,
  difficulty: 'easy',
  servings: 4,
  ingredients: [{ name: 'Penne', quantity: '350 g' }, { name: 'milk', quantity: '250 mL' }],
  steps: ['Cook the penne.', 'Add the milk.'],
}

function setup(opts: { provider?: AIProvider | null; household?: boolean; several?: boolean; used?: number; diet?: string; disliked?: string[] } = {}) {
  const calls = { quota: 0, refunds: 0, households: [] as string[], edits: [] as RecipeEdit[] }
  const fake = new FakeProvider()
  const provider = Object.assign(Object.create(fake) as AIProvider, {
    editRecipe: (q: RecipeEdit) => {
      calls.edits.push(q)
      return fake.editRecipe(q)
    },
  })
  const db: RecipeDb = {
    userId: async () => 'u1',
    context: async (wanted) => {
      if (opts.household === false) return null
      if (opts.several && !wanted) return 'choose_household'
      return { householdId: wanted ?? 'h1', dietaryPreference: opts.diet ?? null, disliked: opts.disliked, foodLanguage: 'en', inventory, hiddenTitles: [], sites: [], favorites: [] }
    },
    kept: async () => null,
    keep: async () => undefined,
    useRecipeQuota: async (h) => {
      calls.households.push(h)
      return opts.used ?? ++calls.quota
    },
    refundRecipeQuota: async () => {
      calls.refunds++
    },
    useWebSearch: async () => false,
    refundWebSearch: async () => undefined,
  }
  return { deps: { provider: opts.provider === undefined ? provider : opts.provider, db: () => db, today: () => '2026-12-19' }, calls }
}

const post = (body: unknown, auth: string | null = 'Bearer t', method = 'POST') =>
  new Request('http://x/edit-recipe', {
    method,
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  })
async function call(s: ReturnType<typeof setup>, body: unknown, auth?: string | null) {
  const r = await handleEditRecipe(post(body, auth), s.deps)
  return { status: r.status, body: await r.json() }
}
const edit = (request: string, extra: Record<string, unknown> = {}) => ({ language: 'en', request, recipe, ...extra })

describe('edit-recipe', () => {
  it('gives the whole recipe back, matched to the household’s food, and counts one recipe request', async () => {
    const s = setup({ diet: 'vegetarian', disliked: ['Olives'] })
    const r = await call(s, edit('for 8'))
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ changes: ['For 8 people'], reason: null, used: 1, limit: DAILY_LIMITS.recipe, model: 'fake' })
    expect(r.body.recipe).toMatchObject({ title: 'Creamy penne (for 8)', servings: 8, minutes: 30, steps: recipe.steps })
    expect(r.body.recipe.ingredients).toEqual([
      { name: 'Penne', quantity: '700 g', status: 'missing', itemId: null },
      { name: 'milk', quantity: '500 mL', status: 'have', itemId: MILK },
    ])
    expect(s.calls.edits[0]).toMatchObject({ request: 'for 8', language: 'en', dietaryPreference: 'vegetarian', disliked: ['Olives'], inventory, today: '2026-12-19', recipe })
  })

  it('a meal stays a meal: no steps, no time', async () => {
    const meal = { ...recipe, kind: 'meal', title: 'Raclette', minutes: 0, steps: [] }
    const r = await call(setup(), edit('for 8', { recipe: meal }))
    expect(r.body.recipe).toMatchObject({ kind: 'meal', minutes: 0, steps: [], servings: 8 })
  })

  it('says why when it is not a change to the recipe', async () => {
    const r = await call(setup(), edit('Quelle météo demain?', { language: 'fr-CA' }))
    expect(r.body).toMatchObject({ recipe: null, changes: [], reason: 'Je peux seulement modifier cette recette.' })
  })

  it('needs a signed-in member of the household', async () => {
    expect((await call(setup(), edit('for 8'), null)).status).toBe(401)
    expect(await call(setup({ household: false }), edit('for 8'))).toEqual({ status: 403, body: { error: 'not_in_household' } })
    expect(await call(setup({ several: true }), edit('for 8'))).toEqual({ status: 400, body: { error: 'choose_household' } })
    const s = setup({ several: true })
    expect((await call(s, edit('for 8', { household_id: H2 }))).status).toBe(200)
    expect(s.calls.households).toEqual([H2])
  })

  it('refuses a bad request without counting it', async () => {
    const s = setup()
    const bad = [
      edit('?'),
      edit('x'.repeat(301)),
      edit('for 8', { language: 'de' }),
      { language: 'en', request: 'for 8' },
      edit('for 8', { recipe: { ...recipe, ingredients: [] } }),
      edit('for 8', { recipe: { ...recipe, steps: Array.from({ length: 26 }, () => 'x') } }),
      edit('for 8', { recipe: { ...recipe, meal_type: 'brunch' } }),
      edit('for 8', { household_id: 'h1' }),
    ]
    for (const body of bad) expect((await call(s, body)).status).toBe(400)
    expect((await handleEditRecipe(post(null, 'Bearer t', 'GET'), s.deps)).status).toBe(405)
    expect(s.calls.quota).toBe(0)
  })

  it('stops at the household’s daily limit without asking the AI', async () => {
    const s = setup({ used: DAILY_LIMITS.recipe + 1 })
    expect(await call(s, edit('for 8'))).toEqual({ status: 429, body: { error: 'household_limit', limit: DAILY_LIMITS.recipe } })
    expect(s.calls.edits).toEqual([])
    expect(s.calls.refunds).toBe(1)
  })

  it('gives the request back when the AI fails, and logs nothing typed', async () => {
    for (const [code, status] of [['ai_busy', 429], ['ai_unavailable', 503], ['ai_bad_output', 502]] as const) {
      const failing = Object.assign(Object.create(new FakeProvider()) as AIProvider, { editRecipe: () => Promise.reject(new AIError(code)) })
      const s = setup({ provider: failing })
      expect(await call(s, edit('for 8'))).toEqual({ status, body: { error: code } })
      expect(s.calls.refunds).toBe(1)
    }
    expect(await call(setup({ provider: null }), edit('for 8'))).toEqual({ status: 503, body: { error: 'ai_unavailable' } })
    const lines: string[] = []
    const broken = Object.assign(Object.create(new FakeProvider()) as AIProvider, { editRecipe: () => Promise.reject(new Error('boom')) })
    const s = setup({ provider: broken })
    const r = await handleEditRecipe(post(edit('secret words')), { ...s.deps, log: (l: string) => lines.push(l) })
    expect(r.status).toBe(500)
    expect(s.calls.refunds).toBe(1)
    expect(lines.join()).toContain('boom')
    expect(lines.join()).not.toMatch(/secret|penne/i)
  })
})

describe('the edit prompt and its answer', () => {
  const q: RecipeEdit = { request: 'for 8', recipe: { ...recipe, note: 'Less salt', tip: 'Salt the water.' }, language: 'fr-CA', dietaryPreference: null, inventory, today: '2026-12-19' }

  it('sends what the person wrote only as data; diet and disliked foods only when there are some', () => {
    expect(EDIT_PROMPT_VERSION).toMatch(/^e\d+$/)
    const system = editSystemPrompt(q)
    expect(system).toContain('Canadian French')
    expect(system).not.toMatch(/penne|for 8|Less salt|The household's diet|Disliked/i)
    expect(editSystemPrompt({ ...q, dietaryPreference: 'vegan', disliked: ['Olives'] })).toMatch(/diet: vegan[\s\S]*Disliked foods/)
    const user = editUserText({ ...q, disliked: ['Olives'] })
    for (const part of ['"Creamy penne" (supper, 4 servings, 30 minutes in total, easy)', '- "Penne" "350 g"', '1. "Cook the penne."', '"Less salt"', '"Salt the water."', 'Disliked foods:\n- "Olives"', '"""for 8"""']) expect(user).toContain(part)
  })

  it('names the recipe’s own language, not the person’s', () => {
    expect(recipeLanguage(recipe)).toBe('en')
    expect(editSystemPrompt(q)).toContain('its own language, English:')
    const fr = { title: 'Riz au lait', ingredients: [{ name: 'Riz' }, { name: 'Lait' }], steps: ['Cuire le riz dans le lait.'] }
    expect(recipeLanguage(fr)).toBe('fr-CA')
    expect(recipeLanguage({ title: 'Raclette', ingredients: [{ name: 'Raclette' }], steps: [] })).toBeNull()
  })

  it('a recipe must keep steps and a time, and an answer has a recipe or a reason', () => {
    const answer = { title: 'X', meal_type: 'supper', total_minutes: 20, difficulty: 'easy', servings: 4, ingredients: [{ name: 'Penne' }], steps: ['Cook.'] }
    const out = editOut(recipe)
    expect(out.parse({ recipes: [answer], changes: ['- **Less** time', ' '], reason: 'x' })).toMatchObject({ changes: ['Less time'], reason: null })
    expect(out.safeParse({ recipes: [{ ...answer, steps: [] }], changes: [] }).success).toBe(false)
    expect(out.safeParse({ recipes: [{ ...answer, total_minutes: 0 }], changes: [] }).success).toBe(false)
    expect(out.safeParse({ recipes: [], changes: ['Done'] }).success).toBe(false)
    expect(out.parse({ recipes: [], changes: ['x'], reason: 'No.' })).toEqual({ recipe: null, changes: [], reason: 'No.' })
    expect(editOut({ ...recipe, kind: 'meal' }).parse({ recipes: [answer], changes: [] }).recipe).toMatchObject({ total_minutes: 0, steps: [] })
  })
})
