import { describe, expect, it, vi } from 'vitest'
import { FakeProvider } from '../ai/fake.ts'
import { AIError, type AIProvider } from '../ai/provider.ts'
import type { RecipeInventoryItem } from '../ai/recipes/prompts.ts'
import { DAILY_LIMITS } from '../limits.ts'
import { dietHash, dislikesHash, handleSuggestRecipes, keptKey, quebecToday, type KeptAnswer, type RecipeContext, type RecipeDb } from './handler.ts'

const CHICKEN = '11111111-1111-4111-8111-111111111111'
const RICE = '22222222-2222-4222-8222-222222222222'
const inventory = (): RecipeInventoryItem[] => [
  { id: CHICKEN, name: 'Chicken thighs', canonicalName: 'chicken', quantity: 1, unit: 'kg', location: 'fridge', expiresOn: '2026-12-19' },
  { id: RICE, name: 'Basmati rice', canonicalName: 'rice', quantity: 2, unit: 'kg', location: 'pantry', expiresOn: null },
]

function setup(opts: { provider?: AIProvider | null; household?: boolean; several?: boolean; used?: number; searchesLeft?: number; hidden?: string[]; favorites?: RecipeContext['favorites'] } = {}) {
  const kept = new Map<string, KeptAnswer>()
  const calls = { quota: 0, refunds: 0, searches: 0, searchRefunds: 0, provider: 0, households: [] as string[] }
  let searchesLeft = opts.searchesLeft ?? 5
  const ctx: RecipeContext = {
    householdId: 'h1',
    dietaryPreference: null,
    foodLanguage: 'en',
    inventory: inventory(),
    hiddenTitles: opts.hidden ?? [],
    sites: [{ name: 'Ricardo', domain: 'ricardocuisine.com' }],
    favorites: opts.favorites ?? [],
  }
  const db: RecipeDb = {
    userId: async () => 'u1',
    context: async (wanted) => {
      if (opts.household === false) return null
      if (opts.several && !wanted) return 'choose_household'
      calls.households.push(`context ${wanted ?? '-'}`)
      return wanted ? { ...ctx, householdId: wanted } : ctx
    },
    kept: async (_h, key) => kept.get(key) ?? null,
    keep: async (_h, key, a) => void kept.set(key, a),
    useRecipeQuota: async (h) => {
      calls.households.push(`quota ${h}`)
      calls.quota++
      return opts.used ?? calls.quota
    },
    refundRecipeQuota: async (h) => {
      calls.households.push(`refund ${h}`)
      calls.refunds++
    },
    useWebSearch: async (h) => {
      calls.households.push(`search ${h}`)
      if (searchesLeft <= 0) return false
      searchesLeft--
      calls.searches++
      return true
    },
    refundWebSearch: async () => void calls.searchRefunds++,
  }
  const fake = new FakeProvider()
  const counting: AIProvider = {
    canSearch: true,
    detectItems: (...a) => fake.detectItems(...a),
    parseInventoryText: (...a) => fake.parseInventoryText(...a),
    translateNames: (...a) => fake.translateNames(...a),
    checkItem: (...a) => fake.checkItem(...a),
    askRecipe: (...a) => fake.askRecipe(...a),
    editRecipe: (...a) => fake.editRecipe(...a),
    readFlyer: (...a) => fake.readFlyer(...a),
    readList: () => fake.readList(),
    suggestRecipes: (i) => {
      calls.provider++
      return fake.suggestRecipes(i)
    },
    streamRecipes: (i, on) => {
      calls.provider++
      return fake.streamRecipes(i, on)
    },
    searchRecipe: (i, s) => {
      calls.provider++
      return fake.searchRecipe(i, s)
    },
    readRecipePage: (i, url) => {
      calls.provider++
      return fake.readRecipePage(i, url)
    },
    readCopiedRecipe: (i, from) => {
      calls.provider++
      return fake.readCopiedRecipe(i, from)
    },
  }
  let day = '2026-12-18'
  const deps = {
    provider: opts.provider === undefined ? counting : opts.provider,
    db: () => db,
    today: () => day,
  }
  return { deps, ctx, kept, calls, nextDay: () => (day = '2026-12-19') }
}

