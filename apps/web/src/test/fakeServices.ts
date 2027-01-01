import type { FoundProduct, PackageSize } from '../lib/barcode'
import type { ErrorLine } from '../lib/errorLog'
import {
  CHAIN_SITES,
  ServiceError,
  type Store,
  type FeedStatus,
  type Household,
  type InventoryChange,
  type InventoryItem,
  type ItemSuggestion,
  type FlyerDeal, type WrittenLine,
  type ItemToCheck,
  type Invite,
  type Member,
  type MyHousehold,
  type PreparedPhoto,
  type PushAddress,
  type Profile,
  type ProposedChange,
  type RecipeWish,
  type ProposedItem,
  type ReceiptRead,
  type Services,
  type Session,
  type DislikedFood,
  type ExactFood,
  type HiddenRecipe,
  type LinkAnswer,
  type Recipe,
  type RecipeAnswer, type RecipeEditAnswer,
  type RecipeRequest,
  type RecipeSite,
  type PlannedMeal,
  type SavedRecipe,
  type ShoppingChange,
  type ShoppingItem,
  type RegularItem,
  type FoodOutcomes,
  type Feedback,
  type RemovedAs,
} from '../services/types'
import { dietHash, dislikesHash, keptForDiet } from '../lib/chefPick'
import { findLink, titleKey } from '../lib/recipes'
import { nextDays } from '../lib/week'

/** A made-up public push key (65 bytes, base64url), as the server would give. */
export const FAKE_PUSH_KEY = 'B' + 'A'.repeat(86)

type FakeOptions = {
  signedIn?: boolean
  /** Signed in as a guest (invitation code, no email). */
  guest?: boolean
  household?: boolean
  failHouseholdLoad?: boolean
  /** Extra members after "me" (u1). */
  otherMembers?: Member[]
  /** My level in the household (member rights); default owner. */
  myRole?: Member['role']
  items?: Partial<InventoryItem>[]
}

/** A recipe for tests. */
export function fakeRecipe(p: Partial<Recipe> = {}): Recipe {
  return {
    title: 'Chicken soup', mealType: 'supper', minutes: 30, difficulty: 'easy', servings: 4,
    ingredients: [
      { name: 'Chicken', quantity: '500 g', status: 'have', itemId: 'chicken' },
      { name: 'Leek', quantity: '1', status: 'missing', itemId: null },
      { name: 'Salt', quantity: null, status: 'staple', itemId: null },
    ],
    steps: ['Cook.', 'Serve.'],
    source: null,
    ...p,
  }
}

let nextId = 1

export function fakeItem(p: Partial<InventoryItem> = {}): InventoryItem {
  const id = p.id ?? `i${nextId++}`
  return {
    id,
    householdId: 'h1',
    name: 'Item',
    canonicalName: null,
    category: 'other',
    quantity: null,
    unit: null,
    location: 'fridge',
    addedAt: '2026-12-01T12:00:00Z',
    expiresOn: null,
    expiryEstimated: false,
    status: 'ok',
    openedOn: null,
    confirmed: true,
    updatedAt: '2026-12-01T12:00:00Z',
    ...p,
  }
}

/** Other foods, to have enough for the Inventory to show its search and filters (8). */
export const moreFoods = (n: number, p: Partial<InventoryItem> = {}): Partial<InventoryItem>[] =>
  Array.from({ length: n }, (_, i) => ({ name: `Zz extra ${i + 1}`, ...p }))

/** In-memory backend for UI tests. Mirrors the rules enforced by the database. */
/** English and French names the fake AI translates (saved names after a language change). */
const FAKE_WORDS: [string, string][] = [['Milk 2%', 'Lait 2 %'], ['Milk', 'Lait'], ['Bread', 'Pain'], ['Eggs', 'Œufs'], ['Chicken', 'Poulet'], ['Apples', 'Pommes']]

