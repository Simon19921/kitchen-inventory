// Recipe helpers for the app. titleKey and the search link match the function's copies
// (supabase/functions/_shared/ai/recipes/sites.ts) and are tested with the same cases.
import { anyFood, foodsOfKind } from './anyFood'
import type { Difficulty, InventoryItem, Language, MealType, NewShoppingItem, Recipe, RecipeKinds, RecipeRequest, SavedRecipe } from '../services/types'
import { todayIso } from './inventory'
import { twoLetters } from './letters'
import { remember } from './remember'
import { findFood, normalizeFoodName } from './shelfLife'

/** Lowercase, no accents, no punctuation, single spaces: "Pâté chinois!" → "pate chinois".
 *  Saved in the database with recipes and disliked foods, so it can't change; œ stays œ. */
export function titleKey(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 200)
}

/** Words for a meal in a web search, in Québec French or English. */
const MEAL_WORD: Record<Language, Record<MealType, string>> = {
  en: { breakfast: 'breakfast', lunch: 'lunch', supper: 'dinner', starter: 'appetizer', dessert: 'dessert', snack: 'snack' },
  'fr-CA': { breakfast: 'déjeuner', lunch: 'dîner', supper: 'souper', starter: 'entrée', dessert: 'dessert', snack: 'collation' },
}

/**
 * "Choose ingredients → Search the web": a plain Google search in the browser, made by the app
 * (no AI, no limit). For example "poulet riz brocoli recette souper" or
 * "site:ricardocuisine.com poulet riz brocoli souper".
 */
export function browserSearchLink(names: string[], language: Language, meal: MealType | null, site?: string | null): string {
  const words = names.map((n) => n.trim().toLowerCase()).filter(Boolean)
  const parts = [site ? `site:${site}` : '', ...words, site ? '' : language === 'en' ? 'recipe' : 'recette', meal ? MEAL_WORD[language][meal] : '']
  return `https://www.google.com/search?q=${encodeURIComponent(parts.filter(Boolean).join(' '))}`
}

export type TimeFilter = 'any' | 20 | 45
export const TIME_FILTERS: TimeFilter[] = ['any', 20, 45]

export type ShownFilters = { time: TimeFilter; difficulties: Difficulty[]; kinds?: RecipeKinds; /** At most 1 ingredient to buy (2026-12-21). */ oneToBuy?: boolean }

/** True when a recipe fits the chosen kinds (a recipe without tags fits only when none is chosen). */
export function fitsKinds(r: Recipe, k: RecipeKinds): boolean {
  const t = r.tags
  if (k.cuisines.length && !(t?.cuisine && k.cuisines.includes(t.cuisine))) return false
  if (k.mains.length && !(t?.main && k.mains.includes(t.main))) return false
  if (k.dishes.length && !(t?.dish && k.dishes.includes(t.dish))) return false
  if (k.methods.length && !t?.methods.some((m) => k.methods.includes(m))) return false
  if (k.meatless && !t?.meatless) return false
  return true
}

/** True when any kind is chosen. */
export const hasKinds = (k: RecipeKinds) => k.cuisines.length + k.mains.length + k.dishes.length + k.methods.length > 0 || k.meatless

/** The kinds as a request asks for them (none left out). */
export function kindsRequest(k: RecipeKinds): Pick<RecipeRequest, 'cuisines' | 'mains' | 'dishes' | 'methods' | 'meatless'> {
  return {
    ...(k.cuisines.length ? { cuisines: k.cuisines } : {}),
    ...(k.mains.length ? { mains: k.mains } : {}),
    ...(k.dishes.length ? { dishes: k.dishes } : {}),
    ...(k.methods.length ? { methods: k.methods } : {}),
    ...(k.meatless ? { meatless: true } : {}),
  }
}