const post = (body: unknown, auth: string | null = 'Bearer t') =>
  new Request('http://x/suggest-recipes', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) },
    body: JSON.stringify(body),
  })
const ask = (b: object = {}) => ({ language: 'en', mode: 'suggest', meal_type: 'supper', ...b })
async function call(s: ReturnType<typeof setup>, b: object = {}) {
  const r = await handleSuggestRecipes(post(ask(b)), s.deps)
  return { status: r.status, body: await r.json() }
}

describe('suggest-recipes: access', () => {
  it('needs a sign-in, a valid request and a household', async () => {
    expect((await handleSuggestRecipes(post(ask(), null), setup().deps)).status).toBe(401)
    // An expired sign-in: the token is there, but it names nobody.
    const expired = setup()
    const db = expired.deps.db()
    expired.deps.db = () => ({ ...db, userId: async () => null })
    expect((await call(expired)).status).toBe(401)
    expect((await call(setup(), { mode: 'chat' })).status).toBe(400)
    expect((await call(setup({ household: false }))).body).toEqual({ error: 'not_in_household' })
    expect((await call(setup({ provider: null }))).status).toBe(503)
    expect((await handleSuggestRecipes(new Request('http://x', { method: 'OPTIONS' }), setup().deps)).status).toBe(204)
  })
})

describe('suggest-recipes: one person in several households', () => {
  const H2 = '33333333-3333-4333-8333-333333333333'
  it('uses the household named in the request for the context and the count', async () => {
    const s = setup({ several: true })
    expect((await call(s, { household_id: H2 })).status).toBe(200)
    expect(s.calls.households).toEqual([`context ${H2}`, `quota ${H2}`])
  })

  it('asks which household when none is named and the person is in several', async () => {
    expect(await call(setup({ several: true }))).toEqual({ status: 400, body: { error: 'choose_household' } })
  })
})

