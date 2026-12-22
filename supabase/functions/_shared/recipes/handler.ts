// suggest-recipes: recipe suggestions, ready-made prompts, chat and chosen ingredients (M5).
//
// - Suggestions, ready-made prompts and occasions (M10) are kept for the day and shared by the household: the
//   same request again returns the kept answer (no AI request) until the meal changes, the
//   inventory changes a lot, or the user refreshes.
// - A chat sentence naming one of the household's recipe sites (or chosen ingredients with a
//   site) searches that site with Google Search while the day's searches last. Those answers
//   are shown only to the asker and never kept (Google's terms). The source link comes from
//   Google's grounding data, never from the model's text. Otherwise the app gets a plain
//   browser search link instead.
// - With `stream`, recipes are sent one at a time (server-sent events) as the AI writes them.
//   Everything known before the first recipe is still answered as plain JSON.
// Never logs sentences, recipes or inventory.
import { AIError, type AIProvider, type RecipeInput, type StreamResult } from '../ai/provider.ts'
import { pickSource, searchSuggestions } from '../ai/recipes/grounding.ts'
import { inventoryChanged, normalizeRecipes, recipeFilter, type Recipe, type RecipeFilters } from '../ai/recipes/normalize.ts'
import { SECTION_COUNTS, type RecipeInventoryItem } from '../ai/recipes/prompts.ts'
import { suggestRecipesRequest, type SuggestRecipesRequest } from '../ai/recipes/schemas.ts'
import { findSite, searchLink, searchWords, titleKey, type RecipeSite } from '../ai/recipes/sites.ts'
import { CORS_HEADERS } from '../cors.ts'
import type { Language } from '../ai/schemas.ts'
import { DAILY_LIMITS, WEB_SEARCHES } from '../limits.ts'

export type RecipeContext = {
  householdId: string
  dietaryPreference: string | null
  /** Foods the household doesn't like, oldest first (at most MAX_DISLIKED). */
  disliked?: string[]
  /** The household's language for food names (inventory, shopping list). */
  foodLanguage: Language
  inventory: RecipeInventoryItem[]
  /** All hidden titles, most recent first. */
  hiddenTitles: string[]
  sites: RecipeSite[]
  /** Starred saved recipes, most recent first (M7). */
  favorites: { title: string; site: string | null }[]
}

/** The app allows as many (apps/web/src/lib/dislikes.ts). */
export const MAX_DISLIKED = 40

export type KeptAnswer = { day: string; language: string; recipes: Recipe[]; inventoryIds: string[] }

/** Database access as the calling member (Row-Level Security applies). */
export interface RecipeDb {
  userId(): Promise<string | null>
  /** The household asked for (or the caller's only one). null when the caller is not in it (or in
   *  none); 'choose_household' when no id was given and the caller is in several. */
  context(householdId?: string): Promise<RecipeContext | null | 'choose_household'>
  kept(householdId: string, key: string): Promise<KeptAnswer | null>
  keep(householdId: string, key: string, answer: KeptAnswer): Promise<void>
  /** A recipe request, or a photo request for a photo of a recipe. */
  /** amount: how many requests this counts as (a recipe in 3 photos counts 3 photo requests). */
  useRecipeQuota(householdId: string, kind?: 'recipe' | 'photo', amount?: number): Promise<number>
  /** Server-side: gives the request back after the AI failed. */
  refundRecipeQuota(householdId: string, kind?: 'recipe' | 'photo', amount?: number): Promise<void>
  /** false when the household's share or the project's daily searches are used up. */
  useWebSearch(householdId: string, perHousehold: number, project: number): Promise<boolean>
  refundWebSearch(householdId: string): Promise<void>
}

export type RecipeDeps = {
  provider: AIProvider | null
  db: (authorization: string) => RecipeDb
  log?: (line: string) => void
  /** Today in Québec time, YYYY-MM-DD (tests set it). */
  today?: () => string
  /** Keeps the function running until this is done, after the app went away. */
  background?: (p: Promise<unknown>) => void
}

const COUNT = { suggest: 4, prompt: 4, chat: 3, ingredients: 3, occasion: 4, plan: 7 } as const

