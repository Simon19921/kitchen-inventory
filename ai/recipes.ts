// Recipe cases for the AI eval (M5 "Done when"): each case goes through the real suggest-recipes
// handler with the real Gemini provider and a stand-in database (the cases' inventory, no
// kept answers, no limits), so the prompts, clean-up, filters and source checks are the app's own.
import { handleSuggestRecipes, type RecipeDb } from '../supabase/functions/_shared/recipes/handler.ts'
import { handleReadRecipeLink } from '../supabase/functions/_shared/recipes/link.ts'
import type { AIProvider, CopiedRecipe, RecipeInput } from '../supabase/functions/_shared/ai/provider.ts'
import type { RecipeOut } from '../supabase/functions/_shared/ai/recipes/schemas.ts'
import { isMeat, usesHeat, type Recipe } from '../supabase/functions/_shared/ai/recipes/normalize.ts'
import type { RecipeInventoryItem } from '../supabase/functions/_shared/ai/recipes/prompts.ts'
import type { RecipeSite } from '../supabase/functions/_shared/ai/recipes/sites.ts'
import { sameSite, type GroundingMetadata } from '../supabase/functions/_shared/ai/recipes/grounding.ts'
import { titleKey } from '../supabase/functions/_shared/ai/recipes/sites.ts'

export type CaseItem = Omit<RecipeInventoryItem, 'expiresOn'> & { expiresInDays: number | null }

export type RecipeExpect = {
  minCards?: number
  mealType?: string
  maxMinutes?: number
  difficulties?: string[]
  /** Every recipe uses all these items. */
  uses?: string[]
  /** Frozen items that can't be cooked as they are (2026-12-23): a recipe that uses one starts by
   *  thawing it. Not for food cooked from frozen, like vegetables. */
  thawFirst?: string[]
  /** No cooking (2026-12-20): no step uses heat other than the microwave or toaster. The code
   *  check drops such recipes, so a failure here means it let one through. */
  noCook?: boolean
  /** How recipe sites sort recipes (2026-12-21): every recipe has one of these tags; meatless:
   *  tagged so and no meat in its ingredients. The code drops the others, so a failure means fewer
   *  cards than minCards, or one let through. */
  cuisines?: string[]
  dishes?: string[]
  methods?: string[]
  meatless?: boolean
  /** At least one recipe uses one of these items. */
  usesAny?: string[]
  /** A missing ingredient matches this pattern (case-insensitive). */
  missingMatches?: string
  /** No title matches this pattern (case-insensitive). */
  notTitles?: string
  /** No title, ingredient or substitute matches this pattern (case-insensitive): disliked foods. */
  notFoods?: string
  /** A recipe found with Google Search on this site. */
  source?: string
  /** No recipe: the browser search on this site instead (set by the eval when no search model is set). */
  browserSearch?: string
  /** A shared link (M7): the title matches this pattern (case-insensitive). */
  titleMatches?: string
  /** A season or holiday (M10): at least one title matches this pattern (case-insensitive). */
  anyTitleMatches?: string
  /** A recipe like a dish eaten out (Tell the app, 2026-12-20): the first recipe, the one saved
   *  when asked, matches this pattern (case-insensitive). */
  firstTitleMatches?: string
  /** A shared link that is not a recipe page: no card at all (nothing made up from the link). */
  noRecipe?: boolean
  /** Default suggestions with favorites: every section has a recipe, and no favorite comes back. */
  sections?: boolean
  /** A site known to refuse Google's page reader: no card (nothing made up). A card means the
   *  site can be read now: update the case. */
  blocked?: boolean
}

export type RecipeCase = {
  id: string
  /** Uses Google Search (counted against the small daily search limit). */
  search?: boolean
  /** A shared recipe page (M7), read with the URL context tool through the read-recipe-link code.
   *  The recipe's source must be this link. */
  link?: string
  hidden?: string[]
  /** Foods the household doesn't like (2026-12-22). */
  disliked?: string[]
  /** The household's favorites (M7): default suggestions then come in three sections. */
  favorites?: { title: string; site: string | null }[]
  /** The household's language for food names, when it is not the person's: ingredient names follow it. */
  foodLanguage?: 'en' | 'fr-CA'
  request: Record<string, unknown> & { language: 'en' | 'fr-CA' }
  expect: RecipeExpect
}

export type RecipeAnswer = {
  recipes?: Recipe[]
  /** A shared link with no recipe: why. */
  reason?: string
  search?: { html: string }
  fallback?: { reason: string; url: string }
  error?: string
}