describe('suggest-recipes: suggestions kept for the day', () => {
  it('makes suggestions for the meal, then gives the same ones again without an AI request', async () => {
    const s = setup()
    const first = await call(s)
    expect(first.status).toBe(200)
    expect(first.body.cached).toBe(false)
    expect(first.body.recipes).toHaveLength(4)
    expect(first.body.recipes.every((r: { mealType: string }) => r.mealType === 'supper')).toBe(true)
    expect(first.body.recipes[0].ingredients[0]).toMatchObject({ name: 'Chicken thighs', status: 'have', itemId: CHICKEN })

    const again = await call(s)
    expect(again.body).toEqual({ recipes: first.body.recipes, cached: true })
    expect(s.calls).toMatchObject({ quota: 1, provider: 1 })
  })

  it('makes new ones on refresh, for another meal, another day, or after the inventory changed', async () => {
    const s = setup()
    await call(s)
    await call(s, { refresh: true })
    expect(s.calls.provider).toBe(2)
    await call(s, { meal_type: 'lunch' })
    expect(s.calls.provider).toBe(3)
    // An item a suggestion uses is gone.
    s.ctx.inventory = s.ctx.inventory.filter((i) => i.id !== CHICKEN)
    await call(s)
    expect(s.calls.provider).toBe(4)
    await call(s)
    expect(s.calls.provider).toBe(4)
    s.nextDay()
    await call(s)
    expect(s.calls.provider).toBe(5)
  })

  it('keeps ready-made prompts the same way, separately from suggestions and per language', async () => {
    const s = setup()
    await call(s, { mode: 'prompt', prompt_key: 'quick' })
    await call(s, { mode: 'prompt', prompt_key: 'quick' })
    await call(s, { mode: 'prompt', prompt_key: 'quick', language: 'fr-CA' })
    await call(s)
    expect(s.calls.provider).toBe(3)
    expect([...s.kept.keys()].sort()).toEqual(['prompt:quick:supper:::en', 'prompt:quick:supper:::fr-CA:food-en', 'suggest::supper:::en'])
  })

  it('an occasion is kept for the day apart from the rest, and reaches the AI', async () => {
    const s = setup()
    const r = await call(s, { mode: 'occasion', occasion: 'christmas' })
    expect(r.status).toBe(200)
    expect(r.body.recipes).toHaveLength(4)
    expect(r.body.recipes.every((x: { title: string }) => x.title.startsWith('Christmas: '))).toBe(true)
    await call(s, { mode: 'occasion', occasion: 'christmas' })
    await call(s, { mode: 'occasion', occasion: 'winter' })
    expect(s.calls.provider).toBe(2)
    expect([...s.kept.keys()].sort()).toEqual(['occasion:christmas:supper:::en', 'occasion:winter:supper:::en'])
  })

  it('an occasion request needs its occasion', async () => {
    expect((await call(setup(), { mode: 'occasion' })).status).toBe(400)
    expect((await call(setup(), { mode: 'occasion', occasion: 'birthday' })).status).toBe(400)
  })

  it('"Quick" asks for 30 minutes at most', async () => {
    const r = await call(setup(), { mode: 'prompt', prompt_key: 'quick' })
    expect(r.body.recipes.every((x: { minutes: number }) => x.minutes <= 30)).toBe(true)
    // The AI is told so too, also when a longer time was picked before.
    const s = setup()
    const asked: (number | undefined)[] = []
    const real = s.deps.provider!
    s.deps.provider = { ...real, suggestRecipes: (i) => (asked.push(i.ask.maxMinutes), real.suggestRecipes(i)) }
    await call(s, { mode: 'prompt', prompt_key: 'quick', max_minutes: 60 })
    expect(asked).toEqual([30])
  })

  it('filters are part of the kept answer and are enforced', async () => {
    const s = setup()
    const r = await call(s, { max_minutes: 20, difficulties: ['hard'] })
    expect(r.body.recipes.length).toBeGreaterThan(0)
    expect(r.body.recipes.every((x: { minutes: number; difficulty: string }) => x.minutes <= 20 && x.difficulty === 'hard')).toBe(true)
    expect(keptKey(ask({ difficulties: ['hard', 'easy'] }) as never)).toBe('suggest::supper::easy+hard:en')
  })

  it('no cooking (filter or ready-made prompt): the rule is sent, cooking recipes are dropped, kept apart', async () => {
    const s = setup()
    const sent: boolean[] = []
    const suggest = s.deps.provider!.suggestRecipes
    s.deps.provider!.suggestRecipes = (i) => {
      sent.push(i.ask.noCook === true)
      return suggest(i)
    }
    const r = await call(s, { meal_type: 'lunch', no_cook: true })
    expect(r.status).toBe(200)
    expect(r.body.recipes.length).toBeGreaterThan(0)
    expect(r.body.recipes.every((x: { steps: string[] }) => x.steps.every((t) => !/cook/i.test(t)))).toBe(true)
    // The fake's every 4th recipe cooks: it is dropped.
    expect(r.body.recipes.some((x: { title: string }) => x.title.startsWith('Bake'))).toBe(false)
    await call(s, { mode: 'prompt', prompt_key: 'nocook', meal_type: 'lunch' })
    await call(s, { meal_type: 'lunch' })
    expect(sent).toEqual([true, true, false])
    expect([...s.kept.keys()].sort()).toEqual(['prompt:nocook:lunch:::en', 'suggest::lunch:::en', 'suggest::lunch:::en:nocook'])
  })

  it('more suggestions leave out what is on screen, and the day’s kept answer stays', async () => {
    const s = setup()
    const first = await call(s)
    const titles: string[] = first.body.recipes.map((r: { title: string }) => r.title)
    const sent: string[][] = []
    const provider = s.deps.provider as AIProvider
    s.deps.provider = { ...provider, suggestRecipes: (i) => (sent.push(i.ask.hiddenTitles), provider.suggestRecipes(i)) }
    const more = await call(s, { shown_titles: [titles[0]] })
    expect(more.body.cached).toBe(false)
    expect(sent[0][0]).toBe(titles[0])
    expect(more.body.recipes.map((r: { title: string }) => r.title)).not.toContain(titles[0])
    const again = await call(s)
    expect(again.body).toEqual({ recipes: first.body.recipes, cached: true })
    expect((await call(s, { shown_titles: [] })).status).toBe(400)
  })

  it('never returns a hidden recipe, even one kept from earlier', async () => {
    const s = setup()
    const first = await call(s)
    const title = first.body.recipes[0].title
    s.ctx.hiddenTitles = [title.toUpperCase()]
    const again = await call(s)
    expect(again.body.cached).toBe(true)
    expect(again.body.recipes.map((r: { title: string }) => r.title)).not.toContain(title)
  })

  it('chat and chosen ingredients are not kept', async () => {
    const s = setup()
    const chat = await call(s, { mode: 'chat', text: "I'd like a fish meal" })
    expect(chat.body.recipes).toHaveLength(3)
    expect(chat.body.recipes[0].ingredients.some((g: { name: string; status: string }) => g.name === 'Cod fillet' && g.status === 'missing')).toBe(true)
    await call(s, { mode: 'chat', text: "I'd like a fish meal" })
    const picked = await call(s, { mode: 'ingredients', item_ids: [CHICKEN, RICE] })
    expect(picked.body.recipes.every((r: { ingredients: { itemId: string }[] }) =>
      [CHICKEN, RICE].every((id) => r.ingredients.some((g) => g.itemId === id)))).toBe(true)
    expect(s.calls.provider).toBe(3)
    expect(s.kept.size).toBe(0)
  })

  it('chosen ingredients must be in the inventory', async () => {
    expect((await call(setup(), { mode: 'ingredients', item_ids: ['33333333-3333-4333-8333-333333333333'] })).status).toBe(400)
  })
})