/** The week plan's request, in the place of a typed one (the prompt itself is unchanged). */
export function planRequest(count: number, meal: string, leftovers: boolean): string {
  return `A plan for the week: ${count} different ${meal} recipes, one per day. Vary the main ingredient and the way of cooking from one day to the next, and use first the food that expires soonest.${
    leftovers ? ' Each one makes 2 extra portions, kept as leftovers for lunch the next day.' : ''}`
}
const SECTIONED = SECTION_COUNTS.have + SECTION_COUNTS.like + SECTION_COUNTS.new

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'content-type': 'application/json' } })
}
export const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json(status, { error, ...extra })
export const AI_STATUS: Record<AIError['code'], number> = { ai_busy: 429, ai_unavailable: 503, ai_bad_output: 502 }

export function quebecToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/** A short form of the diet (free text, too long for the key). The app computes the same one
 *  to read today's suggestions (apps/web/src/lib/chefPick.ts, dietHash). */
export function dietHash(diet: string): string {
  let h = 0x811c9dc5
  for (const c of diet.trim()) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** The disliked foods in the key, whatever their order, accents or capitals. The app computes the
 *  same one (apps/web/src/lib/chefPick.ts, dislikesHash). */
export const dislikesHash = (foods: string[]): string => dietHash(foods.map(titleKey).sort().join('|'))

/** The key of a kept answer: same mode, prompt or occasion, meal, filters and language (and, for the
 *  default suggestions, whether they came in sections: the first favorite brings them). The
 *  household's food language counts when it is not the person's (ingredient names follow it), and
 *  its diet and the foods it doesn't like when it has any. */
export function keptKey(b: SuggestRecipesRequest, sections = false, foodLanguage: Language = b.language, diet: string | null = null, disliked: string[] = []): string {
  let key = [b.mode, b.prompt_key ?? b.occasion ?? '', b.meal_type, b.max_minutes ?? '', [...(b.difficulties ?? [])].sort().join('+'), b.language].join(':')
  if (b.no_cook) key += ':nocook'
  // How recipe sites sort recipes (2026-12-21).
  for (const [name, list] of [['cuisine', b.cuisines], ['main', b.mains], ['dish', b.dishes], ['method', b.methods]] as const) {
    if (list?.length) key += `:${name}-${[...list].sort().join('+')}`
  }
  if (b.meatless) key += ':meatless'
  if (foodLanguage !== b.language) key += `:food-${foodLanguage}`
  if (diet?.trim()) key += `:diet-${dietHash(diet)}`
  if (disliked.length) key += `:no-${dislikesHash(disliked)}`
  return sections ? `${key}:sections` : key
}

export async function handleSuggestRecipes(req: Request, deps: RecipeDeps): Promise<Response> {
  const log = deps.log ?? (() => undefined)
  try {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })
    if (req.method !== 'POST') return fail(405, 'bad_request')
    const authorization = req.headers.get('authorization') ?? ''
    if (!/^Bearer\s+\S+/.test(authorization)) return fail(401, 'not_authenticated')
    const db = deps.db(authorization)
    if (!(await db.userId())) return fail(401, 'not_authenticated')

    let raw: unknown
    try {
      raw = await req.json()
    } catch {
      return fail(400, 'bad_request')
    }
    const parsed = suggestRecipesRequest.safeParse(raw)
    if (!parsed.success) return fail(400, 'bad_request')
    const b = parsed.data

    const ctx = await db.context(b.household_id)
    if (ctx === 'choose_household') return fail(400, 'choose_household')
    if (!ctx) return fail(403, 'not_in_household')
    if (!deps.provider) return fail(503, 'ai_unavailable')
    const provider = deps.provider
    const today = (deps.today ?? quebecToday)()

    const byId = new Map(ctx.inventory.map((i) => [i.id, i]))
    const mustUse = b.item_ids?.map((id) => byId.get(id)).filter((i): i is RecipeInventoryItem => i !== undefined)
    if (b.mode === 'ingredients' && !mustUse?.length) return fail(400, 'bad_request')

    const maxMinutes = b.prompt_key === 'quick' ? Math.min(30, b.max_minutes ?? 30) : b.max_minutes
    // No cooking (2026-12-20): asked as a filter, a ready-made prompt or by the week plan.
    const noCook = b.no_cook === true || b.prompt_key === 'nocook'
    // Default suggestions come in three sections once the household has favorites (M7).
    const sections = b.mode === 'suggest' && ctx.favorites.length > 0
    // More suggestions: what is on screen already is left out like a hidden recipe (same prompt
    // line, so no prompt change), and listed first so it fits in the titles sent.
    const avoid = [...(b.shown_titles ?? []), ...ctx.hiddenTitles]
    const kinds = { cuisines: b.cuisines, mains: b.mains, dishes: b.dishes, methods: b.methods, meatless: b.meatless || undefined }
    const filters: RecipeFilters = {
      mealType: b.meal_type,
      mealFixed: b.mode !== 'chat',
      today,
      maxMinutes,
      difficulties: b.difficulties,
      noCook,
      ...kinds,
      hiddenKeys: new Set(avoid.map(titleKey)),
      mustUse: mustUse?.map((i) => i.id),
      favoriteKeys: sections ? new Set(ctx.favorites.map((f) => titleKey(f.title))) : undefined,
    }
    const input: RecipeInput = {
      ask: {
        language: b.language,
        foodLanguage: ctx.foodLanguage,
        count: sections ? SECTIONED : (b.count ?? COUNT[b.mode]),
        mealType: b.meal_type,
        mealFixed: filters.mealFixed,
        maxMinutes,
        difficulties: b.difficulties,
        noCook,
        ...kinds,
        dietaryPreference: ctx.dietaryPreference,
        disliked: ctx.disliked,
        hiddenTitles: avoid,
        favorites: sections ? ctx.favorites : undefined,
      },
      inventory: ctx.inventory,
      today,
      text: b.mode === 'plan' ? planRequest(b.count ?? COUNT.plan, b.meal_type, b.leftovers === true && b.meal_type === 'supper') : b.text,
      promptKey: b.prompt_key,
      occasion: b.occasion,
      mustUse,
    }

    // ---- A named site: search the web, or hand back a browser search link ----
    const site =
      b.mode === 'chat' ? findSite(b.text ?? '', ctx.sites)
      : b.mode === 'ingredients' && b.site ? (ctx.sites.find((s) => s.domain === b.site) ?? null)
      : null
    if (site) {
      const words = b.mode === 'chat' ? searchWords(b.text ?? '', site) : (mustUse ?? []).map((i) => i.name).join(' ')
      const fallback = (reason: string) =>
        json(200, { recipes: [], cached: false, fallback: { reason, site: site.name, url: searchLink(words, site.domain) } })
      // No search model set (the free tier has none): the browser search at once, nothing counted.
      if (!provider.canSearch) return fallback('search_off')
      if (!(await db.useWebSearch(ctx.householdId, WEB_SEARCHES.perHousehold, WEB_SEARCHES.project))) return fallback('search_limit')
      let found
      try {
        found = await provider.searchRecipe(input, site)
      } catch (e) {
        log(`suggest-recipes search ${e instanceof AIError ? e.code : 'error'}: ${(e as Error)?.message ?? 'unknown'}`)
        await db.refundWebSearch(ctx.householdId).catch((err) => log(`suggest-recipes search refund failed: ${(err as Error)?.message}`))
        return fallback('search_failed')
      }
      const source = pickSource(found.value.grounding, site.domain)
      const recipes = normalizeRecipes(found.value.recipes, ctx.inventory, { ...filters, mealFixed: false }).slice(0, 1)
      if (!source || recipes.length === 0) return fallback('search_empty')
      recipes[0].source = source
      return json(200, { recipes, cached: false, model: found.model, search: { html: searchSuggestions(found.value.grounding) } })
    }

    // ---- Kept for the day: suggestions, ready-made prompts and occasions ----
    const keepable = b.mode === 'suggest' || b.mode === 'prompt' || b.mode === 'occasion'
    const key = keptKey(b, sections, ctx.foodLanguage, ctx.dietaryPreference, ctx.disliked)
    const currentIds = ctx.inventory.map((i) => i.id)
    const more = (b.shown_titles?.length ?? 0) > 0
    if (keepable && !b.refresh && !more) {
      const kept = await db.kept(ctx.householdId, key).catch(() => null)
      if (kept && kept.day === today && !inventoryChanged(kept.recipes, kept.inventoryIds, currentIds)) {
        // Hidden or starred since the answer was kept: hidden ones go, favorites are pinned already.
        const recipes = kept.recipes.filter((r) => !filters.hiddenKeys.has(titleKey(r.title)) && !filters.favoriteKeys?.has(titleKey(r.title)))
        return json(200, { recipes, cached: true })
      }
    }

    const used = await db.useRecipeQuota(ctx.householdId)
    const limit = DAILY_LIMITS.recipe
    if (used > limit) {
      // Refused, not asked: it must not use up the person's share in another household.
      await db.refundRecipeQuota(ctx.householdId).catch((err) => log(`suggest-recipes refund failed: ${(err as Error)?.message}`))
      return fail(429, 'household_limit', { limit })
    }
    const refund = () => db.refundRecipeQuota(ctx.householdId).catch((err) => log(`suggest-recipes refund failed: ${(err as Error)?.message}`))
    const refused = async (e: unknown) => {
      await refund()
      if (e instanceof AIError) {
        log(`suggest-recipes ${e.code}: ${e.message}`)
        return fail(AI_STATUS[e.code], e.code)
      }
      throw e
    }
    const place = ({ section, ...x }: Recipe): Recipe => (sections ? { ...x, section: section ?? 'have' } : x)
    // An empty answer is not kept: the next request tries again.
    const keep = async (recipes: Recipe[]) => {
      if (!keepable || more || recipes.length === 0) return
      await db
        .keep(ctx.householdId, key, { day: today, language: b.language, recipes, inventoryIds: currentIds })
        .catch((err) => log(`suggest-recipes keep failed: ${(err as Error)?.message}`))
    }

    if (!b.stream) {
      let recipes: Recipe[]
      let model: string
      try {
        const r = await provider.suggestRecipes(input)
        recipes = normalizeRecipes(r.value, ctx.inventory, filters).map(place)
        model = r.model
      } catch (e) {
        return await refused(e)
      }
      await keep(recipes)
      return json(200, { recipes, cached: false, model, used, limit })
    }

    // ---- One recipe at a time ----
    const check = recipeFilter(ctx.inventory, filters)
    const recipes: Recipe[] = []
    let send: ((recipe: Recipe) => void) | null = null
    let started: () => void = () => undefined
    const first = new Promise<void>((resolve) => (started = resolve))
    type Outcome = ({ ok: true } & StreamResult) | { ok: false; error: unknown }
    const outcome: Promise<Outcome> = Promise.resolve()
      .then(() =>
        provider.streamRecipes(input, (out) => {
          const checked = check(out)
          if (!checked) return
          const recipe = place(checked)
          recipes.push(recipe)
          send?.(recipe)
          started()
        }),
      )
      .then(
        (r): Outcome => ({ ok: true, ...r }),
        (error): Outcome => ({ ok: false, error }),
      )
    // The status is chosen with the first recipe to show, or with the end of the answer.
    await Promise.race([first, outcome])
    if (recipes.length === 0) {
      const o = await outcome
      if (!o.ok) return await refused(o.error)
      // Broke before a recipe that passes the filters: a failure, not "nothing matches".
      if (!o.complete) return await refused(new AIError('ai_unavailable', 'answer cut short'))
      return json(200, { recipes, cached: false, model: o.model, used, limit })
    }

    // The app may go away: the answer is still read to the end and kept.
    let open = true
    const encoder = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const emit = (event: unknown) => {
          if (!open) return
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
          } catch {
            open = false
          }
        }
        for (const recipe of recipes) emit({ recipe })
        send = (recipe) => emit({ recipe })
        const finished = (async () => {
          const o = await outcome
          const complete = o.ok && o.complete
          if (!o.ok) log(`suggest-recipes stream ${o.error instanceof AIError ? o.error.code : 'error'}`)
          if (complete) await keep(recipes)
          emit({ done: true, cached: false, model: o.ok ? o.model : undefined, used, limit, complete })
          if (open) controller.close()
        })().catch(() => log('suggest-recipes stream failed'))
        deps.background?.(finished)
      },
      cancel() {
        open = false
      },
    })
    return new Response(body, {
      status: 200,
      headers: { ...CORS_HEADERS, 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' },
    })
  } catch (e) {
    log(`suggest-recipes error: ${(e as Error)?.message ?? 'unknown'}`)
    return fail(500, 'server_error')
  }
}
