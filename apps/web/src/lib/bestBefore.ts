// Which food says "Best before passed: check it" past its date, instead of "Maybe gone bad"
// (owner request 2026-12-23). In Canada a best-before date is about freshness, not safety, and food
// that keeps more than 90 days needs none (CFIA). Only dry and canned food in the pantry, never
// opened: whenever one of these is in doubt, the strong warning stays.
import { daysUntil } from './inventory'
import { normalizeFoodName, shelfLifeDays } from './shelfLife'
import type { Category, InventoryItem } from '../services/types'

/** Never meat, fish, dairy, eggs, leftovers, fresh food, bread, or food nobody sorted. */
const KEEPS: ReadonlySet<Category> = new Set<Category>(['grains', 'canned', 'condiments', 'snacks', 'beverages'])

/** From chips and cookies (60 days) up. Under it are bread, nuts, and garlic in oil (30 days: botulism). */
const KEEPS_DAYS = 60

/**
 * Food whose date is a real expiry date by law (infant formula, meal replacements, nutritional
 * supplements, liquid diets), food for babies, and food put up at home, which no factory made safe.
 * Written as normalizeFoodName gives them.
 */
const REAL_DATE =
  /\b(?:infant|baby|babie|bebe|nourrisson|toddler|formula|lait maternise|preparation lactee|similac|enfamil|enfalac|pediasure|ensure|boost|glucerna|nutren|peptamen|resource|slimfast|slim fast|soylent|huel|meal replacement|substitut de repa|supplement|liquid diet|maison|homemade|home made|home canned|fait main)\b/

export type DatedFood = Pick<InventoryItem, 'name' | 'canonicalName' | 'category' | 'location' | 'expiresOn' | 'openedOn'>

/** Past its date, but most likely still good: worth a look before it is thrown out. */
export function worthACheck(item: DatedFood, today: Date = new Date()): boolean {
  if (!item.expiresOn || daysUntil(item.expiresOn, today) >= 0) return false
  if (item.location !== 'pantry' || item.openedOn || !KEEPS.has(item.category)) return false
  if ([item.name, item.canonicalName].some((n) => n && REAL_DATE.test(normalizeFoodName(n)))) return false
  const keeps = shelfLifeDays(item, 'pantry')
  return keeps === 'never' || keeps >= KEEPS_DAYS
}

/** Of several foods, the one to show that date for: when they don't say the same, the strong warning. */
export const datedOn = (items: InventoryItem[], expiresOn: string): InventoryItem => {
  const those = items.filter((i) => i.expiresOn === expiresOn)
  return those.find((i) => !worthACheck(i)) ?? those[0]
}
