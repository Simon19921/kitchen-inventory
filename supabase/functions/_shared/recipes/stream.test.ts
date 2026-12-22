// suggest-recipes with `stream: true`: recipes as server-sent events.
import { describe, expect, it, vi } from 'vitest'
import { FakeProvider } from '../ai/fake.ts'
import { AIError, type AIProvider, type OnRecipe, type StreamResult } from '../ai/provider.ts'
import type { RecipeOut } from '../ai/recipes/schemas.ts'
import { DAILY_LIMITS } from '../limits.ts'
import { handleSuggestRecipes, type KeptAnswer, type RecipeDb, type RecipeDeps } from './handler.ts'

const CHICKEN = '11111111-1111-4111-8111-111111111111'
const out = (title: string, p: Partial<RecipeOut> = {}): RecipeOut => ({
  title, meal_type: 'supper', total_minutes: 20, difficulty: 'easy', servings: 4,
  ingredients: [{ name: 'Secret chicken', staple: false, item_id: CHICKEN, quantity: undefined, substitute: undefined, substitute_item_id: undefined }],
  steps: ['Cook.'], methods: [], section: undefined, cuisine: undefined, main: undefined, dish: undefined, meatless: undefined, tip: undefined, ...p,
})

/** A provider that hands over `steps` one at a time: a recipe, an error to throw, a broken end. */
type Step = RecipeOut | Error | 'broken' | Promise<unknown>
const scripted = (steps: Step[]): AIProvider =>
  Object.assign(Object.create(new FakeProvider()) as AIProvider, {
    async streamRecipes(_i: unknown, on: OnRecipe): Promise<StreamResult> {
      for (const s of steps) {
        if (s === 'broken') return { model: 'm', complete: false }
        if (s instanceof Error) throw s
        if (s instanceof Promise) await s
        else await on(s)
      }
      return { model: 'm', complete: true }
    },
  })

function setup(provider: AIProvider, opts: { used?: number; favorites?: boolean } = {}) {
  const kept = new Map<string, KeptAnswer>()
  const calls = { quota: 0, refunds: 0 }
  const logs: string[] = []
  const background: Promise<unknown>[] = []
  const db: RecipeDb = {
    userId: async () => 'u1',
    context: async () => ({
      householdId: 'h1', dietaryPreference: null, foodLanguage: 'en', hiddenTitles: ['Hidden'], sites: [{ name: 'Ricardo', domain: 'ricardocuisine.com' }],
      inventory: [{ id: CHICKEN, name: 'Secret chicken', canonicalName: 'chicken', quantity: 1, unit: 'kg', location: 'fridge', expiresOn: null }],
      favorites: opts.favorites ? [{ title: 'Fav', site: null }] : [],
    }),
    kept: async (_h, key) => kept.get(key) ?? null,
    keep: async (_h, key, a) => void kept.set(key, a),
    useRecipeQuota: async () => (calls.quota++, opts.used ?? calls.quota),
    refundRecipeQuota: async () => void calls.refunds++,
    useWebSearch: async () => true,
    refundWebSearch: async () => undefined,
  }
  const deps: RecipeDeps = { provider, db: () => db, today: () => '2026-12-22', log: (l) => logs.push(l), background: (p) => void background.push(p) }
  return { deps, kept, calls, logs, background }
}

const post = (b: object) =>
  new Request('http://x/suggest-recipes', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ language: 'en', mode: 'suggest', meal_type: 'supper', stream: true, ...b }) })
const call = (s: ReturnType<typeof setup>, b: object = {}) => handleSuggestRecipes(post(b), s.deps)
const events = (text: string) => text.split('\n\n').filter(Boolean).map((e) => JSON.parse(e.replace(/^data: /, '')))