const FR = /\b(le|la|les|des|du|et|avec|dans|une|un|pour|ajoutez|faites|cuire|jusqu|minutes?)\b/gi
const EN = /\b(the|and|with|in|a|an|for|add|until|cook|stir|into|minutes?)\b/gi

/** Common food words: an ingredient name in the household's food language has none of the other's. */
const FOOD_WORDS = {
  en: /\b(onions?|garlic|cream|cheese|butter|flour|milk|eggs?|chicken|rice|tomato(es)?|sugar|broth|stock|lemon|beef|pork|carrots?|potato(es)?|parsley|bread)\b/i,
  'fr-CA': /\b(oignons?|ail|crème|fromage|beurre|farine|lait|œufs?|oeufs?|poulet|riz|tomates?|sucre|bouillon|citron|bœuf|boeuf|porc|carottes?|pommes de terre|persil|pain)\b/i,
} as const

/** Rough language check on titles and steps: more French than English words, or the reverse. */
export function looksLike(language: 'en' | 'fr-CA', text: string): boolean {
  const fr = text.match(FR)?.length ?? 0
  const en = text.match(EN)?.length ?? 0
  return language === 'fr-CA' ? fr > en : en > fr
}

const THAW = /\b(thaw|defrost)(ing)?\b|d[ée]cong[eè]l(er|ez)|d[ée]cong[ée]lation|d[ée]g[eè]l(er|ez)/i
const THAWED = /\b(thaw|defrost)ed\b|d[ée](con)?gel[ée]/i
const THAW_HOW = /fridge|refrigerat|overnight|night before|day before|cold water|microwave|frigo|réfrigérateur|veille|eau froide|micro-?ondes/i
const NO_THAW = /(\b(without|no need to|don['’]t|do not|not|instead of)|\b(sans|pas|inutile de|au lieu de))( [^\s,.:;]+){0,2} (thaw|defrost|d[ée](con)?g)\S*/gi

/** True when a step says to thaw food. "Mix the thawed beef" alone takes it as done: it doesn't
 *  count, unless the step says how ("leave in the fridge overnight until thawed"). */
export function thaws(step: string): boolean {
  const s = step.replace(NO_THAW, ' ')
  return THAW.test(s) || (THAWED.test(s) && THAW_HOW.test(s))
}

/** Problems with an answer; none means the case passes. */
export function scoreRecipes(c: RecipeCase, a: RecipeAnswer, grounding: GroundingMetadata | undefined): string[] {
  const p: string[] = []
  const e = c.expect
  if (a.error) return [`error ${a.error}`]
  if (e.browserSearch) {
    const ok = a.fallback?.reason === 'search_off' && a.fallback.url.startsWith(`https://www.google.com/search?q=${encodeURIComponent(`site:${e.browserSearch}`)}`)
    return ok && !a.recipes?.length ? [] : [`expected the browser search on ${e.browserSearch}, got ${a.fallback?.reason ?? `${a.recipes?.length ?? 0} recipe(s)`}`]
  }
  if (a.fallback) return [`fallback ${a.fallback.reason}`]
  if (c.link && e.blocked) return a.recipes?.length ? [`the site can be read now (“${a.recipes[0].title}”): update the case`] : []
  if (c.link && e.noRecipe) return a.recipes?.length ? [`made up “${a.recipes[0].title}” from a page with no recipe`] : []
  if (c.link && !a.recipes?.length) return [`no recipe (${a.reason ?? 'unknown'})`]
  const list = a.recipes ?? []
  const min = e.minCards ?? 1
  if (list.length < min) p.push(`${list.length} recipe(s), expected at least ${min}`)
  for (const r of list) {
    const name = `“${r.title}”`
    if (!r.title.trim() || r.minutes <= 0 || r.servings <= 0 || r.steps.length === 0 || r.ingredients.length === 0) p.push(`${name} incomplete`)
    if (!looksLike(c.request.language, [r.title, ...r.steps, r.tip ?? ''].join(' '))) p.push(`${name} not in ${c.request.language}`)
    // Chef Popote's tip (prompt r9, 2026-12-21): every suggested recipe has one; a shared page may not.
    if (!c.link && !r.tip) p.push(`${name} has no tip from Chef Popote`)
    if (c.foodLanguage && c.foodLanguage !== c.request.language) {
      const other = FOOD_WORDS[c.request.language]
      // Items the household has keep their inventory name: only missing and staple ones are checked.
      const wrong = r.ingredients.filter((g) => g.status !== 'have' && other.test(g.name)).map((g) => g.name)
      if (wrong.length) p.push(`${name}: ingredient names not in ${c.foodLanguage}: ${wrong.join(', ')}`)
    }
    if (e.mealType && r.mealType !== e.mealType) p.push(`${name} is ${r.mealType}`)
    if (e.maxMinutes && r.minutes > e.maxMinutes) p.push(`${name} takes ${r.minutes} min`)
    if (e.difficulties && !e.difficulties.includes(r.difficulty)) p.push(`${name} is ${r.difficulty}`)
    if (e.noCook) for (const step of r.steps.filter(usesHeat)) p.push(`${name} cooks: “${step}”`)
    if (e.cuisines && !(r.tags?.cuisine && e.cuisines.includes(r.tags.cuisine))) p.push(`${name} is ${r.tags?.cuisine ?? 'untagged'}`)
    if (e.dishes && !(r.tags?.dish && e.dishes.includes(r.tags.dish))) p.push(`${name} is a ${r.tags?.dish ?? 'untagged'} dish`)
    if (e.methods && !r.tags?.methods.some((m) => e.methods!.includes(m))) p.push(`${name} uses ${r.tags?.methods.join(', ') || 'nothing tagged'}`)
    if (e.meatless) for (const g of r.ingredients.filter((g) => isMeat(g.name))) p.push(`${name} has meat: ${g.name}`)
    for (const id of e.uses ?? []) if (!r.ingredients.some((g) => g.itemId === id)) p.push(`${name} doesn't use ${id.slice(-2)}`)
    if (r.ingredients.some((g) => g.itemId && e.thawFirst?.includes(g.itemId)) && !thaws(r.steps[0] ?? '')) p.push(`${name} doesn't start by thawing: “${(r.steps[0] ?? '').slice(0, 120)}”`)
    if (e.notTitles && new RegExp(e.notTitles, 'i').test(r.title)) p.push(`${name} was hidden`)
    if (e.notFoods) {
      const no = new RegExp(e.notFoods, 'i')
      const found = [r.title, ...r.ingredients.flatMap((g) => [g.name, g.substitute?.name ?? ''])].find((x) => no.test(x))
      if (found) p.push(`${name} has a disliked food (${found})`)
    }
    if (c.link) {
      if (r.source?.url !== c.link) p.push(`${name} source is ${r.source?.url ?? 'missing'}, not the shared link`)
      if (e.titleMatches && !new RegExp(e.titleMatches, 'i').test(r.title)) p.push(`${name} is not the page's recipe`)
    } else if (!e.source && r.source) p.push(`${name} has a source without a search`)
  }
  if (e.sections) {
    for (const section of ['have', 'like', 'new']) if (!list.some((r) => r.section === section)) p.push(`no “${section}” recipe`)
    const favs = new Set((c.favorites ?? []).map((f) => titleKey(f.title)))
    for (const r of list) if (favs.has(titleKey(r.title))) p.push(`favorite “${r.title}” suggested again`)
  }
  if (e.anyTitleMatches && !list.some((r) => new RegExp(e.anyTitleMatches!, 'i').test(r.title))) p.push('no recipe fits the occasion')
  if (e.firstTitleMatches && list[0] && !new RegExp(e.firstTitleMatches, 'i').test(list[0].title)) p.push(`the first recipe “${list[0].title}” is not the dish`)
  if (e.usesAny && !list.some((r) => r.ingredients.some((g) => g.itemId && e.usesAny!.includes(g.itemId)))) p.push('no recipe uses the expected items')
  if (e.missingMatches) {
    const re = new RegExp(e.missingMatches, 'i')
    if (!list.some((r) => r.ingredients.some((g) => g.status === 'missing' && re.test(g.name)))) p.push('the missing ingredient to buy is not listed')
  }
  if (e.source) {
    const r = list[0]
    const chunks = (grounding?.groundingChunks ?? []).map((ch) => ch.web).filter((w) => w !== undefined)
    if (!r?.source) p.push('no source')
    else {
      // The link must be one Google returned for this request, from the named site.
      const chunk = chunks.find((w) => w.uri === r.source!.url)
      if (!chunk) p.push(`source ${r.source.url} is not among the ${chunks.length} pages Google returned`)
      else if (!sameSite(chunk.title ?? '', e.source)) p.push(`source page is from ${chunk.title}, not ${e.source}`)
      if (r.source.site !== e.source) p.push(`source site ${r.source.site}`)
    }
    if (!a.search?.html) p.push("no Google Search suggestions")
  }
  return p
}

/** Wraps the provider to keep the grounding data of the last search (for the source check). */
export function recording(provider: AIProvider) {
  const seen: { grounding: GroundingMetadata | undefined; raw: RecipeOut[] } = { grounding: undefined, raw: [] }
  const wrapped: AIProvider = {
    canSearch: provider.canSearch,
    detectItems: (...a) => provider.detectItems(...a),
    parseInventoryText: (...a) => provider.parseInventoryText(...a),
    suggestRecipes: async (input: RecipeInput) => {
      const r = await provider.suggestRecipes(input)
      seen.raw.push(...r.value)
      return r
    },
    streamRecipes: (...a) => provider.streamRecipes(...a),
    readRecipePage: (input: RecipeInput, url: string) => provider.readRecipePage(input, url),
    readCopiedRecipe: (input: RecipeInput, from: CopiedRecipe) => provider.readCopiedRecipe(input, from),
    translateNames: (...a) => provider.translateNames(...a),
    checkItem: (...a) => provider.checkItem(...a),
    askRecipe: (...a) => provider.askRecipe(...a),
    editRecipe: (...a) => provider.editRecipe(...a),
    readFlyer: (...a) => provider.readFlyer(...a),
    readList: (...a) => provider.readList(...a),
    searchRecipe: async (input: RecipeInput, site: RecipeSite) => {
      const r = await provider.searchRecipe(input, site)
      seen.grounding = r.value.grounding
      return r
    },
  }
  return { provider: wrapped, seen }
}

/** The model's recipes the app did not show, and why when the reason is a filter of the case
 *  (so a short list in the report says what was dropped). */
export function droppedRecipes(c: RecipeCase, raw: Pick<RecipeOut, 'title' | 'total_minutes' | 'steps'>[], shown: Pick<Recipe, 'title'>[]): string[] {
  const kept = new Set(shown.map((r) => titleKey(r.title)))
  return raw
    .filter((r) => !kept.has(titleKey(r.title)))
    .map((r) => {
      const why: string[] = []
      const req = c.request as { max_minutes?: number; no_cook?: boolean; prompt_key?: string }
      if (req.max_minutes && r.total_minutes > req.max_minutes) why.push(`${r.total_minutes} min`)
      const heat = r.steps.find(usesHeat)
      if ((req.no_cook || req.prompt_key === 'nocook') && heat) why.push(`cooks: “${heat.slice(0, 80)}”`)
      return `${r.title}${why.length ? ` (${why.join(', ')})` : ''}`
    })
}

/** Runs one case through the handler. */
export async function runRecipeCase(
  provider: AIProvider,
  c: RecipeCase,
  items: CaseItem[],
  sites: RecipeSite[],
  today: string,
): Promise<RecipeAnswer> {
  const day = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
  const inventory: RecipeInventoryItem[] = items.map(({ expiresInDays, ...i }) => ({ ...i, expiresOn: expiresInDays === null ? null : day(expiresInDays) }))
  const db: RecipeDb = {
    userId: async () => 'eval',
    context: async () => ({ householdId: 'eval', dietaryPreference: null, foodLanguage: c.foodLanguage ?? c.request.language, inventory, hiddenTitles: c.hidden ?? [], disliked: c.disliked, sites, favorites: c.favorites ?? [] }),
    kept: async () => null,
    keep: async () => undefined,
    useRecipeQuota: async () => 1,
    refundRecipeQuota: async () => undefined,
    useWebSearch: async () => true,
    refundWebSearch: async () => undefined,
  }
  const deps = { provider, db: () => db, today: () => today, log: (l: string) => console.log(`  (${l})`) }
  if (c.link) {
    const res = await handleReadRecipeLink(
      new Request('http://eval/read-recipe-link', {
        method: 'POST',
        headers: { authorization: 'Bearer eval', 'content-type': 'application/json' },
        body: JSON.stringify({ language: c.request.language, url: c.link }),
      }),
      deps,
    )
    const a = (await res.json()) as { recipe?: Recipe | null; reason?: string; error?: string }
    return a.error ? { error: a.error } : { recipes: a.recipe ? [a.recipe] : [], reason: a.reason }
  }
  const res = await handleSuggestRecipes(
    new Request('http://eval/suggest-recipes', {
      method: 'POST',
      headers: { authorization: 'Bearer eval', 'content-type': 'application/json' },
      body: JSON.stringify(c.request),
    }),
    deps,
  )
  return (await res.json()) as RecipeAnswer
}