describe('suggest-recipes: the week plan generator (2026-12-19)', () => {
  it('asks for one recipe per day for the meal, in one request, never kept', async () => {
    const s = setup()
    const sent: { count: number; text?: string; meal: string }[] = []
    const provider = s.deps.provider as AIProvider
    s.deps.provider = { ...provider, suggestRecipes: (i) => (sent.push({ count: i.ask.count, text: i.text, meal: i.ask.mealType }), provider.suggestRecipes(i)) }
    const r = await call(s, { mode: 'plan', count: 7, leftovers: true })
    expect(r.status).toBe(200)
    expect(r.body.recipes).toHaveLength(7)
    expect(new Set(r.body.recipes.map((x: { title: string }) => x.title)).size).toBe(7)
    expect(r.body).toMatchObject({ cached: false, used: 1 })
    expect(sent[0]).toMatchObject({ count: 7, meal: 'supper' })
    expect(sent[0].text).toContain('7 different supper recipes')
    expect(sent[0].text).toContain('leftovers for lunch the next day')
    // Asked again: a new request (a plan is never kept for the day).
    await call(s, { mode: 'plan', count: 3, meal_type: 'lunch', leftovers: true })
    expect(sent[1]).toMatchObject({ count: 3, meal: 'lunch' })
    expect(sent[1].text).not.toContain('leftovers') // only suppers make leftovers
    expect(s.calls.quota).toBe(2)
  })

  it('needs a count of 1 to 7, and only with a plan', async () => {
    const s = setup()
    expect((await call(s, { mode: 'plan' })).status).toBe(400)
    expect((await call(s, { mode: 'plan', count: 8 })).status).toBe(400)
    expect((await call(s, { mode: 'plan', count: 0 })).status).toBe(400)
    expect((await call(s, { count: 3 })).status).toBe(400)
    expect(s.calls.quota).toBe(0)
  })
})

