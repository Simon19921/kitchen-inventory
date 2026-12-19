// Checks the AI's recipes in code before the app sees them: ingredients marked "have" must be
// real inventory items, filters and hidden recipes are enforced, and duplicates are dropped.
import type { RecipeInventoryItem } from './prompts.ts'
import type { Difficulty, MealType, RecipeOut, Section } from './schemas.ts'
import { titleKey } from './sites.ts'

export type IngredientStatus = 'have' | 'missing' | 'staple'

/** A recipe as the app receives it (camelCase). */
export type Recipe = {
  title: string
  mealType: MealType
  minutes: number
  difficulty: Difficulty
  servings: number
  ingredients: {
    name: string
    quantity: string | null
    status: IngredientStatus
    itemId: string | null
    /** A missing ingredient's replacement (M7), with the inventory item when the household has it. */
    substitute?: { name: string; itemId: string | null }
  }[]
  steps: string[]
  /** Default suggestions with favorites (M7): which section it belongs to. */
  section?: Section
  /** Only for a recipe found with Google Search: the site and Google's link to the page. */
  source: { site: string; url: string } | null
  /** A recipe the user copied (text) or photographed, read by the AI (2026-12-19). */
  copied?: 'text' | 'photo'
}

export type RecipeFilters = {
  mealType: MealType
  /** Recipes of another meal type are dropped (suggestions, ready-made prompts, chosen items). */
  mealFixed: boolean
  maxMinutes?: number
  difficulties?: Difficulty[]
  /** Title keys of the household's hidden recipes (all of them). */
  hiddenKeys: Set<string>
  /** Chosen ingredients: each recipe must use all of them. */
  mustUse?: string[]
  /** Title keys of the favorites: pinned already, never suggested again in the sections. */
  favoriteKeys?: Set<string>
}

const STAPLES = new Set(['water', 'eau', 'salt', 'sel', 'pepper', 'poivre', 'oil', 'huile', 'cooking oil', 'huile vegetale', 'huile d olive', 'olive oil', 'sel et poivre', 'salt and pepper'])

/** "(à acheter)", "(to buy)" and the like that the AI sometimes adds to a substitute's name. */
const TO_BUY = /\s*\([^()]*(?:acheter|to buy)[^()]*\)\s*/giu

export function toRecipe(r: RecipeOut, inventory: RecipeInventoryItem[]): Recipe {
  const ids = new Set(inventory.map((i) => i.id))
  // An ingredient named exactly like an inventory item is that item, even when the AI forgot its
  // id (owner report 2026-12-19: "Riz" missing with 10 kg of Riz in the pantry).
  const byName = new Map<string, string>()
  for (const i of inventory) for (const n of [i.name, i.canonicalName]) if (n && !byName.has(titleKey(n))) byName.set(titleKey(n), i.id)
  return {
    title: r.title,
    mealType: r.meal_type,
    minutes: r.total_minutes,
    difficulty: r.difficulty,
    servings: r.servings,
    ingredients: r.ingredients.map((g) => {
      const itemId = (g.item_id && ids.has(g.item_id) ? g.item_id : null) ?? byName.get(titleKey(g.name)) ?? null
      const staple = !itemId && (g.staple || STAPLES.has(titleKey(g.name)))
      const status: IngredientStatus = itemId ? 'have' : staple ? 'staple' : 'missing'
      const subName = g.substitute?.replace(TO_BUY, ' ').trim()
      const sub = status === 'missing' && subName && titleKey(subName) !== titleKey(g.name)
        ? { name: subName, itemId: (g.substitute_item_id && ids.has(g.substitute_item_id) ? g.substitute_item_id : null) ?? byName.get(titleKey(subName)) ?? null }
        : undefined
      return { name: g.name, quantity: g.quantity ?? null, status, itemId, ...(sub ? { substitute: sub } : {}) }
    }),
    steps: r.steps,
    source: null,
    ...(r.section ? { section: r.section } : {}),
  }
}

/** True when the recipe passes the filters and is not hidden. */
export function keep(r: Recipe, f: RecipeFilters): boolean {
  if (f.hiddenKeys.has(titleKey(r.title))) return false
  if (f.favoriteKeys?.has(titleKey(r.title))) return false
  if (f.mealFixed && r.mealType !== f.mealType) return false
  if (f.maxMinutes !== undefined && r.minutes > f.maxMinutes) return false
  if (f.difficulties?.length && !f.difficulties.includes(r.difficulty)) return false
  if (f.mustUse?.length) {
    const used = new Set(r.ingredients.map((g) => g.itemId))
    if (!f.mustUse.every((id) => used.has(id))) return false
  }
  return true
}

export function normalizeRecipes(out: RecipeOut[], inventory: RecipeInventoryItem[], f: RecipeFilters): Recipe[] {
  const seen = new Set<string>()
  const result: Recipe[] = []
  for (const r of out) {
    const recipe = toRecipe(r, inventory)
    const key = titleKey(recipe.title)
    if (seen.has(key) || !keep(recipe, f)) continue
    seen.add(key)
    result.push(recipe)
  }
  return result
}

/** A kept answer is out of date when an item it uses is gone, or when 3 or more items were
 *  added or removed since (Spec 5, "Saved suggestions"). */
export function inventoryChanged(recipes: Recipe[], savedIds: string[], currentIds: string[]): boolean {
  const now = new Set(currentIds)
  for (const r of recipes) for (const g of r.ingredients) if (g.itemId && !now.has(g.itemId)) return true
  const before = new Set(savedIds)
  let diff = 0
  for (const id of now) if (!before.has(id)) diff++
  for (const id of before) if (!now.has(id)) diff++
  return diff >= 3
}
