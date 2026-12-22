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

describe('a phone that slept', () => {
  const jwt = (exp: number) => `h.${btoa(JSON.stringify({ sub: 'u1', exp }))}.s`
  const stored = () => {
    const exp = Math.floor(Date.now() / 1000) + 3600
    localStorage.setItem(
      'sb-example-auth-token',
      JSON.stringify({ access_token: jwt(exp), refresh_token: 'r1', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: 'u1', email: 'a@example.test', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2026-12-01T00:00:00Z' } }),
    )
    return exp
  }
  afterEach(() => localStorage.clear())

  it('a refused sign-in token is refreshed, and the request sent once more', async () => {
    const exp = stored()
    let asked = 0
    const { services, calls } = withNetwork(async (url) => {
      if (url.includes('/auth/v1/token')) return json(200, { access_token: jwt(exp + 1), refresh_token: 'r2', token_type: 'bearer', expires_in: 3600, expires_at: exp + 1, user: { id: 'u1', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2026-12-01T00:00:00Z' } })
      return ++asked === 1 ? json(401, { error: 'not_authenticated' }) : json(200, { changes: [], used: 1, limit: 40 })
    })
    expect((await services.ai.parseText(H, 'add milk', 'en')).usage).toEqual({ used: 1, limit: 40 })
    expect(calls.filter((c) => c.url.endsWith('/parse-text-update'))).toHaveLength(2)
  })

  it('refused again: an error, not a loop', async () => {
    const exp = stored()
    const { services, calls } = withNetwork(async (url) =>
      url.includes('/auth/v1/token')
        ? json(200, { access_token: jwt(exp + 1), refresh_token: 'r2', token_type: 'bearer', expires_in: 3600, expires_at: exp + 1, user: { id: 'u1', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '2026-12-01T00:00:00Z' } })
        : json(401, { error: 'not_authenticated' }),
    )
    expect(await failure(services.ai.parseText(H, 'add milk', 'en'))).toBe('unknown')
    expect(calls.filter((c) => c.url.endsWith('/parse-text-update'))).toHaveLength(2)
  })

  it('opens offline at once, as the person last signed in', async () => {
    stored()
    const { services } = withNetwork(async () => json(200, {}))
    const online = await services.auth.getSession()
    expect(online?.userId).toBe('u1')
    // Offline, and the library's own copy unreadable: the identity kept for offline starts answers.
    localStorage.removeItem('sb-example-auth-token')
    const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    try {
      expect((await services.auth.getSession())?.userId).toBe('u1')
    } finally {
      offline.mockRestore()
    }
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

  it('a change sends the whole recipe, and gives back what changed or why not', async () => {
    const { services, calls } = withNetwork(async () => json(200, { recipe: null, changes: [], reason: 'No.', used: 3, limit: 40 }))
    const recipe = {
      title: ' Raclette ', kind: 'meal' as const, mealType: 'supper' as const, minutes: 0, difficulty: 'easy' as const, servings: 4, tip: 'Warm it.', note: 'Less salt.',
      ingredients: [{ name: 'Cheese', quantity: '600 g', status: 'have' as const, itemId: 'c' }, { name: ' ', quantity: null, status: 'missing' as const, itemId: null }],
      steps: [], source: { site: 'x.ca', url: 'https://x.ca/1' },
    }
    expect(await services.recipes.changeWithAi(H, recipe, ' For 8 ', 'fr-CA')).toEqual({ recipe: null, changes: [], reason: 'No.', usage: { used: 3, limit: 40 } })
    expect(calls.find((c) => c.url.endsWith('/functions/v1/edit-recipe'))?.body).toEqual({
      language: 'fr-CA',
      household_id: H,
      request: 'For 8',
      recipe: { title: 'Raclette', kind: 'meal', meal_type: 'supper', minutes: 0, difficulty: 'easy', servings: 4, ingredients: [{ name: 'Cheese', quantity: '600 g' }], steps: [], tip: 'Warm it.', note: 'Less salt.' },
    })
  })

  it('a used-up day comes back as the household limit', async () => {
    const { services } = withNetwork(async () => json(429, { error: 'household_limit', limit: 40 }))
    const recipe = { title: 'Soup', mealType: 'supper' as const, minutes: 30, difficulty: 'easy' as const, servings: 4, ingredients: [{ name: 'Milk', quantity: null, status: 'have' as const, itemId: 'm' }], steps: [], source: null }
    expect(await failure(services.recipes.ask(H, recipe, 'Can I?', 'en'))).toBe('household_limit')
  })
})