describe('suggest-recipes: streamed', () => {
  it('without stream, the JSON answer as before (older apps)', async () => {
    const s = setup(new FakeProvider())
    const r = await call(s, { stream: undefined })
    expect(r.headers.get('content-type')).toBe('application/json')
    const body = await r.json()
    expect(Object.keys(body)).toEqual(['recipes', 'cached', 'model', 'used', 'limit'])
  })

  it('sends each recipe as an event, then done, and keeps the same answer as the plain request', async () => {
    const plain = setup(new FakeProvider())
    const expected = (await (await call(plain, { stream: false })).json()).recipes
    const s = setup(new FakeProvider())
    const r = await call(s)
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toBe('text/event-stream; charset=utf-8')
    expect(r.headers.get('cache-control')).toBe('no-cache')
    expect(r.headers.get('access-control-allow-origin')).toBe('*')
    const got = events(await r.text())
    expect(got.slice(0, -1).map((e) => e.recipe)).toEqual(expected)
    expect(got.at(-1)).toEqual({ done: true, cached: false, model: 'fake', used: 1, limit: DAILY_LIMITS.recipe, complete: true })
    expect([...s.kept.values()]).toEqual([...plain.kept.values()])
    // The kept answer comes back as JSON.
    const again = await call(s)
    expect(await again.json()).toEqual({ recipes: expected, cached: true })
  })

  it('answers before the AI has finished', async () => {
    let go!: () => void
    const wait = new Promise<void>((r) => (go = r))
    const s = setup(scripted([out('One'), wait, out('Two')]))
    const r = await call(s)
    const reader = r.body!.getReader()
    expect(new TextDecoder().decode((await reader.read()).value)).toContain('"One"')
    expect(s.kept.size).toBe(0)
    go()
    expect(new TextDecoder().decode((await reader.read()).value)).toContain('"Two"')
    expect(new TextDecoder().decode((await reader.read()).value)).toContain('"done"')
    expect((await reader.read()).done).toBe(true)
  })

  it('filters each recipe the same way, the first one too, and keeps the sections', async () => {
    const steps = [out('Hidden'), out('Lunch', { meal_type: 'lunch' }), out('Good', { section: 'new' }), out('good'), out('Fav'), out('Plain')]
    const s = setup(scripted(steps), { favorites: true })
    const got = events(await (await call(s)).text())
    expect(got.slice(0, -1).map((e) => [e.recipe.title, e.recipe.section])).toEqual([['Good', 'new'], ['Plain', 'have']])
    expect([...s.kept.values()][0].recipes.map((r) => r.title)).toEqual(['Good', 'Plain'])
  })

  it('all filtered out: the plain empty answer, not kept, still counted', async () => {
    const s = setup(scripted([out('Hidden')]))
    const r = await call(s)
    expect(await r.json()).toEqual({ recipes: [], cached: false, model: 'm', used: 1, limit: DAILY_LIMITS.recipe })
    expect(s.kept.size).toBe(0)
    expect(s.calls.refunds).toBe(0)
  })

  it('errors before the first recipe are JSON with the usual status, and give the request back', async () => {
    for (const [steps, status, error] of [
      [[new AIError('ai_busy')], 429, 'ai_busy'],
      [[new AIError('ai_bad_output')], 502, 'ai_bad_output'],
      [[out('Hidden'), 'broken'], 503, 'ai_unavailable'],
      [[new Error('boom')], 500, 'server_error'],
    ] as [Step[], number, string][]) {
      const s = setup(scripted(steps))
      const r = await call(s)
      expect([r.status, await r.json()]).toEqual([status, { error }])
      expect(s.calls.refunds).toBe(1)
    }
    const limit = setup(new FakeProvider(), { used: DAILY_LIMITS.recipe + 1 })
    expect((await call(limit)).status).toBe(429)
    expect(limit.calls.refunds).toBe(1)
  })

  it('a named site and the no-recipe answers stay JSON', async () => {
    const s = setup(new FakeProvider())
    const r = await call(s, { mode: 'chat', text: 'a recipe from Ricardo' })
    expect(r.headers.get('content-type')).toBe('application/json')
    expect((await r.json()).recipes).toHaveLength(1)
  })

  it('broken or failing after a recipe: done with complete:false, not kept, not given back', async () => {
    for (const end of ['broken', new AIError('ai_unavailable'), new Error('Secret chicken')] as Step[]) {
      const s = setup(scripted([out('One'), end]))
      const got = events(await (await call(s)).text())
      expect(got.map((e) => e.recipe?.title ?? e.complete)).toEqual(['One', false])
      expect(s.kept.size).toBe(0)
      expect(s.calls.refunds).toBe(0)
      expect(s.logs.join()).not.toContain('Secret')
    }
  })

  it('more suggestions are streamed and not kept', async () => {
    const s = setup(scripted([out('One')]))
    expect(events(await (await call(s, { shown_titles: ['Old'] })).text())).toHaveLength(2)
    expect(s.kept.size).toBe(0)
  })

  it('the app going away: the answer is read to the end and kept', async () => {
    let go!: () => void
    const wait = new Promise<void>((r) => (go = r))
    const s = setup(scripted([out('One'), wait, out('Two')]))
    const r = await call(s)
    await r.body!.cancel()
    expect(s.background).toHaveLength(1)
    go()
    await s.background[0]
    expect([...s.kept.values()][0].recipes.map((x) => x.title)).toEqual(['One', 'Two'])
  })

  it('logs no title, ingredient or sentence', async () => {
    const spy = vi.spyOn(console, 'log')
    const s = setup(scripted([out('Secret dish'), new Error('Secret dish')]))
    await (await call(s, { mode: 'chat', text: 'Secret sentence' })).text()
    expect([...s.logs, ...spy.mock.calls.flat()].join()).not.toContain('Secret')
    spy.mockRestore()
  })
})