/** The filters applied to what is already shown (no new request). */
export function filterRecipes(recipes: Recipe[], f: ShownFilters, hidden: Set<string> = new Set()): Recipe[] {
  return recipes.filter(
    (r) =>
      (f.time === 'any' || r.minutes <= f.time) &&
      (f.difficulties.length === 0 || f.difficulties.includes(r.difficulty)) &&
      (!f.kinds || fitsKinds(r, f.kinds)) &&
      (!f.oneToBuy || missingCount(r) <= 1) &&
      !hidden.has(titleKey(r.title)),
  )
}

/** What a recipe says, to know whether two copies are the same or one was edited meanwhile. */
export const recipeKey = (r: Recipe) =>
  JSON.stringify([titleKey(r.title), r.mealType, r.servings, r.minutes, r.note ?? null, r.ingredients.map((g) => [g.name, g.quantity]), r.steps])

/** A site address typed by the user, made bare ("https://www.Ricardo.com/fr/" → "ricardo.com"). */
export function cleanDomain(input: string): string | null {
  let t = input.trim().toLowerCase()
  if (!t) return null
  try {
    t = new URL(/^[a-z]+:\/\//.test(t) ? t : `https://${t}`).hostname
  } catch {
    return null
  }
  t = t.replace(/^www\./, '')
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(t) && t.length <= 100 ? t : null
}

/**
 * A recipe found with Google Search (its link is Google's redirect): Google's terms don't allow
 * keeping it, so it can't be saved. Sharing the page itself into the app makes it the household's.
 */
export function isSearchResult(recipe: Recipe): boolean {
  if (!recipe.source) return false
  try {
    return new URL(recipe.source.url).hostname === 'vertexaisearch.cloud.google.com'
  } catch {
    return false
  }
}

// From here to the end of bestFirst is copied word for word for the thaw alert, into
// supabase/functions/_shared/push/app-copy.ts (a test there fails when the two differ).
const wordsOf = remember((s): ReadonlySet<string> => {
  const name = OTHER_NAMES.reduce((n, [other, usual]) => (other === GROUND_STEAK && NOT_BEEF.test(n) ? n : ` ${n} `.replace(` ${other} `, ` ${usual} `).trim()), normalizeFoodName(s))
  return new Set(name.split(' ').filter(Boolean))
})
/** Foods with two everyday names in Québec: read as one. */
const OTHER_NAMES = [
  ['pommes de terre', 'patates'],
  ['steak haché', 'boeuf haché'],
  ['blé d’Inde', 'maïs'],
  ['melon d’eau', 'pastèque'],
  ['yaourt', 'yogourt'],
  ['beurre de peanut', 'beurre d’arachide'],
  // Ripe fruit: "mûres" alone are blackberries.
  ...['banane', 'tomate', 'mangue', 'poire', 'pêche', 'prune'].map((fruit) => [`${fruit} mûre`, fruit]),
].map((names) => names.map(normalizeFoodName))
const GROUND_STEAK = normalizeFoodName('steak haché')
/** "Steak haché de porc", "steak haché végétal". */
const NOT_BEEF = /\b(?:porc|veau|agneau|cheval|bison|cerf|chevreuil|orignal|dinde|poulet|canard|saumon|thon|poisson|crevette|vege\w*|vegan\w*|tofu|soya|soja|poi|lentille)\b/
const words = (s: string | null | undefined) => wordsOf(s ?? '')
const within = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size > 0 && [...a].every((w) => b.has(w))

/** Words that say which cut or what state, not which food: "chicken thighs" is still chicken.
 *  Normalized (no accents, no plural s). */
const SAME_FOOD = new Set(
  (
    'fresh frozen organic whole large small medium boneless skinless thigh breast leg drumstick wing fillet filet raw ripe baby ' +
    'frais fraiche surgele congele bio entier entiere gro petit petite moyen cuisse haut poitrine pilon aile desosse mur nantaise de du des d'
  ).split(' '),
)

/** Two names for the same food: all the words of one are in the other, and the extra words only
 *  say the cut or state, or both names are the same food in the shelf-life table ("basmati rice"
 *  and "rice"). Not "butter" and "peanut butter", nor "chicken" and "chicken broth". */
export function sameFood(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)]
  const [small, big] = x.size <= y.size ? [x, y] : [y, x]
  if (!within(small, big)) return false
  if ([...big].every((w) => small.has(w) || SAME_FOOD.has(w))) return true
  const [f, g] = [findFood(a), findFood(b)]
  // "Raviolis" may be the fresh ones.
  return f !== null && g !== null && (f === g || (FRESH_PASTA.has(f.names[0]) && FRESH_PASTA.has(g.names[0])))
}
const FRESH_PASTA = new Set(['fresh pasta', 'ravioli'])

