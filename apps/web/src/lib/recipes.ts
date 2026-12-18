// Recipe helpers for the app. titleKey and the search link match the function's copies
// (supabase/functions/_shared/ai/recipes/sites.ts) and are tested with the same cases.
import type { Difficulty, InventoryItem, Language, MealType, NewShoppingItem, Recipe } from '../services/types'
import { findFood, normalizeFoodName } from './shelfLife'

/** Lowercase, no accents, no punctuation, single spaces: "Pâté chinois!" → "pate chinois". */
export function titleKey(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 200)
}

/**
 * The next meal by the phone's clock (Spec 5): breakfast until 10:30, lunch until 14:00,
 * supper until 20:00, then a snack (dessert is one tap away).
 */
export function mealForTime(now: Date = new Date()): MealType {
  const minutes = now.getHours() * 60 + now.getMinutes()
  if (minutes < 10 * 60 + 30) return 'breakfast'
  if (minutes < 14 * 60) return 'lunch'
  if (minutes < 20 * 60) return 'supper'
  return 'snack'
}

/** Words for a meal in a web search, in Québec French or English. */
const MEAL_WORD: Record<Language, Record<MealType, string>> = {
  en: { breakfast: 'breakfast', lunch: 'lunch', supper: 'dinner', dessert: 'dessert', snack: 'snack' },
  'fr-CA': { breakfast: 'déjeuner', lunch: 'dîner', supper: 'souper', dessert: 'dessert', snack: 'collation' },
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

/** The filters applied to what is already shown (no new request). */
export function filterRecipes(recipes: Recipe[], time: TimeFilter, difficulties: Difficulty[], hidden: Set<string> = new Set()): Recipe[] {
  return recipes.filter(
    (r) =>
      (time === 'any' || r.minutes <= time) &&
      (difficulties.length === 0 || difficulties.includes(r.difficulty)) &&
      !hidden.has(titleKey(r.title)),
  )
}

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

const words = (s: string | null | undefined) => new Set(normalizeFoodName(s ?? '').split(' ').filter(Boolean))
const within = (a: Set<string>, b: Set<string>) => a.size > 0 && [...a].every((w) => b.has(w))

/** Words that say which cut or what state, not which food: "chicken thighs" is still chicken.
 *  Normalized (no accents, no plural s). */
const SAME_FOOD = new Set(
  (
    'fresh frozen organic whole large small medium boneless skinless thigh breast leg drumstick wing fillet filet raw ripe baby ' +
    'frais fraiche surgele congele bio entier entiere gro petit petite moyen cuisse haut poitrine pilon aile desosse de du des d'
  ).split(' '),
)

/** Two names for the same food: all the words of one are in the other, and the extra words only
 *  say the cut or state, or both names are the same food in the shelf-life table ("basmati rice"
 *  and "rice"). Not "butter" and "peanut butter", nor "chicken" and "chicken broth". */
function sameFood(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)]
  const [small, big] = x.size <= y.size ? [x, y] : [y, x]
  if (!within(small, big)) return false
  if ([...big].every((w) => small.has(w) || SAME_FOOD.has(w))) return true
  const f = findFood(a)
  return f !== null && f === findFood(b)
}

/** The inventory item that is this food (by its name or the AI's English name). */
function matching(name: string, inventory: InventoryItem[]): InventoryItem | undefined {
  return inventory.find((i) => [i.name, i.canonicalName].some((n) => n && sameFood(name, n)))
}

/**
 * A kept recipe against the inventory as it is now: an ingredient is "have" when its item is
 * still there, or when an item is the same food ("chicken" and "chicken thighs", see sameFood).
 * Basics stay basics.
 */
export function withInventory(recipe: Recipe, inventory: InventoryItem[]): Recipe {
  const ids = new Set(inventory.map((i) => i.id))
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((g) => {
      if (g.status === 'staple') return g
      if (g.itemId && ids.has(g.itemId)) return { ...g, status: 'have' as const }
      const item = matching(g.name, inventory)
      if (item) return { ...g, status: 'have' as const, itemId: item.id }
      // Still missing: is the substitute in the inventory now?
      const sub = g.substitute && { name: g.substitute.name, itemId: g.substitute.itemId && ids.has(g.substitute.itemId) ? g.substitute.itemId : (matching(g.substitute.name, inventory)?.id ?? null) }
      return { ...g, status: 'missing' as const, itemId: null, ...(sub ? { substitute: sub } : {}) }
    }),
  }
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