describe('suggest-recipes: limits and failures', () => {
  it('stops at the household limit', async () => {
    const s = setup({ used: DAILY_LIMITS.recipe + 1 })
    expect(await call(s)).toEqual({ status: 429, body: { error: 'household_limit', limit: DAILY_LIMITS.recipe } })
    // Given back: it must not eat into the person's share in another household.
    expect(s.calls.refunds).toBe(1)
  })

  it('the last request of the day is still answered', async () => {
    const s = setup({ used: DAILY_LIMITS.recipe })
    expect((await call(s)).status).toBe(200)
    expect(s.calls.refunds).toBe(0)
  })

  it('a kept answer costs nothing even at the limit', async () => {
    const s = setup()
    await call(s)
    const after = setup({ used: DAILY_LIMITS.recipe + 1 })
    after.kept.set('suggest::supper:::en', s.kept.get('suggest::supper:::en')!)
    expect((await call(after)).body.cached).toBe(true)
  })

  it('gives the request back when the AI fails, with a clear code', async () => {
    const failing = (code: AIError['code']): AIProvider => ({
      ...new FakeProvider(),
      detectItems: new FakeProvider().detectItems,
      translateNames: new FakeProvider().translateNames,
      checkItem: new FakeProvider().checkItem, askRecipe: new FakeProvider().askRecipe, editRecipe: new FakeProvider().editRecipe, readFlyer: new FakeProvider().readFlyer, readList: new FakeProvider().readList, streamRecipes: new FakeProvider().streamRecipes,
      parseInventoryText: new FakeProvider().parseInventoryText, readRecipePage: new FakeProvider().readRecipePage, readCopiedRecipe: new FakeProvider().readCopiedRecipe,
      searchRecipe: new FakeProvider().searchRecipe,
      suggestRecipes: () => Promise.reject(new AIError(code)),
    })
    const s = setup({ provider: failing('ai_busy') })
    expect(await call(s)).toEqual({ status: 429, body: { error: 'ai_busy' } })
    expect(s.calls.refunds).toBe(1)
    expect((await call(setup({ provider: failing('ai_bad_output') }))).status).toBe(502)
  })
})

