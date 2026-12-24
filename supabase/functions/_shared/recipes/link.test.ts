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

function setup(opts: { provider?: AIProvider | null; household?: boolean; several?: boolean; used?: number; recipesLevel?: boolean } = {}) {
  const calls = { quota: 0, refunds: 0, urls: [] as string[], households: [] as string[], kinds: [] as string[], copied: [] as string[] }
  const fake = new FakeProvider()
  const provider: AIProvider = {
    ...fake,
    canSearch: false,
    detectItems: fake.detectItems,
    parseInventoryText: fake.parseInventoryText,
    translateNames: fake.translateNames,
    checkItem: fake.checkItem,
    askRecipe: fake.askRecipe.bind(fake),
    editRecipe: fake.editRecipe.bind(fake),
    readFlyer: fake.readFlyer.bind(fake),
    readList: fake.readList.bind(fake),
    suggestRecipes: fake.suggestRecipes.bind(fake),
    streamRecipes: fake.streamRecipes.bind(fake),
    searchRecipe: fake.searchRecipe.bind(fake),
    readRecipePage: (i, url) => {
      calls.urls.push(url)
      return fake.readRecipePage(i, url)
    },
    readCopiedRecipe: (i, from) => {
      calls.copied.push('photos' in from ? `photos ${from.photos.length}` : 'text')
      return fake.readCopiedRecipe(i, from)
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
    useRecipeQuota: async (h, kind = 'recipe', amount = 1) => {
      if (opts.recipesLevel && kind === 'photo') throw new Error('not_allowed')
      calls.households.push(h)
      calls.kinds.push(amount === 1 ? kind : `${kind} ×${amount}`)
      return opts.used ?? ++calls.quota
    },
    refundRecipeQuota: async (_h, kind = 'recipe', amount = 1) => {
      calls.refunds++
      calls.kinds.push(`refund ${kind}${amount === 1 ? '' : ` ×${amount}`}`)
    },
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

describe('a copied or photographed recipe (owner request, 2026-12-19)', () => {
  const RECIPE = 'Chicken and rice\n\nIngredients: 500 g chicken, 1 cup rice, salt.\nBrown the chicken, add the rice and 2 cups of water, simmer 20 min.'
  const send = async (s: ReturnType<typeof setup>, body: object) => {
    const r = await handleReadRecipeLink(post({ language: 'en', ...body }), s.deps)
    return { status: r.status, body: await r.json() }
  }

  it('reads pasted text into a card with no source; one recipe request', async () => {
    const s = setup()
    const r = await send(s, { text: RECIPE })
    expect(r.status).toBe(200)
    expect(r.body.recipe).toMatchObject({ title: 'Chicken and rice', source: null, copied: 'text' })
    expect(r.body).toMatchObject({ site: null, kind: 'recipe', used: 1, limit: 40 })
    expect(s.calls.copied).toEqual(['text'])
    expect(s.calls.kinds).toEqual(['recipe'])
    expect(s.calls.urls).toEqual([])
  })

  it('the "recipes and list" level: text yes, a photo is refused with its own answer, the AI is not asked', async () => {
    const s = setup({ recipesLevel: true })
    expect((await send(s, { text: RECIPE })).status).toBe(200)
    expect(await send(s, { photo: 'A'.repeat(200) })).toEqual({ status: 403, body: { error: 'not_allowed' } })
    expect(s.calls.copied).toEqual(['text'])
    expect(s.calls.refunds).toBe(0)
  })

  it('reads a photo of a recipe; it counts as a photo request', async () => {
    const s = setup()
    const r = await send(s, { photo: 'A'.repeat(200) })
    expect(r.status).toBe(200)
    expect(r.body.recipe).toMatchObject({ title: 'Recipe from the photo', copied: 'photo' })
    expect(r.body).toMatchObject({ kind: 'photo', limit: 100 })
    expect(s.calls.kinds).toEqual(['photo'])
    expect(s.calls.copied).toEqual(['photos 1'])
  })

  it('reads a recipe on two or three photos in one request; each photo counts (2026-12-19)', async () => {
    const s = setup()
    const r = await send(s, { photos: ['A'.repeat(200), 'B'.repeat(200)] })
    expect(r.status).toBe(200)
    expect(r.body.recipe).toMatchObject({ copied: 'photo' })
    expect(s.calls.kinds).toEqual(['photo ×2'])
    expect(s.calls.copied).toEqual(['photos 2'])
    expect((await send(s, { photos: ['A'.repeat(200), 'B'.repeat(200), 'C'.repeat(200), 'D'.repeat(200)] })).status).toBe(400)
    expect((await send(s, { photos: [] })).status).toBe(400)
    expect((await send(s, { photos: ['A'.repeat(200)], photo: 'A'.repeat(200) })).status).toBe(400)
  })

  it('says when there is no recipe in the text; the request counts', async () => {
    const s = setup()
    const r = await send(s, { text: 'This is not a recipe, just a long message about the weekend plans.' })
    expect(r.body).toMatchObject({ recipe: null, reason: 'not_recipe', site: null })
    expect(s.calls.refunds).toBe(0)
  })

  it('takes exactly one of link, text or photo; short text and bad photos are refused', async () => {
    const s = setup()
    expect((await send(s, { text: RECIPE, url: 'https://www.ricardocuisine.com/recettes/1' })).status).toBe(400)
    expect((await send(s, {})).status).toBe(400)
    expect((await send(s, { text: 'too short' })).status).toBe(400)
    expect((await send(s, { photo: 'not base64 !'.repeat(20) })).status).toBe(400)
    expect((await send(s, { text: 'x'.repeat(20_001) })).status).toBe(400)
    expect(s.calls.quota).toBe(0)
  })

  it('gives the photo request back when the AI fails', async () => {
    const fake = new FakeProvider()
    const busy: AIProvider = Object.assign(Object.create(fake), { readCopiedRecipe: () => Promise.reject(new AIError('ai_busy')) })
    const s = setup({ provider: busy })
    const r = await send(s, { photo: 'A'.repeat(200) })
    expect(r).toEqual({ status: 429, body: { error: 'ai_busy' } })
    expect(s.calls.kinds).toEqual(['photo', 'refund photo'])
    await send(s, { photos: ['A'.repeat(200), 'B'.repeat(200), 'C'.repeat(200)] })
    expect(s.calls.kinds.slice(2)).toEqual(['photo ×3', 'refund photo ×3'])
  })

  it('a household over its photo limit gets household_limit with the photo limit', async () => {
    const s = setup({ used: 101 })
    expect(await send(s, { photo: 'A'.repeat(200) })).toEqual({ status: 429, body: { error: 'household_limit', limit: 100 } })
    // Refused, not read: the photo is given back, so the last ones of the day stay available.
    expect(s.calls.kinds).toEqual(['photo', 'refund photo'])
  })
})
