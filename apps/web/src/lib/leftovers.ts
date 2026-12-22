// Leftovers (owner request 2026-12-19, docs/PLANS-LEFTOVERS.md): a leftover is an ordinary
// inventory item in the Leftovers category, counted in portions. Its keeping time is the
// leftovers one (a week in the fridge, owner decision 2026-12-20; 2 months in the freezer), whatever the dish is called:
// "Leftovers: Beef chili" must not get raw beef's time.
import type { InventoryItem, ItemLocation, NewItem } from '../services/types'

/** The matching key that gives every leftover the leftovers keeping time. */
export const LEFTOVERS_KEY = 'leftovers'
export const PORTION = 'portion'

/** Portions to suggest after cooking: what the recipe makes beyond the household's usual
 *  portions (0 when unknown or when it all goes at the table). */
export function suggestedPortions(servings: number, usual: number | null | undefined): number {
  if (!usual || servings <= usual) return 0
  return Math.min(servings - usual, 12)
}

export function leftoverItem(name: string, portions: number, location: ItemLocation): NewItem {
  return { name, canonicalName: LEFTOVERS_KEY, category: 'leftovers', quantity: portions, unit: PORTION, location }
}

/** Counted in portions (or in a plain number): one can be taken off. "1 L" or no amount can't. */
export function inPortions(item: Pick<InventoryItem, 'quantity' | 'unit'>): boolean {
  return item.quantity !== null && (!item.unit?.trim() || /^(portion|serving)s?$/i.test(item.unit.trim()))
}

/** The leftovers to eat: in the fridge (frozen ones keep), the ones that go bad first first. */
export function leftoversToEat(items: InventoryItem[]): InventoryItem[] {
  return items
    .filter((i) => i.category === 'leftovers' && i.location === 'fridge' && i.status !== 'used_up')
    .sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999') || a.name.localeCompare(b.name))
}
