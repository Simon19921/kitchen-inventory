// Leftovers (owner request 2026-12-19, docs/PLANS-LEFTOVERS.md): a leftover is an ordinary
// inventory item in the Leftovers category, counted in portions. Its keeping time is the
// leftovers one (a week in the fridge, owner decision 2026-12-20; 2 months in the freezer), whatever the dish is called:
// "Leftovers: Beef chili" must not get raw beef's time.
import { sortFood } from './inventory'
import { pastDate } from './recipes'
import { NUMBER, readNumber } from './scale'
import type { InventoryItem, ItemLocation, NewItem, Recipe } from '../services/types'

/** The matching key that gives every leftover the leftovers keeping time. */
export const LEFTOVERS_KEY = 'leftovers'
export const PORTION = 'portion'

/** Portions to suggest after cooking: what the recipe makes beyond the household's usual
 *  portions (0 when unknown or when it all goes at the table). */
export function suggestedPortions(servings: number, usual: number | null | undefined): number {
  if (!usual || servings <= usual) return 0
  return Math.min(servings - usual, 12)
}

/** The longest name the inventory keeps (inventory_items.name). */
const NAME_MAX = 120

export function leftoverItem(name: string, portions: number, location: ItemLocation): NewItem {
  // "Leftovers: " and a long recipe title (up to 200 letters) would be refused by the database.
  const fits = name.length > NAME_MAX ? `${name.slice(0, NAME_MAX - 1).trimEnd()}…` : name
  return { name: fits, canonicalName: LEFTOVERS_KEY, category: 'leftovers', quantity: portions, unit: PORTION, location }
}

/** Counted in portions (or in a plain number): one can be taken off. "1 L" or no amount can't. */
export function inPortions(item: Pick<InventoryItem, 'quantity' | 'unit'>): boolean {
  return item.quantity !== null && (!item.unit?.trim() || /^(portion|serving)s?$/i.test(item.unit.trim()))
}

/** The portions kept of a dish: in the fridge (all its containers), else in the freezer; null when there are none. */
export function keptPortions(items: InventoryItem[], isDish: (name: string) => boolean): { place: 'fridge' | 'freezer'; portions: number } | null {
  for (const place of ['fridge', 'freezer'] as const) {
    const kept = items.filter((i) => i.category === 'leftovers' && i.location === place && i.status !== 'used_up' && !pastDate(i) && isDish(i.name))
    if (kept.length > 0) return { place, portions: Math.round(kept.reduce((n, i) => n + (inPortions(i) ? i.quantity! : 1), 0) * 100) / 100 }
  }
  return null
}

/** The leftovers to eat: in the fridge (frozen ones keep), what expires soon first, then by name. */
export function leftoversToEat(items: InventoryItem[]): InventoryItem[] {
  return sortFood(items.filter((i) => i.category === 'leftovers' && i.location === 'fridge' && i.status !== 'used_up'))
}

/** The portions an ingredient line asks for ("2 portions", "1 ½ portion", "3"); null for another
 *  unit, a range or no amount. */
export function portionsAsked(quantity: string | null): number | null {
  const m = quantity?.trim().match(new RegExp(String.raw`^(${NUMBER})\s*(.*)$`))
  if (!m || !/^((portion|serving)s?)?$/i.test(m[2].trim())) return null
  const n = readNumber(m[1])
  return n > 0 ? n : null
}

/**
 * The most servings a recipe can be made for with the leftovers it uses (owner report
 * 2026-12-31: 2 portions of fried rice became 4 at the household's usual 4 servings). Leftovers
 * can't be bought, so a recipe never asks for more of them than the inventory holds. null when it
 * uses none counted in portions.
 */
export function leftoverServings(recipe: Recipe, items: InventoryItem[]): number | null {
  if (!(recipe.servings > 0)) return null
  let most: number | null = null
  for (const g of recipe.ingredients) {
    if (g.status !== 'have' || !g.itemId) continue
    const item = items.find((i) => i.id === g.itemId)
    if (!item || item.category !== 'leftovers' || !inPortions(item)) continue
    const asked = portionsAsked(g.quantity)
    if (asked === null) continue
    const servings = Math.max(1, Math.floor((item.quantity! * recipe.servings) / asked + 1e-9))
    most = most === null ? servings : Math.min(most, servings)
  }
  return most
}
