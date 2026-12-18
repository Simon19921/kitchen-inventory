import { describe, expect, it } from 'vitest'
import { FakeProvider } from '../ai/fake.ts'
import { AIError, type AIProvider } from '../ai/provider.ts'
import { fetchedLink, findLink, linkSite } from '../ai/recipes/links.ts'
import type { RecipeInventoryItem } from '../ai/recipes/prompts.ts'
import { DAILY_LIMITS } from '../limits.ts'
import type { RecipeDb } from './handler.ts'
import { handleReadRecipeLink } from './link.ts'

const BEEF = '33333333-3333-4333-8333-333333333333'
const inventory: RecipeInventoryItem[] = [
  { id: BEEF, name: 'Ground beef', canonicalName: 'beef', quantity: 450, unit: 'g', location: 'fridge', expiresOn: '2026-12-20' },
]

function setup(opts: { provider?: AIProvider | null; household?: boolean; several?: boolean; used?: number } = {}) {
  const calls = { quota: 0, refunds: 0, urls: [] as string[], households: [] as string[] }
  const fake = new FakeProvider()
  const provider: AIProvider = {
    ...fake,
    canSearch: false,
    detectItems: fake.detectItems,
    parseInventoryText: fake.parseInventoryText,
    translateNames: fake.translateNames,
    suggestRecipes: fake.suggestRecipes.bind(fake),
    searchRecipe: fake.searchRecipe.bind(fake),
    readRecipePage: (i, url) => {
      calls.urls.push(url)
      return fake.readRecipePage(i, url)
    },
  }
  const db: RecipeDb = {
    userId: async () => 'u1',
    context: async (wanted) => {
      if (opts.household === false) return null
      if (opts.several && !wanted) return 'choose_household'
      return { householdId: wanted ?? 'h1', dietaryPreference: null, foodLanguage: 'en', inventory, hiddenTitles: ['Pate chinois'], sites: [], favorites: [] }
    },
    kept: async () => null,
    keep: async () => undefined,
    useRecipeQuota: async (h) => {
      calls.households.push(h)
      return opts.used ?? ++calls.quota
    },
    refundRecipeQuota: async () => void calls.refunds++,
    useWebSearch: async () => false,
    refundWebSearch: async () => undefined,
  }
  return { deps: { provider: opts.provider === undefined ? provider : opts.provider, db: () => db, today: () => '2026-12-18' }, calls }
}

const post = (body: unknown, auth: string | null = 'Bearer t') =>
  new Request('http://x/read-recipe-link', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) },
    body: JSON.stringify(body),
  })
async function call(s: ReturnType<typeof setup>, url: string, auth?: string | null) {
  const r = await handleReadRecipeLink(post({ language: 'en', url }, auth), s.deps)
  return { status: r.status, body: await r.json() }
}

describe('read-recipe-link: one person in several households', () => {
  const H2 = '44444444-4444-4444-8444-444444444444'
  const page = 'https://www.ricardocuisine.com/recettes/5678-pate-chinois'
  it('counts the request for the household named in it', async () => {
    const s = setup({ several: true })
    const r = await handleReadRecipeLink(post({ language: 'en', url: page, household_id: H2 }), s.deps)
    expect(r.status).toBe(200)
    expect(s.calls.households).toEqual([H2])
  })

  it('asks which household when none is named and the person is in several', async () => {
    expect(await call(setup({ several: true }), page)).toEqual({ status: 400, body: { error: 'choose_household' } })
  })
})

describe('shared links', () => {
  it('finds the https link in what Android shares, without its #fragment', () => {
    expect(findLink('Pâté chinois | RICARDO https://www.ricardocuisine.com/recettes/5678-pate-chinois#comments')).toBe(
      'https://www.ricardocuisine.com/recettes/5678-pate-chinois',
    )
    expect(findLink('(see https://www.allrecipes.com/recipe/1/x/).')).toBe('https://www.allrecipes.com/recipe/1/x/')
    expect(findLink('«https://www.troisfoisparjour.com/fr/recettes/soupe/»')).toBe('https://www.troisfoisparjour.com/fr/recettes/soupe/')
  })

  it('refuses links Google could not or should not fetch', () => {
    for (const bad of [
      'no link here', 'http://www.ricardocuisine.com/recettes/1', 'https://localhost/x', 'https://127.0.0.1/x', 'https://[::1]/x',
      'https://intranet/x', 'https://printer.local/x', 'https://user:pw@example.com/x', 'https://example.com:8443/x', `https://example.com/${'a'.repeat(2100)}`,
    ]) {
      expect(findLink(bad), bad).toBeNull()
    }
  })

  it('accepts what Google fetched from the same site only, www or a subdomain included', () => {
    const ok = (u: string) => [{ url: u, status: 'URL_RETRIEVAL_STATUS_SUCCESS' }]
    const url = 'https://ricardocuisine.com/recettes/1'
    expect(linkSite('https://www.ricardocuisine.com/x')).toBe('ricardocuisine.com')
    expect(fetchedLink(ok('https://www.ricardocuisine.com/recettes/1'), url)).toBe(true)
    expect(fetchedLink(ok('https://fr.ricardocuisine.com/recettes/1'), url)).toBe(true)
    expect(fetchedLink(ok('https://otherblog.com/recettes/1'), url)).toBe(false)
    expect(fetchedLink(ok('https://notricardocuisine.com/x'), url)).toBe(false)
    expect(fetchedLink([{ url, status: 'URL_RETRIEVAL_STATUS_ERROR' }], url)).toBe(false)
    expect(fetchedLink([], url)).toBe(false)
  })
})