/** Words of food cooked already: "riz cuit", "restes de poulet", "cooked chicken". */
const COOKED = new Set(['leftover', 'cooked', 'reste', 'restant', 'cuit', 'cuite'])
/** What a name says once "cooked", the cut and the state are left out. */
const bare = remember((s) => [...words(s)].filter((w) => !COOKED.has(w) && !SAME_FOOD.has(w)).sort().join(' '))

/** A dish already made, not the food it is named after. */
export const isLeftovers = (i: Pick<InventoryItem, 'category' | 'canonicalName'>) => i.category === 'leftovers' || i.canonicalName === 'leftovers'

/** The inventory item that is this food (by its name or the AI's English name; not the key
 *  all leftovers share, which names no dish). Leftovers of a dish named after its ground chicken
 *  are not ground chicken: they count only under their own name, or as the cooked food an ingredient
 *  asks for ("riz cuit" and "Restes : riz"). */
function matching(name: string, inventory: InventoryItem[], today: string = todayIso()): InventoryItem | undefined {
  const cooked = [...words(name)].some((w) => COOKED.has(w))
  const isIt = (i: InventoryItem) => {
    if (isLeftovers(i)) return normalizeFoodName(i.name) === normalizeFoodName(name) || (cooked && bare(name) !== '' && bare(i.name) === bare(name))
    return [i.name, i.canonicalName === 'leftovers' ? null : i.canonicalName].some((n) => n && sameFood(name, n))
  }
  const first = inventory.find(isIt)
  // Among those as good to use, the very food named: "riz basmati" before "riz".
  const named = (i: InventoryItem) => [i.name, i.canonicalName].some((n) => words(n).size === words(name).size && within(words(n), words(name)))
  if (!first || named(first)) return first
  return inventory.find((i) => named(i) && isIt(i) && (i.location === 'freezer') === (first.location === 'freezer') && pastDate(i, today) === pastDate(first, today)) ?? first
}

/** Food that is a risk past its date, even when the app only guessed the date. */
const RISKY = new Set(['meat', 'seafood', 'leftovers'])

/** Too old to cook with (the function's copy: _shared/ai/recipes/normalize.ts, expired). A date
 *  the app guessed counts only for food that is a risk, out of the freezer. */
export function pastDate(i: InventoryItem, today: string = todayIso()): boolean {
  return Boolean(i.expiresOn && i.expiresOn < today && (!i.expiryEstimated || (i.location !== 'freezer' && RISKY.has(i.category))))
}

/** The food to use first when several packages are the same food: still good, out of the freezer, then the soonest date.
 *  `cooked`: what a dish already made used, which was thawed: the freezer comes last, even after food past its date. */
export function bestFirst(items: InventoryItem[], today: string = todayIso(), cooked = false): InventoryItem[] {
  const [past, frozen] = cooked ? [1, 2] : [2, 1]
  const rank = (i: InventoryItem) => Number(pastDate(i, today)) * past + Number(i.location === 'freezer') * frozen
  return items
    .map((i) => ({ i, rank: rank(i), date: i.expiresOn ?? '9999' }))
    .sort((a, b) => a.rank - b.rank || (a.date < b.date ? -1 : Number(a.date > b.date)))
    .map(({ i }) => i)
}

/**
 * A kept recipe against the inventory as it is now: an ingredient is "have" when its item is
 * still there, or when an item is the same food ("chicken" and "chicken thighs", see sameFood).
 * Basics stay basics. Food past its date does not count, except when saying what was used
 * in a dish already cooked (`expiredToo`). `today`: another day to judge the dates by.
 */