export function createFakeServices(opts: FakeOptions = {}) {
  const VALID_CODE = '123456'
  const listeners = new Set<(s: Session | null) => void>()
  const feeds = new Set<{ onChange: (c: InventoryChange) => void; onStatus: (s: FeedStatus) => void }>()
  const state = {
    session: (opts.signedIn
      ? opts.guest
        ? { userId: 'u1', email: '', anonymous: true }
        : { userId: 'u1', email: 'sasha@example.com', anonymous: false }
      : null) as Session | null,
    displayName: 'sasha',
    profile: {
      preferredLanguage: 'en',
      units: 'metric',
      timeZone: 'America/Toronto',
      notifyTime: '08:00',
      notifyDaysBefore: 2,
      eatReminder: false,
      eatReminderTime: '19:30',
      thawReminder: false,
    } as Omit<Profile, 'id' | 'displayName'>,
    /** Phones saved for alerts (push addresses). */
    pushAddresses: [] as PushAddress[],
    pushTests: 0,
    /** The person's first household (null: none yet). `others`: the ones they also belong to (M10). */
    mine: null as Omit<MyHousehold, 'all'> | null,
    others: [] as Omit<MyHousehold, 'all'>[],
    /** The household each AI or recipe request was sent for. */
    aiHouseholds: [] as string[],
    invite: null as Invite | null,
    joinableCode: 'ABCDEFGH',
    /** A "Share the app" code that starts a household; used once. */
    appCode: 'HOME2345' as string | null,
    appInvites: 0,
    revokedInvites: [] as string[],
    appInviteError: null as ServiceError | null,
    sentEmails: [] as string[],
    /** Emails that already belong to another account. */
    takenEmails: [] as string[],
    failHouseholdLoad: opts.failHouseholdLoad ?? false,
    /** When true, every call that needs the network fails like it does offline. */
    offline: false,
    items: (opts.items ?? []).map(fakeItem),
    /** Items removed by clearLocation, kept so restore can bring them back. */
    removedItems: [] as InventoryItem[],
    removedAs: new Map<string, RemovedAs>(),
    removedAt: new Map<string, string>(),
    /** What the fake AI answers (per call for photos: one entry per request; an error fails that request). */
    aiItems: [] as (ProposedItem[] | ServiceError)[],
    /** Packages not recognized, per photo request, in order. */
    aiUnnamed: [] as number[],
    /** A receipt's other lines and printed count, per photo request, in order (undefined: none). */
    aiReceipt: [] as (ReceiptRead | undefined)[],
    /** The names sent with a second look, per photo request. */
    aiListed: [] as (string[] | undefined)[],
    /** Inventory writes (add, update, remove) left before the next one fails like a dropped connection. */
    writesBeforeFailure: null as number | null,
    lostAnswers: 0,
    noReads: false,
    aiChanges: [] as ProposedChange[],
    aiRecipeWish: null as RecipeWish | null,
    aiCooked: [] as string[],
    aiError: null as ServiceError | null,
    aiPhotoCalls: [] as PreparedPhoto[][],
    /** Most photo requests that were waiting for an answer at the same time. */
    aiPhotoMostAtOnce: 0,
    aiTextCalls: [] as string[],
    /** Every recipe request that reached the "server" (kept answers included). */
    recipeCalls: [] as RecipeRequest[],
    /** Recipe requests that used the AI (not kept ones). */
    recipeAiCalls: 0,
    /** Photos of recipes read (readCopied). */
    recipePhotoCalls: 0,
    /** What the fake AI answers next for recipes (else made from the inventory). */
    recipeAnswers: [] as (Recipe[] | ServiceError)[],
    /** Streamed recipe requests wait in `recipeStreams` for the test to hand them over. */
    holdRecipes: false,
    recipeStreams: [] as { next: () => void; end: (partial?: boolean) => void; fail: (e: Error) => void }[],
    /** Answers kept for the day, by request key (as the function does). */
    keptRecipes: new Map<string, Recipe[]>(),
    /** false: like the live function with no search model (its default, as none is free). */
    canSearch: true,
    webSearchesLeft: 5,
    hiddenRecipes: [] as HiddenRecipe[],
    disliked: [] as DislikedFood[],
    savedRecipes: [] as SavedRecipe[],
    mealPlan: [] as PlannedMeal[],
    /** Shared links read so far (the text sent), and scripted answers (else a recipe named after the link). */
    linkCalls: [] as string[],
    linkAnswers: [] as (Partial<LinkAnswer> | ServiceError)[],
    /** Ask about the recipe: what was asked, and scripted answers (else a stock answer). */
    askCalls: [] as { title: string; question: string; servings: number }[],
    askAnswers: [] as (string | ServiceError)[],
    /** Changes asked for on a recipe (changeWithAi), and the answers to give (then: for 8). */
    editCalls: [] as { recipe: Recipe; request: string; language: string }[],
    editAnswers: [] as (Partial<RecipeEditAnswer> | ServiceError)[],
    /** What readCopied got: the text, 'photo', or '2 photos' and '3 photos'. */
    copiedCalls: [] as string[],
    sites: [
      { id: 's1', name: 'Ricardo', domain: 'ricardocuisine.com' },
      { id: 's2', name: 'Allrecipes', domain: 'allrecipes.com' },
    ] as RecipeSite[],
    shoppingItems: [] as ShoppingItem[],
    regulars: [] as RegularItem[],
    aisleOrder: [] as string[],
    exactFoods: [] as ExactFood[],
    aiTranslateCalls: [] as string[][],
    aiCheckCalls: [] as ItemToCheck[],
    /** What the rename check answers (null: everything fits). */
    aiCheck: null as ItemSuggestion | null,
    /** Flyer reads: the pages and list sent; the deals the next read returns. */
    aiFlyerCalls: [] as { pages: string[]; list: string[] }[],
    aiFlyerDeals: [] as FlyerDeal[],
    aiFlyerEnded: 0,
    aiListCalls: [] as string[][],
    aiListLines: [] as WrittenLine[],
    errorLines: [] as ErrorLine[],
    /** Feedback sent; the sixth is refused, like the server's 5 a day. */
    feedback: [] as Feedback[],
    /** Barcodes the fake product database knows; lookups asked. */
    products: {} as Record<string, FoundProduct>,
    /** Package sizes by search text; a search not listed fails as if offline. */
    packageSizes: {} as Record<string, PackageSize[]>,
    sizeLookups: [] as string[],
    productLookups: [] as string[],
    /** Milliseconds each product lookup takes (a real network answer arrives after React re-renders). */
    productDelayMs: 0,
    /** This month's counts (used up, thrown out), and last month's when set. */
    outcomes: { used: 0, thrown: 0 } as FoodOutcomes,
    /** Every month the household has counts for, oldest first. */
    outcomeMonths: [] as { month: string; used: number; thrown: number }[],
    stores: [
      { id: 'st-metro', banner: 'metro', name: 'Metro', website: 'https://www.metro.ca' },
      { id: 'st-superc', banner: 'superc', name: 'Super C', website: 'https://www.superc.ca' },
      { id: 'st-maxi', banner: 'maxi', name: 'Maxi', website: 'https://www.maxi.ca' },
      { id: 'st-iga', banner: 'iga', name: 'IGA', website: 'https://www.iga.net' },
    ] as Store[],
  }
  const emit = () => listeners.forEach((l) => l(state.session))
  const me = (role: Member['role'] = 'owner'): Member => ({ userId: 'u1', displayName: state.displayName, role })
  const online = () => {
    if (state.offline) throw new ServiceError('network')
  }
  const write = () => {
    online()
    if (state.writesBeforeFailure === 0) {
      state.writesBeforeFailure = null
      throw new ServiceError('network')
    }
    if (state.writesBeforeFailure !== null) state.writesBeforeFailure--
  }
  /** Saved, but the answer gets lost on the way back (`state.lostAnswers` times). */
  const answer = <T,>(saved: T): T => {
    if (state.lostAnswers === 0) return saved
    state.lostAnswers--
    throw new ServiceError('network')
  }
  /** `state.noReads`: once an answer is lost, the lists can't be read either, until the live feed is
   *  back (remoteChange). Not a number of times: the lists also reload by themselves. */
  const reads = () => {
    online()
    if (!state.noReads || state.lostAnswers > 0) return
    throw new ServiceError('network')
  }
  /** As the database keeps it: two decimals. */
  const kept = (q: number | null | undefined) => (q == null ? null : Math.round(q * 100) / 100)
  if (opts.household) {
    state.mine = {
      household: { id: 'h1', name: 'Chez nous', dietaryPreference: null, language: 'fr-CA' },
      members: [me(opts.myRole), ...(opts.otherMembers ?? [])],
    }
  }

  /** Every household the person is in, the first one first. */
  const pool = () => [...(state.mine ? [state.mine] : []), ...state.others]
  function membership(id: string) {
    const h = pool().find((x) => x.household.id === id)
    if (!h) throw new ServiceError('not_in_household')
    return h
  }
  function addMembership(h: Omit<MyHousehold, 'all'>) {
    if (state.mine) state.others = [...state.others, h]
    else state.mine = h
  }
  function replaceMembership(id: string, h: Omit<MyHousehold, 'all'>) {
    if (state.mine?.household.id === id) state.mine = h
    else state.others = state.others.map((x) => (x.household.id === id ? h : x))
  }
  function dropMembership(id: string) {
    if (state.mine?.household.id === id) state.mine = state.others.shift() ?? null
    else state.others = state.others.filter((x) => x.household.id !== id)
  }

  /** Simulates a change made on another device, delivered through the live feed. */
  function remoteChange(change: InventoryChange) {
    state.noReads = false
    if (change.type === 'upsert') {
      state.items = [...state.items.filter((i) => i.id !== change.item.id), change.item]
    } else {
      state.items = state.items.filter((i) => i.id !== change.id)
    }
    feeds.forEach((f) => f.onChange(change))
  }

  let inFlight = 0
  const ai: Services['ai'] = {
    analyzePhotos: async (householdId, photos, _language, listed) => {
      online()
      state.aiHouseholds.push(householdId)
      state.aiPhotoCalls.push(photos)
      state.aiListed.push(listed)
      const unnamed = state.aiUnnamed.shift()
      const receipt = state.aiReceipt.shift()
      const next = state.aiItems.shift() ?? []
      inFlight++
      state.aiPhotoMostAtOnce = Math.max(state.aiPhotoMostAtOnce, inFlight)
      await new Promise((r) => setTimeout(r, 0))
      inFlight--
      if (state.aiError) throw state.aiError
      if (next instanceof ServiceError) throw next
      return { items: next, unnamed, ...(receipt ? { receipt } : {}), usage: { used: state.aiPhotoCalls.length, limit: 30 } }
    },
    parseText: async (householdId, text) => {
      online()
      state.aiHouseholds.push(householdId)
      state.aiTextCalls.push(text)
      if (state.aiError) throw state.aiError
      return { changes: state.aiChanges, recipe: state.aiRecipeWish, cooked: state.aiCooked, usage: { used: state.aiTextCalls.length, limit: 60 } }
    },
    translateNames: async (householdId, names) => {
      online()
      state.aiHouseholds.push(householdId)
      state.aiTranslateCalls.push(names)
      if (state.aiError) throw state.aiError
      const language = (state.mine?.household.id === householdId ? state.mine.household.language : null) ?? 'fr-CA'
      const from = language === 'fr-CA' ? 0 : 1
      const out = names.flatMap((n, i) => {
        const pair = FAKE_WORDS.find((w) => w[from].toLowerCase() === n.toLowerCase())
        return pair ? [{ i, name: pair[1 - from] }] : []
      })
      return { language, names: out, usage: { used: state.aiTextCalls.length + state.aiTranslateCalls.length, limit: 60 } }
    },
    checkItem: async (householdId, item) => {
      online()
      state.aiHouseholds.push(householdId)
      state.aiCheckCalls.push(item)
      if (state.aiError) throw state.aiError
      return { suggestion: state.aiCheck, usage: { used: state.aiCheckCalls.length, limit: 60 } }
    },
    readFlyer: async (householdId, pages, list) => {
      online()
      state.aiHouseholds.push(householdId)
      state.aiFlyerCalls.push({ pages, list })
      await new Promise((r) => setTimeout(r, 0))
      if (state.aiError) throw state.aiError
      return { deals: state.aiFlyerDeals, ended: state.aiFlyerEnded, usage: { used: state.aiFlyerCalls.length, limit: 30 } }
    },
    readList: async (householdId, photos) => {
      online()
      state.aiHouseholds.push(householdId)
      state.aiListCalls.push(photos)
      await new Promise((r) => setTimeout(r, 0))
      if (state.aiError) throw state.aiError
      return { lines: state.aiListLines, usage: { used: state.aiListCalls.length, limit: 100 } }
    },
  }
  const shoppingFeeds = new Set<{ onChange: (c: ShoppingChange) => void; onStatus: (s: FeedStatus) => void }>()
  /** A change to the shopping list made on another phone. */
  function remoteShoppingChange(change: ShoppingChange) {
    if (change.type === 'upsert') state.shoppingItems = [...state.shoppingItems.filter((i) => i.id !== change.item.id), change.item]
    else state.shoppingItems = state.shoppingItems.filter((i) => i.id !== change.id)
    shoppingFeeds.forEach((f) => f.onChange(change))
  }

  /** Recipes made from the inventory, closest to expiry first, following the request. */
  function madeRecipes(r: RecipeRequest, count: number): Recipe[] {
    const pool = r.itemIds?.length ? state.items.filter((i) => r.itemIds!.includes(i.id)) : [...state.items]
    pool.sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999'))
    const kinds = ['Skillet', 'Soup', 'Salad', 'Bake']
    return Array.from({ length: count }, (_, n) => {
      const main = pool[n % Math.max(pool.length, 1)]
      const used = r.itemIds?.length ? pool : main ? [main] : []
      return fakeRecipe({
        title: `${kinds[n % 4]} with ${main?.name ?? 'vegetables'}${n >= kinds.length ? ` ${n + 1}` : ''}${state.recipeAiCalls > 1 ? ` #${state.recipeAiCalls}` : ''}`,
        mealType: r.mealType,
        minutes: Math.min(r.maxMinutes ?? 40, r.promptKey === 'quick' ? 25 : [15, 30, 40, 60][n % 4]),
        difficulty: r.difficulties?.[0] ?? (['easy', 'medium', 'easy', 'hard'] as const)[n % 4],
        // Tags (2026-12-21): what was asked for, otherwise one cuisine per recipe.
        tags: {
          cuisine: r.cuisines?.[0] ?? (['italian', 'mexican', 'quebec', 'thai'] as const)[n % 4],
          main: r.mains?.[0] ?? 'vegetables',
          dish: r.dishes?.[0] ?? (['stir_fry', 'soup', 'salad', 'casserole'] as const)[n % 4],
          methods: r.methods ?? ['one_pot'],
          meatless: r.meatless === true || n % 2 === 0,
        },
        ...(n === 0 ? { tip: 'Cook the onion slowly for more flavour.' } : {}),
        ingredients: [
          ...used.map((i) => ({ name: i.name, quantity: '1', status: 'have' as const, itemId: i.id })),
          ...(/fish|poisson/i.test(r.text ?? '') ? [{ name: 'Cod fillet', quantity: '400 g', status: 'missing' as const, itemId: null }] : []),
          { name: 'Onion', quantity: '1', status: 'missing' as const, itemId: null },
          { name: 'Salt', quantity: null, status: 'staple' as const, itemId: null },
        ],
      })
    })
  }

  const recipes: Services['recipes'] = {
    suggest: async (householdId, r, language, onRecipe): Promise<RecipeAnswer> => {
      online()
      state.aiHouseholds.push(householdId)
      state.recipeCalls.push(r)
      const none = { usage: null, searchSuggestionsHtml: null, fallback: null }
      const hidden = new Set(state.hiddenRecipes.map((h) => titleKey(h.title)))
      const site = r.mode === 'chat' ? state.sites.find((s) => new RegExp(`\\b${s.name}\\b`, 'i').test(r.text ?? ''))
        : r.mode === 'ingredients' && r.site ? state.sites.find((s) => s.domain === r.site) : undefined
      if (site) {
        const url = `https://www.google.com/search?q=${encodeURIComponent(`site:${site.domain} search`)}`
        if (!state.canSearch) return { recipes: [], cached: false, ...none, fallback: { reason: 'search_off', site: site.name, url } }
        if (state.webSearchesLeft <= 0) return { recipes: [], cached: false, ...none, fallback: { reason: 'search_limit', site: site.name, url } }
        state.webSearchesLeft--
        const [found] = madeRecipes(r, 1)
        return {
          recipes: [{ ...found, title: `${found.title} (${site.name})`, source: { site: site.domain, url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/x' } }],
          cached: false, usage: null, fallback: null,
          searchSuggestionsHtml: '<div class="chip"><a href="https://www.google.com/search?q=x">x</a></div>',
        }
      }
      const diet = state.mine?.household.id === householdId ? state.mine.household.dietaryPreference?.trim() : null
      const dietMark = (diet ? `:diet-${dietHash(diet)}` : '') + (state.disliked.length ? `:no-${dislikesHash(state.disliked.map((d) => d.name))}` : '')
      // With a favorite, the default suggestions come in three sections (as the function does).
      const sections = r.mode === 'suggest' && state.savedRecipes.some((x) => x.starred)
      const key = [r.mode, r.promptKey ?? r.occasion ?? '', r.mealType, r.maxMinutes ?? '', [...(r.difficulties ?? [])].sort().join('+'), language].join(':') + (sections ? ':sections' : '') + dietMark + JSON.stringify([r.cuisines, r.mains, r.dishes, r.methods, r.meatless])
      const keepable = r.mode === 'suggest' || r.mode === 'prompt' || r.mode === 'occasion'
      const more = (r.shownTitles?.length ?? 0) > 0
      const kept = keepable && !r.refresh && !more ? state.keptRecipes.get(key) : undefined
      if (kept) return { recipes: kept.filter((x) => !hidden.has(titleKey(x.title))), cached: true, ...none }
      state.recipeAiCalls++
      await new Promise((res) => setTimeout(res, 0))
      const next = state.recipeAnswers.shift()
      if (next instanceof ServiceError) throw next
      const count = r.mode === 'plan' ? (r.count ?? 7) : sections ? 7 : r.mode === 'chat' || r.mode === 'ingredients' ? 3 : 4
      const favorites = new Set(state.savedRecipes.filter((x) => x.starred).map((x) => titleKey(x.recipe.title)))
      const made = (next ?? madeRecipes(r, count))
        .map((x, n) => (sections && !next ? { ...x, title: n < 3 ? x.title : `${n < 5 ? 'Like your favorites' : 'Something new'} ${n + 1}`, section: n < 3 ? 'have' : n < 5 ? 'like' : 'new' } as Recipe : x))
        .filter((x) => !hidden.has(titleKey(x.title)) && !(sections && favorites.has(titleKey(x.title))))
        .filter((x) => !r.shownTitles?.some((s) => titleKey(s) === titleKey(x.title)))
      const answer: RecipeAnswer = { recipes: made, cached: false, usage: { used: state.recipeAiCalls, limit: 40 }, searchSuggestionsHtml: null, fallback: null }
      if (onRecipe && state.holdRecipes) {
        // Arrival driven by the test, one recipe at a time.
        return new Promise((resolve, reject) => {
          const sent: Recipe[] = []
          state.recipeStreams.push({
            next: () => {
              const recipe = made[sent.length]
              sent.push(recipe)
              onRecipe(recipe)
            },
            end: (partial) => resolve({ ...answer, recipes: partial ? sent : made, usage: partial ? null : answer.usage, ...(partial ? { partial } : {}) }),
            fail: reject,
          })
        })
      }
      if (onRecipe) made.forEach(onRecipe)
      if (keepable && !more && made.length) state.keptRecipes.set(key, made)
      return answer
    },
    keptToday: async (_h, _day, language, diet) => {
      online()
      const hidden = new Set(state.hiddenRecipes.map((h) => titleKey(h.title)))
      return [...state.keptRecipes]
        .filter(([key]) => key.startsWith('suggest:') && key.includes(`:${language}`) && keptForDiet(key, diet, state.disliked.map((d) => d.name)))
        .flatMap(([, list]) => list)
        .filter((r) => !hidden.has(titleKey(r.title)))
    },
    readLink: async (householdId, text): Promise<LinkAnswer> => {
      online()
      state.aiHouseholds.push(householdId)
      state.linkCalls.push(text)
      await new Promise((res) => setTimeout(res, 0))
      const url = findLink(text)
      if (!url) throw new ServiceError('bad_link')
      const site = new URL(url).hostname.replace(/^www\./, '')
      const next = state.linkAnswers.shift()
      if (next instanceof ServiceError) throw next
      state.recipeAiCalls++
      const slug = (new URL(url).pathname.split('/').filter(Boolean).pop() ?? '').replace(/^\d+-?/, '').replace(/-/g, ' ') || 'recipe from the page'
      const recipe = fakeRecipe({ title: slug[0].toUpperCase() + slug.slice(1), source: { site, url } })
      return { recipe, reason: null, site, kind: 'recipe', usage: { used: state.recipeAiCalls, limit: 40 }, ...next }
    },
    readCopied: async (householdId, from): Promise<LinkAnswer> => {
      online()
      state.aiHouseholds.push(householdId)
      state.copiedCalls.push('photos' in from ? (from.photos.length === 1 ? 'photo' : `${from.photos.length} photos`) : from.text)
      await new Promise((res) => setTimeout(res, 0))
      const next = state.linkAnswers.shift()
      if (next instanceof ServiceError) throw next
      const photo = 'photos' in from
      if (photo) state.recipePhotoCalls += from.photos.length
      else state.recipeAiCalls++
      const title = photo ? 'Recipe from the photo' : (from.text.split('\n').map((l) => l.trim()).find(Boolean) ?? 'Recipe').slice(0, 80)
      const usage = photo ? { used: state.recipePhotoCalls, limit: 100 } : { used: state.recipeAiCalls, limit: 40 }
      return { recipe: fakeRecipe({ title, source: null, copied: photo ? 'photo' : 'text' }), reason: null, site: null, kind: photo ? 'photo' : 'recipe', usage, ...next }
    },
    ask: async (householdId, recipe, question) => {
      online()
      state.aiHouseholds.push(householdId)
      state.askCalls.push({ title: recipe.title, question, servings: recipe.servings })
      await new Promise((res) => setTimeout(res, 0))
      const next = state.askAnswers.shift()
      if (next instanceof ServiceError) throw next
      state.recipeAiCalls++
      return { answer: next ?? `About ${recipe.title}: yes, use what you have.`, usage: { used: state.recipeAiCalls, limit: 40 } }
    },
    changeWithAi: async (householdId, recipe, request, language) => {
      online()
      state.aiHouseholds.push(householdId)
      state.editCalls.push({ recipe, request, language })
      await new Promise((res) => setTimeout(res, 0))
      const next = state.editAnswers.shift()
      if (next instanceof ServiceError) throw next
      state.recipeAiCalls++
      return { recipe: { ...recipe, servings: 8 }, changes: ['Now for 8 people.'], reason: null, usage: { used: state.recipeAiCalls, limit: 40 }, ...next }
    },
    hidden: async () => {
      online()
      return [...state.hiddenRecipes]
    },
    hide: async (_h, title) => {
      online()
      const existing = state.hiddenRecipes.find((h) => titleKey(h.title) === titleKey(title))
      if (existing) return existing
      const h = { id: `hidden-${nextId++}`, title, createdAt: new Date().toISOString() }
      state.hiddenRecipes = [h, ...state.hiddenRecipes]
      return h
    },
    unhide: async (id) => {
      online()
      state.hiddenRecipes = state.hiddenRecipes.filter((h) => h.id !== id)
    },
    disliked: async () => {
      online()
      return [...state.disliked]
    },
    addDisliked: async (_h, names) => {
      online()
      const there = new Set(state.disliked.map((d) => titleKey(d.name)))
      state.disliked = [...state.disliked, ...names.filter((n) => !there.has(titleKey(n))).map((name) => ({ id: `disliked-${nextId++}`, name }))]
      return [...state.disliked]
    },
    removeDisliked: async (id) => {
      online()
      state.disliked = state.disliked.filter((d) => d.id !== id)
    },
    sites: async () => {
      online()
      return [...state.sites].sort((a, b) => a.name.localeCompare(b.name))
    },
    addSite: async (_h, name, domain) => {
      online()
      if (state.sites.some((s) => s.domain === domain)) throw new ServiceError('site_exists')
      if (state.sites.length >= 20) throw new ServiceError('too_many_sites')
      const site = { id: `site-${nextId++}`, name, domain }
      state.sites = [...state.sites, site]
      return site
    },
    removeSite: async (id) => {
      online()
      state.sites = state.sites.filter((s) => s.id !== id)
    },
    saved: async () => {
      online()
      return [...state.savedRecipes].sort((a, b) => Number(b.starred) - Number(a.starred) || b.createdAt.localeCompare(a.createdAt))
    },
    save: async (_h, recipe, starred, plannedUntil) => {
      online()
      const existing = state.savedRecipes.find((s) => titleKey(s.recipe.title) === titleKey(recipe.title))
      if (existing) {
        if (starred) Object.assign(existing, { starred: true, plannedUntil: null })
        return { ...existing }
      }
      if (state.savedRecipes.length >= 200) throw new ServiceError('saved_full')
      const s: SavedRecipe = { id: `saved-${nextId++}`, recipe, starred, createdAt: new Date(Date.now() + nextId).toISOString(), plannedUntil: plannedUntil && !starred ? plannedUntil : null }
      state.savedRecipes = [s, ...state.savedRecipes]
      return answer({ ...s })
    },
    setStarred: async (id, starred) => {
      online()
      if (!state.savedRecipes.some((s) => s.id === id)) throw new ServiceError('saved_gone')
      state.savedRecipes = state.savedRecipes.map((s) => (s.id === id ? { ...s, starred, ...(starred ? { plannedUntil: null } : {}) } : s))
    },
    markCooked: async (id) => {
      online()
      if (!state.savedRecipes.some((s) => s.id === id)) throw new ServiceError('saved_gone')
      const at = new Date().toISOString()
      state.savedRecipes = state.savedRecipes.map((s) => (s.id === id ? { ...s, lastCookedAt: at } : s))
      return at
    },
    setPlannedUntil: async (id, day) => {
      online()
      const current = state.savedRecipes.find((s) => s.id === id)
      if (!current) throw new ServiceError('saved_gone')
      if (!current.plannedUntil || current.plannedUntil >= day) return current.plannedUntil ?? null
      state.savedRecipes = state.savedRecipes.map((s) => (s.id === id ? { ...s, plannedUntil: day } : s))
      return day
    },
    updateSaved: async (id, recipe) => {
      online()
      const current = state.savedRecipes.find((s) => s.id === id)
      if (!current) throw new ServiceError('saved_gone')
      if (state.savedRecipes.some((s) => s.id !== id && titleKey(s.recipe.title) === titleKey(recipe.title))) throw new ServiceError('saved_exists')
      const updated: SavedRecipe = { ...current, recipe: { ...recipe, source: current.recipe.source }, plannedUntil: null }
      state.savedRecipes = state.savedRecipes.map((s) => (s.id === id ? updated : s))
      return { ...updated }
    },
    unsave: async (id) => {
      online()
      state.savedRecipes = state.savedRecipes.filter((s) => s.id !== id)
      // Like the database: a recipe that is no longer saved leaves the plan.
      state.mealPlan = state.mealPlan.filter((p) => p.savedId !== id)
    },
    plan: async () => {
      online()
      return [...state.mealPlan].sort((a, b) => a.day.localeCompare(b.day))
    },
    planMeal: async (_householdId, savedId, day, meal = 'supper', leftovers = false) => {
      online()
      if (!state.savedRecipes.some((s) => s.id === savedId)) throw new ServiceError('saved_gone')
      const existing = state.mealPlan.find((p) => p.day === day && p.meal === meal && p.savedId === savedId)
      if (existing) return existing
      if (state.mealPlan.filter((p) => p.day >= nextDays(1)[0]).length >= 40) throw new ServiceError('plan_full')
      const line: PlannedMeal = { id: `plan-${state.mealPlan.length + 1}-${day}-${meal}`, day, savedId, meal, leftovers }
      state.mealPlan.push(line)
      return line
    },
    planRestaurant: async (_householdId, day, meal, name, rename) => {
      online()
      const existing = state.mealPlan.find((p) => p.day === day && p.meal === meal && p.restaurant)
      const clean = name?.trim() || null
      if (existing && (!rename || !clean || clean === existing.name)) return existing
      // A new name: the old line is removed and the meal planned again.
      if (existing) state.mealPlan = state.mealPlan.filter((p) => p !== existing)
      if (state.mealPlan.filter((p) => p.day >= nextDays(1)[0]).length >= 40) throw new ServiceError('plan_full')
      const line: PlannedMeal = { id: `plan-${nextId++}-${day}-${meal}-out`, day, savedId: null, meal, leftovers: false, restaurant: true, name: clean }
      state.mealPlan.push(line)
      return line
    },
    unplanMeal: async (id) => {
      online()
      state.mealPlan = state.mealPlan.filter((p) => p.id !== id)
    },
  }

  const shopping: Services['shopping'] = {
    list: async () => {
      reads()
      return [...state.shoppingItems]
    },
    add: async (_h, items, ids) => {
      write()
      const there = state.shoppingItems.filter((i) => ids.includes(i.id))
      if (there.length > 0) return there
      if (state.shoppingItems.length + items.length > 300) throw new ServiceError('list_full')
      const added = items.map((i, n): ShoppingItem => ({
        id: ids[n], name: i.name, quantity: i.quantity ?? null, recipeTitle: i.recipeTitle ?? null, checked: false,
        createdAt: new Date(Date.now() + nextId++).toISOString(),
      }))
      state.shoppingItems = [...state.shoppingItems, ...added]
      return answer(added)
    },
    update: async (id, patch) => {
      write()
      const item = state.shoppingItems.find((i) => i.id === id)
      if (!item) return null
      const next = { ...item, ...patch }
      state.shoppingItems = state.shoppingItems.map((i) => (i.id === id ? next : i))
      return next
    },
    remove: async (ids) => {
      write()
      state.shoppingItems = state.shoppingItems.filter((i) => !ids.includes(i.id))
    },
    regulars: async () => {
      online()
      return [...state.regulars]
    },
    addRegular: async (_h, item) => {
      write()
      const name = item.name.trim()
      if (state.regulars.some((r) => r.name.toLowerCase() === name.toLowerCase())) throw new ServiceError('regular_exists')
      if (state.regulars.length >= 100) throw new ServiceError('regulars_full')
      const added = { id: `reg-${nextId++}`, name, quantity: item.quantity ?? null }
      state.regulars = [...state.regulars, added]
      return added
    },
    updateRegular: async (id, patch) => {
      write()
      if (patch.name && state.regulars.some((r) => r.id !== id && r.name.toLowerCase() === patch.name!.toLowerCase())) throw new ServiceError('regular_exists')
      state.regulars = state.regulars.map((r) => (r.id === id ? { ...r, ...patch } : r))
      return state.regulars.find((r) => r.id === id)!
    },
    aisleOrder: async () => {
      online()
      return [...state.aisleOrder]
    },
    setAisleOrder: async (_h, order) => {
      write()
      state.aisleOrder = [...order]
    },
    exactFoods: async () => {
      online()
      return [...state.exactFoods]
    },
    addExactFood: async (_h, name) => {
      write()
      let there = state.exactFoods.find((e) => titleKey(e.name) === titleKey(name))
      if (!there) state.exactFoods = [...state.exactFoods, (there = { id: `exact-${nextId++}`, name })]
      return there
    },
    removeExactFood: async (id) => {
      write()
      state.exactFoods = state.exactFoods.filter((e) => e.id !== id)
    },
    removeRegular: async (id) => {
      write()
      state.regulars = state.regulars.filter((r) => r.id !== id)
    },
    subscribe: (_h, onChange, onStatus) => {
      const feed = { onChange, onStatus }
      shoppingFeeds.add(feed)
      queueMicrotask(() => onStatus('live'))
      return () => shoppingFeeds.delete(feed)
    },
  }

  let storeIds = 0
  const stores: Services['stores'] = {
    list: async () => {
      online()
      return state.stores.map((x) => ({ ...x }))
    },
    add: async (_h, banner, name) => {
      online()
      if (state.stores.some((x) => x.banner === banner)) throw new ServiceError('store_exists')
      const store: Store = { id: `st-new-${++storeIds}`, banner, name, website: CHAIN_SITES[banner] }
      state.stores = [...state.stores, store]
      return { ...store }
    },
    remove: async (id) => {
      online()
      state.stores = state.stores.filter((x) => x.id !== id)
    },
  }

  const services: Services = {
    diagnostics: {
      async logError(line) {
        state.errorLines.push(line)
        return true
      },
    },
    feedback: {
      async send(f) {
        online()
        if (state.feedback.length >= 5) throw new ServiceError('feedback_limit')
        state.feedback.push(f)
      },
    },
    products: {
      async find(code) {
        state.productLookups.push(code)
        if (state.productDelayMs) await new Promise((done) => setTimeout(done, state.productDelayMs))
        if (code === '00000000') throw new Error('offline')
        return state.products[code] ?? null
      },
      async sizes(query) {
        state.sizeLookups.push(query)
        if (query in state.packageSizes) return state.packageSizes[query]
        throw new Error('offline')
      },
    },
    recipes,
    shopping,
    stores,
    auth: {
      getSession: async () => state.session,
      onSessionChange: (cb) => {
        listeners.add(cb)
        return () => listeners.delete(cb)
      },
      sendSignInEmail: async (email) => {
        online()
        state.sentEmails.push(email)
      },
      verifyCode: async (email, code) => {
        if (code !== VALID_CODE) throw new ServiceError('invalid_code')
        state.session = { userId: 'u1', email, anonymous: false }
        emit()
      },
      signInAsGuest: async () => {
        online()
        state.session = { userId: 'u1', email: '', anonymous: true }
        state.displayName = 'Me'
        emit()
      },
      addEmail: async (email) => {
        online()
        if (state.takenEmails.includes(email)) throw new ServiceError('email_taken')
        state.sentEmails.push(email)
      },
      confirmEmail: async (email, code) => {
        if (code !== VALID_CODE) throw new ServiceError('invalid_code')
        state.session = { userId: 'u1', email, anonymous: false }
        emit()
      },
      signOut: async () => {
        state.session = null
        emit()
      },
    },
    households: {
      getMine: async (preferredId) => {
        online()
        if (state.failHouseholdLoad) throw new ServiceError('network')
        const all = pool()
        if (all.length === 0) return null
        const open = all.find((h) => h.household.id === preferredId) ?? all[0]
        return {
          ...open,
          all: all.map((h) => ({ id: h.household.id, name: h.household.name, role: h.members.find((m) => m.userId === 'u1')?.role ?? 'member' })),
        }
      },
      create: async (name, code) => {
        online()
        const clean = code.replace(/[^A-Z0-9]/gi, '').toUpperCase()
        // A code is needed to start a first household; someone already in one may start another without.
        if ((clean || !state.mine) && clean !== state.appCode) throw new ServiceError('invalid_invite')
        if (pool().length >= 5) throw new ServiceError('too_many_households')
        if (clean) state.appCode = null
        const household: Household = { id: state.mine ? `h${pool().length + 10}` : 'h1', name, dietaryPreference: null, language: 'fr-CA' }
        addMembership({ household, members: [me()] })
        return answer(household)
      },
      join: async (code) => {
        online()
        if (code.replace(/[^A-Z0-9]/gi, '').toUpperCase() !== state.joinableCode) throw new ServiceError('invalid_invite')
        if (pool().some((h) => h.household.id === 'h2')) throw new ServiceError('already_member')
        if (pool().length >= 5) throw new ServiceError('too_many_households')
        const household: Household = { id: 'h2', name: 'Their home', dietaryPreference: null, language: 'fr-CA' }
        addMembership({ household, members: [{ userId: 'u0', displayName: 'Alex', role: 'owner' }, me('member')] })
        return answer(household)
      },
      inviteKind: async (code) => {
        online()
        const c = code.replace(/[^A-Z0-9]/gi, '').toUpperCase()
        return c === state.joinableCode ? 'join' : c === state.appCode ? 'new_household' : null
      },
      createAppInvite: async () => {
        online()
        if (state.appInviteError) throw state.appInviteError
        state.appInvites++
        return { code: 'SHARE234', expiresAt: new Date(Date.now() + 7 * 24 * 3600e3) }
      },
      revokeInvite: async (code) => {
        online()
        state.revokedInvites.push(code)
        state.appInvites--
      },
      createInvite: async () => {
        state.invite = { code: state.invite ? 'NEWC2345' : 'WXYZ2345', expiresAt: new Date(Date.now() + 72 * 3600e3) }
        return answer(state.invite)
      },
      getActiveInvite: async () => state.invite,
      update: async (id, patch) => {
        online()
        const h = membership(id)
        const household = { ...h.household }
        if (patch.name !== undefined) household.name = patch.name.trim()
        if (patch.dietaryPreference !== undefined) household.dietaryPreference = patch.dietaryPreference?.trim() || null
        if (patch.defaultServings !== undefined) household.defaultServings = patch.defaultServings
        if (patch.language !== undefined) household.language = patch.language
        replaceMembership(id, { ...h, household })
        return household
      },
      leave: async (id) => {
        online()
        membership(id)
        dropMembership(id)
        state.items = state.items.filter((i) => i.householdId !== id)
        answer(null)
      },
      deleteAll: async (id, confirmName) => {
        online()
        const h = membership(id)
        if (h.members.find((m) => m.userId === 'u1')?.role !== 'owner') throw new ServiceError('not_owner')
        if (confirmName.trim().toLowerCase() !== h.household.name.trim().toLowerCase()) throw new ServiceError('wrong_name')
        dropMembership(id)
        state.items = state.items.filter((i) => i.householdId !== id)
        state.shoppingItems = []
        state.savedRecipes = []
        answer(null)
      },
      removeMember: async (id, userId) => {
        online()
        const h = membership(id)
        const mine = h.members.find((m) => m.userId === 'u1')?.role
        if (mine !== 'owner' && mine !== 'manager') throw new ServiceError('not_owner')
        if (h.members.find((m) => m.userId === userId)?.role === 'owner') throw new ServiceError('not_allowed')
        replaceMembership(id, { ...h, members: h.members.filter((m) => m.userId !== userId) })
      },
      // Same rules as set_member_role / set_member_name in the database.
      setMemberRole: async (id, userId, role) => {
        online()
        const h = membership(id)
        const mine = h.members.find((m) => m.userId === 'u1')?.role
        const target = h.members.find((m) => m.userId === userId)
        if (!target) throw new ServiceError('unknown')
        if ((mine !== 'owner' && mine !== 'manager') || target.role === 'owner' || (role === 'owner' && mine !== 'owner')) throw new ServiceError('not_allowed')
        replaceMembership(id, {
          ...h,
          members: h.members.map((m) =>
            m.userId === userId ? { ...m, role } : role === 'owner' && m.userId === 'u1' ? { ...m, role: 'manager' as const } : m,
          ),
        })
      },
      setMemberName: async (id, userId, name) => {
        online()
        const h = membership(id)
        const mine = h.members.find((m) => m.userId === 'u1')?.role
        if (mine !== 'owner' && mine !== 'manager') throw new ServiceError('not_allowed')
        const nickname = name?.trim() || null
        replaceMembership(id, {
          ...h,
          members: h.members.map((m) => {
            if (m.userId !== userId) return m
            const ownName = m.ownName ?? m.displayName
            return { ...m, ownName, nickname, displayName: nickname ?? ownName }
          }),
        })
      },
    },
    profiles: {
      getMine: async () => {
        online()
        return { id: 'u1', displayName: state.displayName, ...state.profile }
      },
      updateDisplayName: async (name) => {
        state.displayName = name.trim()
      },
      update: async (patch) => {
        online()
        state.profile = { ...state.profile, ...patch }
      },
    },
    inventory: {
      list: async (householdId) => {
        reads()
        return state.items.filter((i) => i.householdId === householdId)
      },
      add: async (householdId, item, id) => {
        write()
        const there = state.items.find((i) => i.id === id)
        if (there) return there
        const created = fakeItem({ ...item, id, quantity: kept(item.quantity), expiresOn: item.expiresOn ?? null, name: item.name.trim(), householdId, addedAt: item.addedAt ?? new Date().toISOString() })
        state.items = [...state.items, created]
        return answer(created)
      },
      update: async (id, patch) => {
        write()
        const current = state.items.find((i) => i.id === id)
        // Like the database: an item removed meanwhile can't be saved back.
        if (!current) throw new ServiceError('item_gone')
        const updated = { ...current, ...patch, ...(patch.quantity === undefined ? {} : { quantity: kept(patch.quantity) }), updatedAt: new Date().toISOString() }
        state.items = state.items.map((i) => (i.id === id ? updated : i))
        return answer(updated)
      },
      openOne: async (id, newId, rest, opened) => {
        write()
        const now = state.items.find((i) => i.id === id)
        if (!now) throw new ServiceError('item_gone')
        const again = state.items.find((i) => i.id === newId)
        const amount = rest.quantity !== undefined ? rest.quantity : now.quantity
        const left = again && rest.quantity === undefined ? amount : amount === null ? null : amount - 1
        if (left === null || left < 1) throw new ServiceError('unknown', 'not_several')
        const { addedAt, ...details } = opened
        const pair = [
          { ...now, ...rest, location: now.location, openedOn: now.openedOn, quantity: kept(left) },
          again ? { ...again, ...details, quantity: again.quantity } : fakeItem({ ...opened, id: newId, quantity: 1, expiresOn: opened.expiresOn ?? null, householdId: now.householdId, addedAt: addedAt ?? new Date().toISOString() }),
        ]
        state.items = [...state.items.filter((i) => i.id !== id && i.id !== newId), ...pair]
        return answer(pair)
      },
      remove: async (id, as) => {
        write()
        const removed = state.items.filter((i) => i.id === id)
        // Like the database: already removed (the other phone, or a try whose answer got lost),
        // nothing changes and nothing is counted again.
        if (!removed.length) return answer(undefined)
        state.removedItems.push(...removed)
        if (as) state.removedAs.set(id, as)
        state.removedAt.set(id, new Date().toISOString())
        state.items = state.items.filter((i) => i.id !== id)
        if (as) state.outcomes = { ...state.outcomes, [as]: state.outcomes[as] + 1 }
        return answer(undefined)
      },
      removeSeen: async (seen, as) => {
        const now = state.items.find((i) => i.id === seen.id)
        if (now && now.expiresOn === seen.expiresOn && now.quantity === seen.quantity) {
          await services.inventory.remove(seen.id, as)
          return true
        }
        write()
        return answer(false)
      },
      outcomes: async () => {
        online()
        return { ...state.outcomes }
      },
      monthlyOutcomes: async () => {
        online()
        return [...state.outcomeMonths]
      },
      removed: async () => {
        online()
        return state.removedItems.flatMap((i) => {
          const as = state.removedAs.get(i.id)
          return as ? [{ ...i, removedAt: state.removedAt.get(i.id) ?? new Date().toISOString(), removedAs: as }] : []
        })
      },
      changeOutcome: async (id, as) => {
        write()
        const was = state.removedAs.get(id)
        // Like the database: only a food still kept, removed with a reason; the count moves.
        if (!was || !state.removedItems.some((i) => i.id === id)) return answer(false)
        if (was !== as) {
          state.removedAs.set(id, as)
          state.outcomes = { ...state.outcomes, [was]: Math.max(state.outcomes[was] - 1, 0), [as]: state.outcomes[as] + 1 }
        }
        return answer(true)
      },
      clearLocation: async (_householdId, location) => {
        write()
        const gone = state.items.filter((i) => i.location === location)
        state.removedItems.push(...gone)
        state.items = state.items.filter((i) => i.location !== location)
        return gone.map((i) => i.id)
      },
      restore: async (ids) => {
        write()
        const back = state.removedItems.filter((i) => ids.includes(i.id))
        // Like the database: an item brought back is taken off the month's count again.
        for (const i of back) {
          const as = state.removedAs.get(i.id)
          if (as) state.outcomes = { ...state.outcomes, [as]: state.outcomes[as] - 1 }
          state.removedAs.delete(i.id)
        }
        state.removedItems = state.removedItems.filter((i) => !ids.includes(i.id))
        state.items = [...state.items, ...back]
        return back
      },
      subscribe: (_householdId, onChange, onStatus) => {
        const feed = { onChange, onStatus }
        feeds.add(feed)
        queueMicrotask(() => onStatus('live'))
        return () => feeds.delete(feed)
      },
    },
    ai,
    push: {
      publicKey: async () => {
        online()
        return FAKE_PUSH_KEY
      },
      save: async (a) => {
        online()
        state.pushAddresses = [...state.pushAddresses.filter((p) => p.endpoint !== a.endpoint), a]
      },
      remove: async (endpoint) => {
        online()
        state.pushAddresses = state.pushAddresses.filter((p) => p.endpoint !== endpoint)
      },
      sendTest: async () => {
        online()
        if (state.pushAddresses.length === 0) throw new ServiceError('no_subscription')
        state.pushTests++
        return { sent: state.pushAddresses.length, gone: 0, failed: 0 }
      },
    },
  }
  return { services, state, VALID_CODE, remoteChange, remoteShoppingChange }
}

export function proposedItem(p: Partial<ProposedItem> = {}): ProposedItem {
  return {
    name: 'Item', canonicalName: 'item', category: 'other', quantity: null, unit: null, location: 'fridge',
    confidence: 0.9, couldFreeze: false, question: null, choices: [], matchId: null, photo: 0, ...p,
  }
}

export function proposedChange(p: Partial<ProposedChange> = {}): ProposedChange {
  return {
    action: 'add', itemId: null, candidateIds: [], name: 'Item', canonicalName: 'item', category: 'other', quantity: null,
    unit: null, location: null, confidence: 0.9, question: null, unmatched: false, removedAs: null, ...p,
  }
}