describe('read-recipe-link', () => {
  it('needs a sign-in, a valid link and a household', async () => {
    expect((await call(setup(), 'https://www.ricardocuisine.com/recettes/1', null)).status).toBe(401)
    expect(await call(setup(), 'see http://www.ricardocuisine.com/recettes/1')).toEqual({ status: 400, body: { error: 'bad_link' } })
    expect((await call(setup({ household: false }), 'https://www.ricardocuisine.com/recettes/1')).status).toBe(403)
    expect((await call(setup({ provider: null }), 'https://www.ricardocuisine.com/recettes/1')).status).toBe(503)
  })

  it('gives the page recipe, matched to the inventory, with the shared link as its source (even a hidden title)', async () => {
    const s = setup()
    const r = await call(s, 'Pâté chinois https://www.ricardocuisine.com/recettes/5678-pate-chinois#top')
    expect(r.status).toBe(200)
    expect(s.calls.urls).toEqual(['https://www.ricardocuisine.com/recettes/5678-pate-chinois'])
    expect(r.body.recipe.title).toBe('Pate chinois')
    expect(r.body.recipe.source).toEqual({ site: 'ricardocuisine.com', url: 'https://www.ricardocuisine.com/recettes/5678-pate-chinois' })
    expect(r.body.recipe.ingredients[0]).toMatchObject({ name: 'Ground beef', status: 'have', itemId: BEEF })
    expect(r.body).toMatchObject({ site: 'ricardocuisine.com', used: 1, limit: DAILY_LIMITS.recipe })
  })

  it('shows no recipe when Google could not fetch the page, or it holds no recipe', async () => {
    const paywalled = setup()
    expect((await call(paywalled, 'https://www.coupdepouce.com/paywall/1')).body).toMatchObject({ recipe: null, reason: 'paywall', site: 'coupdepouce.com', used: 0 })
    expect(paywalled.calls.refunds).toBe(1) // Google couldn't read it: given back
    expect((await call(setup(), 'https://www.coupdepouce.com/unreadable/1')).body).toMatchObject({ recipe: null, reason: 'unreadable' })
    const noRecipe = setup()
    expect((await call(noRecipe, 'https://www.coupdepouce.com/not-a-recipe')).body).toMatchObject({ recipe: null, reason: 'not_recipe' })
    expect(noRecipe.calls.refunds).toBe(0) // read, but no recipe: it counts

    // A recipe the model wrote while Google fetched another site's page is not shown.
    const fake = new FakeProvider()
    const elsewhere: AIProvider = Object.assign(Object.create(fake), {
      readRecipePage: async (i: Parameters<AIProvider['readRecipePage']>[0], url: string) => {
        const r = await fake.readRecipePage(i, url)
        return { ...r, value: { ...r.value, retrieved: [{ url: 'https://otherblog.com/x', status: 'URL_RETRIEVAL_STATUS_SUCCESS' }] } }
      },
    })
    expect((await call(setup({ provider: elsewhere }), 'https://www.ricardocuisine.com/recettes/1-soupe')).body).toMatchObject({ recipe: null, reason: 'unreadable' })
  })

  it('counts toward the day’s recipe requests, and gives it back when the AI fails', async () => {
    expect(await call(setup({ used: DAILY_LIMITS.recipe + 1 }), 'https://www.ricardocuisine.com/recettes/1')).toEqual({
      status: 429,
      body: { error: 'household_limit', limit: DAILY_LIMITS.recipe },
    })
    const fake = new FakeProvider()
    const busy: AIProvider = Object.assign(Object.create(fake), { readRecipePage: () => Promise.reject(new AIError('ai_busy')) })
    const s = setup({ provider: busy })
    expect(await call(s, 'https://www.ricardocuisine.com/recettes/1')).toEqual({ status: 429, body: { error: 'ai_busy' } })
    expect(s.calls.refunds).toBe(1)
  })
})