export function withInventory(recipe: Recipe, all: InventoryItem[], expiredToo = false, today: string = todayIso()): Recipe {
  const { inventory, ids } = usable(all, expiredToo, today)
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((g) => {
      if (g.status === 'staple') return g
      if (g.itemId && ids.has(g.itemId)) return { ...g, status: 'have' as const }
      const item = matching(g.name, inventory, today)
      if (item) return { ...g, status: 'have' as const, itemId: item.id }
      // Just "meat": any of the household's will do. Which one is asked on the card, so no item yet.
      const any = anyFood(g.name)
      if (any && foodsOfKind(any, inventory).length > 0) return { ...g, status: 'have' as const, itemId: null }
      // Still missing: is the substitute in the inventory now?
      const sub = g.substitute && { name: g.substitute.name, itemId: g.substitute.itemId && ids.has(g.substitute.itemId) ? g.substitute.itemId : (matching(g.substitute.name, inventory, today)?.id ?? null) }
      return { ...g, status: 'missing' as const, itemId: null, ...(sub ? { substitute: sub } : {}) }
    }),
  }
}

/** The food that counts, best first. Kept for the last inventory: a list of saved recipes asks for each one. */
let last: { all: InventoryItem[]; key: string; inventory: InventoryItem[]; ids: Set<string> } | null = null
function usable(all: InventoryItem[], expiredToo: boolean, today: string) {
  const key = `${expiredToo} ${today}`
  if (last?.all !== all || last.key !== key) {
    const inventory = bestFirst(expiredToo ? all : all.filter((i) => !pastDate(i, today)), today, expiredToo)
    last = { all, key, inventory, ids: new Set(inventory.map((i) => i.id)) }
  }
  return last
}

export const missingCount = (recipe: Recipe) => recipe.ingredients.filter((g) => g.status === 'missing').length


/** The first https link in shared or pasted text, without its #fragment; null when there is
 *  none or Google could not reach it. A copy of supabase/functions/_shared/ai/recipes/links.ts. */
