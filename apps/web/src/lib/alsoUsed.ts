import { matchesSearch, sortFood } from './inventory'
import { LOCATIONS, type InventoryItem, type ItemLocation } from '../services/types'

export type FoodGroup = { location: ItemLocation; items: InventoryItem[] }

/**
 * The food to pick from after cooking ("Also used something else?", owner request 2027-01-02):
 * what matches the search (capitals, accents and plurals aside), grouped by place in the app's
 * usual order, each place with what expires soon first, then by name. Empty places are left out.
 */
export function alsoUsedGroups(items: readonly InventoryItem[], query: string, locale = 'en', today: Date = new Date()): FoodGroup[] {
  const found = items.filter((i) => i.status !== 'used_up' && matchesSearch(i, query))
  return LOCATIONS.map((location) => ({ location, items: sortFood(found.filter((i) => i.location === location), locale, today) })).filter((g) => g.items.length > 0)
}