describe('suggest-recipes: a recipe from a site', () => {
  it('searches the named site and shows its source and Google search suggestions', async () => {
    const s = setup()
    const r = await call(s, { mode: 'chat', text: 'Give me a recipe for lunch from Ricardo' })
    expect(r.status).toBe(200)
    expect(r.body.recipes).toHaveLength(1)
    expect(r.body.recipes[0].source).toEqual({
      site: 'ricardocuisine.com',
      url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/fake-ricardocuisine.com',
    })
    expect(r.body.search.html).toContain('chip')
    expect(s.calls).toMatchObject({ searches: 1, quota: 0 })
    // Never kept (Google's terms).
    expect(s.kept.size).toBe(0)
  })

  it('opens a browser search instead when the searches are used up', async () => {
    const s = setup({ searchesLeft: 0 })
    const r = await call(s, { mode: 'chat', text: 'Give me a recipe for lunch from Ricardo with chicken' })
    expect(r.body).toEqual({
      recipes: [],
      cached: false,
      fallback: { reason: 'search_limit', site: 'Ricardo', url: 'https://www.google.com/search?q=site%3Aricardocuisine.com%20lunch%20chicken' },
    })
    expect(s.calls.provider).toBe(0)
  })

  it('opens a browser search when nothing from the site is found, or the search fails (given back)', async () => {
    const empty = await call(setup(), { mode: 'chat', text: 'nothing from Ricardo' })
    expect(empty.body.fallback.reason).toBe('search_empty')

    const broken: AIProvider = { ...new FakeProvider(), suggestRecipes: new FakeProvider().suggestRecipes, detectItems: new FakeProvider().detectItems,
      parseInventoryText: new FakeProvider().parseInventoryText, readRecipePage: new FakeProvider().readRecipePage, readCopiedRecipe: new FakeProvider().readCopiedRecipe, translateNames: new FakeProvider().translateNames, checkItem: new FakeProvider().checkItem, askRecipe: new FakeProvider().askRecipe, editRecipe: new FakeProvider().editRecipe, readFlyer: new FakeProvider().readFlyer, readList: new FakeProvider().readList, streamRecipes: new FakeProvider().streamRecipes, searchRecipe: () => Promise.reject(new AIError('ai_busy')) }
    const s = setup({ provider: broken })
    const failed = await call(s, { mode: 'chat', text: 'a recipe from Ricardo' })
    expect(failed.body.fallback.reason).toBe('search_failed')
    expect(s.calls.searchRefunds).toBe(1)
  })

  it('with no search model, opens the browser search at once and counts nothing', async () => {
    const s = setup({ provider: new FakeProvider({ canSearch: false }) })
    const r = await call(s, { mode: 'chat', text: 'a lunch recipe from Ricardo' })
    expect(r.status).toBe(200)
    expect(r.body.recipes).toEqual([])
    expect(r.body.fallback.reason).toBe('search_off')
    expect(r.body.fallback.url).toMatch(/^https:\/\/www\.google\.com\/search\?q=site%3Aricardocuisine\.com/)
    expect(s.calls.searches).toBe(0)
  })

  it('never shows a source that is not a page Google returned from that site', async () => {
    const other: AIProvider = {
      ...new FakeProvider(), suggestRecipes: new FakeProvider().suggestRecipes, detectItems: new FakeProvider().detectItems,
      parseInventoryText: new FakeProvider().parseInventoryText, readRecipePage: new FakeProvider().readRecipePage, readCopiedRecipe: new FakeProvider().readCopiedRecipe,
      translateNames: new FakeProvider().translateNames,
      checkItem: new FakeProvider().checkItem, askRecipe: new FakeProvider().askRecipe, editRecipe: new FakeProvider().editRecipe, readFlyer: new FakeProvider().readFlyer, readList: new FakeProvider().readList, streamRecipes: new FakeProvider().streamRecipes,
      searchRecipe: async (i, site) => {
        const r = await new FakeProvider().searchRecipe(i, site)
        return { ...r, value: { ...r.value, grounding: { groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/x', title: 'otherblog.com' } }] } } }
      },
    }
    const r = await call(setup({ provider: other }), { mode: 'chat', text: 'a recipe from Ricardo' })
    expect(r.body.recipes).toEqual([])
    expect(r.body.fallback.reason).toBe('search_empty')
  })

  it('chosen ingredients with a site search that site; a site not on the list is ignored', async () => {
    const s = setup()
    const r = await call(s, { mode: 'ingredients', item_ids: [CHICKEN], site: 'ricardocuisine.com' })
    expect(r.body.recipes[0].source.site).toBe('ricardocuisine.com')
    const notListed = await call(s, { mode: 'ingredients', item_ids: [CHICKEN], site: 'example.com' })
    expect(notListed.body.recipes[0].source).toBeNull()
  })
})

describe('Québec day', () => {
  it('uses the Québec date, not UTC', () => {
    expect(quebecToday(new Date('2026-12-19T03:00:00Z'))).toBe('2026-12-18')
    expect(quebecToday(new Date('2026-12-19T06:00:00Z'))).toBe('2026-12-19')
  })
})

describe('suggest-recipes: sections and substitutes (M7)', () => {
  it('with favorites, the default suggestions come in three sections, kept apart from the plain ones', async () => {
    const s = setup({ favorites: [{ title: 'Pâté chinois', site: 'ricardocuisine.com' }] })
    const r = await call(s)
    expect(r.status).toBe(200)
    expect(r.body.recipes.map((x: { section: string }) => x.section)).toEqual(['have', 'have', 'have', 'like', 'like', 'new', 'new'])
    expect(s.kept.has('suggest::supper:::en:sections')).toBe(true)
    expect(s.kept.has('suggest::supper:::en')).toBe(false)
    expect((await call(s)).body.cached).toBe(true)
    // Ready-made prompts and chat stay one list.
    const p = await call(s, { mode: 'prompt', prompt_key: 'quick' })
    expect(p.body.recipes.every((x: object) => !('section' in x))).toBe(true)
  })

  it('a suggestion starred after the day’s answer was kept is not shown again in the sections', async () => {
    const s = setup({ favorites: [{ title: 'Pâté chinois', site: null }] })
    const first = (await call(s)).body.recipes as { title: string }[]
    s.ctx.favorites = [{ title: first[3].title, site: null }, ...s.ctx.favorites]
    const again = await call(s)
    expect(again.body.cached).toBe(true)
    expect(again.body.recipes.map((r: { title: string }) => r.title)).toEqual(first.filter((_, i) => i !== 3).map((r) => r.title))
  })

  it('never suggests a favorite again, and keeps a substitute only for a missing ingredient', async () => {
    const fake = new FakeProvider()
    const provider: AIProvider = Object.assign(Object.create(fake), {
      suggestRecipes: async () => ({
        model: 'x',
        value: [
          { title: 'Pâté Chinois', meal_type: 'supper', total_minutes: 40, difficulty: 'easy', servings: 4, ingredients: [{ name: 'Beef', staple: false }], steps: ['Cook.'], section: 'like' },
          {
            title: 'Rice bowl', meal_type: 'supper', total_minutes: 20, difficulty: 'easy', servings: 2, steps: ['Cook.'],
            ingredients: [
              { name: 'Rice', item_id: RICE, staple: false, substitute: 'Quinoa' },
              { name: 'Chicken breast', staple: false, substitute: 'Chicken thighs', substitute_item_id: CHICKEN },
              { name: 'Tofu', staple: false, substitute: 'Paneer', substitute_item_id: 'not-an-item' },
              { name: 'Leek', staple: false, substitute: 'leek' },
            ],
          },
        ],
      }),
    })
    const r = await call(setup({ provider, favorites: [{ title: 'Pâté chinois', site: null }] }))
    expect(r.body.recipes.map((x: { title: string }) => x.title)).toEqual(['Rice bowl'])
    expect(r.body.recipes[0].section).toBe('have')
    expect(r.body.recipes[0].ingredients.map((g: { substitute?: unknown }) => g.substitute ?? null)).toEqual([
      null,
      { name: 'Chicken thighs', itemId: CHICKEN },
      { name: 'Paneer', itemId: null },
      null,
    ])
  })
})

describe('what is kept, and expired food', () => {
  const plain = { language: 'en', mode: 'suggest', meal_type: 'supper' } as never

  it('a diet is part of the key only when the household has one', () => {
    expect(keptKey(plain, false, 'en', null)).toBe('suggest::supper:::en')
    expect(keptKey(plain, false, 'en', '  ')).toBe('suggest::supper:::en')
    expect(dietHash('vegetarian')).toBe('d2cc9629')
    expect(keptKey(plain, false, 'en', 'vegetarian')).toBe('suggest::supper:::en:diet-d2cc9629')
  })

  it('changing the diet asks again', async () => {
    const s = setup()
    await call(s, {})
    s.ctx.dietaryPreference = 'vegetarian'
    const r = await call(s, {})
    expect(r.body.cached).toBe(false)
    expect(s.calls.provider).toBe(2)
  })

  it('disliked foods: part of the key, sent to the AI, and a changed list asks again', async () => {
    expect(keptKey(plain, false, 'en', null, [])).toBe('suggest::supper:::en')
    // The app's copy gives the same value (apps/web/src/Freshness.test.tsx).
    expect(dislikesHash(['Olives', 'Pâté'])).toBe(dislikesHash(['pate', 'olives']))
    expect(keptKey(plain, true, 'en', 'vegetarian', ['Olives'])).toBe(`suggest::supper:::en:diet-d2cc9629:no-${dislikesHash(['olives'])}:sections`)
    const s = setup()
    await call(s, {})
    s.ctx.disliked = ['Olives']
    const suggest = vi.spyOn(s.deps.provider!, 'suggestRecipes')
    expect((await call(s, {})).body.cached).toBe(false)
    expect(suggest.mock.calls[0][0].ask.disliked).toEqual(['Olives'])
    expect((await call(s, {})).body.cached).toBe(true)
  })

  it('an empty answer is not kept for the day', async () => {
    const s = setup()
    s.deps.provider!.suggestRecipes = async () => ({ value: [], model: 'fake' })
    expect((await call(s, {})).body.recipes).toEqual([])
    expect(s.kept.size).toBe(0)
  })

  it('food past its date is never "have"', async () => {
    const s = setup()
    s.deps.today = () => '2026-12-20'
    const r = await call(s, {})
    const chicken = r.body.recipes.flatMap((x: { ingredients: { itemId: string | null }[] }) => x.ingredients).filter((g: { itemId: string | null }) => g.itemId === CHICKEN)
    expect(chicken).toEqual([])
    const chosen = await call(s, { mode: 'ingredients', item_ids: [CHICKEN] })
    expect(chosen.body.recipes.length).toBeGreaterThan(0)
  })
})