export function findLink(text: string): string | null {
  const m = text.match(/https:\/\/[^\s<>"'«»]+/i)
  if (!m) return null
  let url: URL
  try {
    url = new URL(m[0].replace(/[).,;:!?»]+$/, ''))
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase()
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.internal') || /^[\d.]+$/.test(host) || host.includes(':')) return null
  url.hash = ''
  const clean = url.toString()
  return clean.length <= 2000 ? clean : null
}

/** A recipe's missing ingredients as shopping-list lines, marked with the recipe they are for. */
export function missingForList(recipe: Recipe): NewShoppingItem[] {
  return recipe.ingredients.filter((g) => g.status === 'missing').map((g) => ({ name: g.name, quantity: g.quantity, recipeTitle: recipe.title }))
}

// ---- Favorites from time to time (owner request 2026-12-19) ---------------------------------

const DAY_MS = 86_400_000
/** A favorite made this recently steps aside on the Recipes tab. */
export const RECENT_DAYS = 14

/** A number from a text, the same each time (to change the order of equal favorites each day). */
function turn(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  // Mix the bits well, so a new day really reorders (a plain FNV hash barely moves).
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

/**
 * The favorites to pin, best first: the ones you can make now (then 1 or 2 missing, then more);
 * among those, the ones not made in the last two weeks first; then a different order each day,
 * so every favorite comes back from time to time.
 */
export function pinnedFavorites(saved: SavedRecipe[], items: InventoryItem[], count: number, now = Date.now()): SavedRecipe[] {
  // The order changes with the phone's day, not at midnight UTC (7 p.m. in Québec).
  const day = calendarDay(now)
  const bucket = (missing: number) => (missing === 0 ? 0 : missing <= 2 ? 1 : 2)
  return saved
    .filter((s) => s.starred)
    .map((s) => ({
      s,
      need: bucket(missingCount(withInventory(s.recipe, items))),
      recent: s.lastCookedAt && now - Date.parse(s.lastCookedAt) < RECENT_DAYS * DAY_MS ? 1 : 0,
      turn: turn(`${s.id}|${day}`),
    }))
    .sort((a, b) => a.need - b.need || a.recent - b.recent || a.turn - b.turn)
    .slice(0, count)
    .map((x) => x.s)
}

/** The phone's calendar day of a moment, as a day number (time of day and time zone left out). */
function calendarDay(ms: number): number {
  const d = new Date(ms)
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS)
}

/** "today", "yesterday", "3 days ago", "2 weeks ago", "4 months ago", in the app's language.
 *  Counts calendar days on the phone: a recipe made last evening was made yesterday, not today. */
export function madeAgo(at: string, locale: string, now = Date.now()): string {
  const days = Math.max(0, calendarDay(now) - calendarDay(Date.parse(at)))
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (days < 7) return rtf.format(-days, 'day')
  if (days < 60) return rtf.format(-Math.floor(days / 7), 'week')
  return rtf.format(-Math.floor(days / 30), 'month')
}


/** What the saved recipes page shows (owner request 2026-12-19): everything, the favorites, the
 *  ones you have everything for, or the meals without a recipe. */
export const SAVED_SHOWS = ['all', 'favorites', 'haveAll', 'meals'] as const
export type SavedShow = (typeof SAVED_SHOWS)[number]
export type SavedFilter = { show: SavedShow; meal: MealType | 'any'; query: string }

/** Whether a saved recipe passes the filters. The search finds every word typed, in the name or
 *  an ingredient, without minding accents or capitals ("poulet riz" finds "Riz au poulet"). */
export function savedMatches(s: SavedRecipe, items: InventoryItem[], f: SavedFilter): boolean {
  const r = s.recipe
  if (f.show === 'favorites' && !s.starred) return false
  if (f.show === 'meals' && r.kind !== 'meal') return false
  if (f.meal !== 'any' && r.mealType !== f.meal) return false
  if (f.show === 'haveAll' && missingCount(withInventory(r, items)) > 0) return false
  const words = titleKey(twoLetters(f.query)).split(' ').filter(Boolean)
  if (!words.length) return true
  const text = ` ${titleKey(twoLetters([r.title, ...r.ingredients.map((g) => g.name)].join(' | ')))}`
  return words.every((w) => text.includes(` ${w}`))
}

/** The recipe's ingredients the household has in the freezer (owner request 2026-12-19): they
 *  need thawing first. Uses the item the ingredient was matched to, as the inventory is now. */
export function frozenIngredients(recipe: Recipe, items: InventoryItem[]): string[] {
  const inFreezer = new Set(items.filter((i) => i.location === 'freezer').map((i) => i.id))
  return recipe.ingredients.filter((g) => g.status === 'have' && g.itemId && inFreezer.has(g.itemId)).map((g) => g.name)
}

/** Little words that say nothing about a dish, in English and French. */
const DISH_FILLER = new Set(['a', 'an', 'the', 'of', 'with', 'and', 'my', 'our', 'homemade', 'de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'au', 'aux', 'a', 'et', 'en', 'un', 'une', 'maison'])
const dishWords = (s: string) =>
  titleKey(twoLetters(s))
    .split(' ')
    .filter((w) => w.length > 1 && !DISH_FILLER.has(w))
    .map((w) => w.replace(/oes$/, 'o').replace(/(s|x)$/, ''))

/**
 * Whether a recipe title is the dish someone says they cooked (2026-12-21): about two thirds of
 * the dish's words are in the title, plural and accents aside. "Potage aux carottes" is "Potage
 * de carottes et gingembre"; "soupe" alone is not "potage aux carottes", and a carrot cake is not
 * a carrot soup.
 */
export function dishMatches(title: string, dish: string): boolean {
  const want = dishWords(dish)
  if (want.length === 0) return false
  const have = new Set(dishWords(title))
  const hits = want.filter((w) => have.has(w)).length
  return hits >= Math.ceil((want.length * 2) / 3)
}
