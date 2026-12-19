// The real Supabase client for the AI functions, against a fake network: every answer the
// functions can give must become the right message in the app.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseServices } from './services/supabase'
import { ServiceError } from './services/types'

afterEach(() => vi.unstubAllGlobals())

function withNetwork(answer: (url: string, init: RequestInit) => Promise<Response>) {
  const calls: { url: string; body: unknown }[] = []
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input)
    calls.push({ url, body: init.body ? JSON.parse(String(init.body)) : null })
    return answer(url, init)
  })
  return { services: createSupabaseServices('https://example.supabase.co', 'sb_publishable_test'), calls }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

async function failure(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    return e instanceof ServiceError ? e.code : `not a ServiceError: ${String(e)}`
  }
  return 'no error'
}

/** The household the request is for. */
const H = '55555555-5555-4555-8555-555555555555'

describe('AI functions client', () => {
  it('sends the photos with their place and returns items and the day’s count', async () => {
    const { services, calls } = withNetwork(async () => json(200, { items: [{ name: 'Milk' }], used: 3, limit: 30 }))
    const r = await services.ai.analyzePhotos(H, [{ jpegBase64: 'AAAA', location: 'freezer' }], 'fr-CA')
    expect(r.usage).toEqual({ used: 3, limit: 30 })
    expect(r.items).toHaveLength(1)
    const call = calls.find((c) => c.url.endsWith('/functions/v1/analyze-photo'))
    expect(call?.body).toEqual({ photos: [{ data: 'AAAA', location: 'freezer' }], language: 'fr-CA', household_id: H })
  })

  it('turns each error the functions send into its message', async () => {
    const cases: [number, string, string][] = [
      [429, 'household_limit', 'household_limit'],
      [429, 'ai_busy', 'ai_busy'],
      [503, 'ai_unavailable', 'ai_unavailable'],
      [502, 'ai_bad_output', 'ai_bad_output'],
      [403, 'not_in_household', 'not_in_household'],
      [400, 'choose_household', 'choose_household'],
      [401, 'not_authenticated', 'unknown'],
      [500, 'something new', 'unknown'],
    ]
    for (const [status, error, expected] of cases) {
      const { services } = withNetwork(async () => json(status, { error }))
      expect(await failure(services.ai.parseText(H, 'on a fini le lait', 'fr-CA')), `${status} ${error}`).toBe(expected)
    }
  })

  it('no connection', async () => {
    const { services } = withNetwork(async () => {
      throw new TypeError('Failed to fetch')
    })
    expect(await failure(services.ai.parseText(H, 'add milk', 'en'))).toBe('network')
  })
})

describe('ask about the recipe client', () => {
  it('sends the recipe as shown without blank lines, cut to what the function takes', async () => {
    const { services, calls } = withNetwork(async () => json(200, { answer: 'Use the milk.', used: 2, limit: 40 }))
    const recipe = {
      title: 'Soup',
      mealType: 'supper' as const,
      minutes: 30,
      difficulty: 'easy' as const,
      servings: 6,
      ingredients: [
        { name: ' Milk ', quantity: ' 250 mL ', status: 'have' as const, itemId: 'm' },
        { name: '  ', quantity: null, status: 'missing' as const, itemId: null },
        { name: 'Salt', quantity: '', status: 'staple' as const, itemId: null },
      ],
      steps: ['Heat.', ' ', 'x'.repeat(700)],
      source: null,
    }
    const r = await services.recipes.ask(H, recipe, '  Can I use cream?  ', 'en')
    expect(r).toEqual({ answer: 'Use the milk.', usage: { used: 2, limit: 40 } })
    const body = calls.find((c) => c.url.endsWith('/functions/v1/ask-recipe'))?.body as { question: string; recipe: { ingredients: unknown[]; steps: string[] } }
    expect(body.question).toBe('Can I use cream?')
    expect(body.recipe.ingredients).toEqual([{ name: 'Milk', quantity: '250 mL' }, { name: 'Salt', quantity: null }])
    expect(body.recipe.steps.map((s) => s.length)).toEqual([5, 600])
  })

  it('a used-up day comes back as the household limit', async () => {
    const { services } = withNetwork(async () => json(429, { error: 'household_limit', limit: 40 }))
    const recipe = { title: 'Soup', mealType: 'supper' as const, minutes: 30, difficulty: 'easy' as const, servings: 4, ingredients: [{ name: 'Milk', quantity: null, status: 'have' as const, itemId: 'm' }], steps: [], source: null }
    expect(await failure(services.recipes.ask(H, recipe, 'Can I?', 'en'))).toBe('household_limit')
  })
})
