import { describe, expect, it } from 'vitest'
import { FakeProvider } from '../ai/fake.ts'
import { AIError, type AIProvider } from '../ai/provider.ts'
import { askOut, askSystemPrompt, askUserText, type RecipeQuestion } from '../ai/recipes/ask.ts'
import type { RecipeInventoryItem } from '../ai/recipes/prompts.ts'
import { DAILY_LIMITS } from '../limits.ts'
import { handleAskRecipe } from './ask.ts'
import type { RecipeDb } from './handler.ts'

const MILK = '33333333-3333-4333-8333-333333333333'
const H2 = '44444444-4444-4444-8444-444444444444'
const inventory: RecipeInventoryItem[] = [
  { id: MILK, name: 'Milk 2%', canonicalName: 'milk', quantity: 2, unit: 'L', location: 'fridge', expiresOn: '2026-12-26' },
]
const recipe = {
  title: 'Creamy penne',
  servings: 4,
  ingredients: [{ name: 'Penne', quantity: '350 g' }, { name: 'cream', quantity: '250 mL' }],
  steps: ['Cook the penne.', 'Add the cream.'],
}

function setup(opts: { provider?: AIProvider | null; household?: boolean; several?: boolean; used?: number; diet?: string } = {}) {
  const calls = { quota: 0, refunds: 0, households: [] as string[], asked: [] as RecipeQuestion[] }
  const fake = new FakeProvider()
  const provider = Object.assign(Object.create(fake) as AIProvider, {
    askRecipe: (q: RecipeQuestion) => {
      calls.asked.push(q)
      return fake.askRecipe(q)
    },
  })
  const db: RecipeDb = {
    userId: async () => 'u1',
    context: async (wanted) => {
      if (opts.household === false) return null
      if (opts.several && !wanted) return 'choose_household'
      return { householdId: wanted ?? 'h1', dietaryPreference: opts.diet ?? null, foodLanguage: 'en', inventory, hiddenTitles: [], sites: [], favorites: [] }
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
  new Request('http://x/ask-recipe', {
    method,
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  })
async function call(s: ReturnType<typeof setup>, body: unknown, auth?: string | null) {
  const r = await handleAskRecipe(post(body, auth), s.deps)
  return { status: r.status, body: await r.json() }
}
const ask = (question: string, extra: Record<string, unknown> = {}) => ({ language: 'en', question, recipe, ...extra })

describe('ask-recipe', () => {
  it('answers with the household’s food and counts one recipe request', async () => {
    const s = setup({ diet: 'vegetarian' })
    const r = await call(s, ask('Can I replace the cream?'))
    expect(r).toEqual({ status: 200, body: { answer: 'Yes: use your Milk 2% instead of the cream, in the same amount.', used: 1, limit: DAILY_LIMITS.recipe, model: 'fake' } })
    // Foods the household doesn't like are listed as data, with a rule.
    const q = { ...s.calls.asked[0], disliked: ['Olives'] }
    expect(askSystemPrompt(q)).toContain('Disliked foods')
    expect(askSystemPrompt(s.calls.asked[0])).not.toContain('Disliked foods')
    expect(askUserText(q)).toContain('Disliked foods:\n- "Olives"')
    expect(s.calls.asked[0]).toMatchObject({ question: 'Can I replace the cream?', language: 'en', dietaryPreference: 'vegetarian', inventory, today: '2026-12-19', recipe })
  })

  it('answers in French and says when a question is off topic', async () => {
    const fr = await call(setup(), ask('Quelle météo demain?', { language: 'fr-CA' }))
    expect(fr.body.answer).toBe('Je peux seulement vous aider avec cette recette.')
  })

  it('needs a signed-in member of the household', async () => {
    expect((await call(setup(), ask('Can I replace the cream?'), null)).status).toBe(401)
    expect(await call(setup({ household: false }), ask('Can I replace the cream?'))).toEqual({ status: 403, body: { error: 'not_in_household' } })
    expect(await call(setup({ several: true }), ask('Can I replace the cream?'))).toEqual({ status: 400, body: { error: 'choose_household' } })
    const s = setup({ several: true })
    expect((await call(s, ask('Can I replace the cream?', { household_id: H2 }))).status).toBe(200)
    expect(s.calls.households).toEqual([H2])
  })

  it('refuses a bad request without counting it', async () => {
    const s = setup()
    const bad = [
      ask('?'),
      ask('x'.repeat(301)),
      ask('Can I?', { language: 'de' }),
      { language: 'en', question: 'Can I?' },
      ask('Can I?', { recipe: { ...recipe, ingredients: [] } }),
      ask('Can I?', { recipe: { ...recipe, ingredients: Array.from({ length: 41 }, () => ({ name: 'x' })) } }),
      ask('Can I?', { recipe: { ...recipe, steps: Array.from({ length: 26 }, () => 'x') } }),
      ask('Can I?', { household_id: 'h1' }),
    ]
    for (const body of bad) expect((await call(s, body)).status).toBe(400)
    expect((await handleAskRecipe(new Request('http://x', { method: 'POST', headers: { authorization: 'Bearer t' }, body: '{' }), s.deps)).status).toBe(400)
    expect((await handleAskRecipe(post(null, 'Bearer t', 'GET'), s.deps)).status).toBe(405)
    expect(s.calls.quota).toBe(0)
  })

  it('stops at the household’s daily limit without asking the AI', async () => {
    const s = setup({ used: DAILY_LIMITS.recipe + 1 })
    expect(await call(s, ask('Can I replace the cream?'))).toEqual({ status: 429, body: { error: 'household_limit', limit: DAILY_LIMITS.recipe } })
    expect(s.calls.asked).toEqual([])
    expect(s.calls.refunds).toBe(1)
  })

  it('gives the request back when the AI fails, with a clear code', async () => {
    for (const [code, status] of [['ai_busy', 429], ['ai_unavailable', 503], ['ai_bad_output', 502]] as const) {
      const failing = Object.assign(Object.create(new FakeProvider()) as AIProvider, { askRecipe: () => Promise.reject(new AIError(code)) })
      const s = setup({ provider: failing })
      expect(await call(s, ask('Can I replace the cream?'))).toEqual({ status, body: { error: code } })
      expect(s.calls.refunds).toBe(1)
    }
    expect(await call(setup({ provider: null }), ask('Can I replace the cream?'))).toEqual({ status: 503, body: { error: 'ai_unavailable' } })
    const lines: string[] = []
    const broken = Object.assign(Object.create(new FakeProvider()) as AIProvider, { askRecipe: () => Promise.reject(new Error('boom')) })
    const s = setup({ provider: broken })
    const r = await handleAskRecipe(post(ask('Can I replace the cream?')), { ...s.deps, log: (l: string) => lines.push(l) })
    expect(r.status).toBe(500)
    expect(s.calls.refunds).toBe(1)
    expect(lines.join('\n')).not.toContain('cream')
  })
})

describe('ask answer', () => {
  it('keeps plain text: Markdown bold and headings are taken out, an empty answer is refused', () => {
    expect(askOut.parse({ answer: '## Swap\n- **Milk**: 250 mL\n- Butter' }).answer).toBe('Swap\n- Milk: 250 mL\n- Butter')
    expect(askOut.safeParse({ answer: '  ' }).success).toBe(false)
    expect(askOut.safeParse({ answer: 'x'.repeat(1501) }).success).toBe(false)
  })
})
