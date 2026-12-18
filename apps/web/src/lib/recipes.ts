// Recipe helpers for the app. titleKey and the search link match the function's copies
// (supabase/functions/_shared/ai/recipes/sites.ts) and are tested with the same cases.
import type { Difficulty, Language, MealType, Recipe } from '../services/types'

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
