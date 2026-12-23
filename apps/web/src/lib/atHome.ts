// What the household already has of a food named on the shopping list or in the regulars, so
// that it isn't bought again (less waste). No AI, only the inventory on the phone.
import type { InventoryItem, ItemLocation, RegularItem } from '../services/types'
import { parseRecipeAmount } from './cooked'
import { countUnitKeys, sortBySoonestExpiry, todayIso } from './inventory'
import { convertQuantity, fold } from './proposals'
import { pastDate, sameFood } from './recipes'
import { normalizeFoodName } from './shelfLife'

export type AtHome = {
  /** The food at home, soonest to expire first. */
  items: InventoryItem[]
  /** The total (or the first one's amount when they can't be added up), for formatQuantity. */
  amount: { quantity: number; unit: string | null } | null
  expiresOn: string | null
  place: ItemLocation
}

/** Kinds the food table counts as the same food, but that don't replace each other. */
const KINDS = ['chocolate', 'chocolat', 'brown', 'cassonade', 'icing', 'glacer']

/** "Lait 2 %" is milk: the fat percentage doesn't say which food. */
const bare = (name: string) => name.replace(/\d+([.,]\d+)?\s*%/g, ' ').trim()

const kind = (name: string) => normalizeFoodName(name).split(' ').filter((w) => KINDS.includes(w)).length > 0

function isFood(name: string, item: InventoryItem): boolean {
  const names = [item.name, item.canonicalName].filter((n): n is string => !!n)
  // Either of the item's names may show it is a kind of its own ("Chocolate milk", simple name "milk").
  if (names.some(kind) !== kind(name)) return false
  return names.some((n) => sameFood(bare(name), bare(n)))
}

export function atHome(name: string, items: readonly InventoryItem[], today: string = todayIso()): AtHome | null {
  if (!normalizeFoodName(name)) return null
  const found = sortBySoonestExpiry(
    items.filter(
      (i) =>
        i.status !== 'used_up' &&
        i.quantity !== 0 &&
        i.category !== 'leftovers' &&
        i.canonicalName !== 'leftovers' &&
        !pastDate(i, today) &&
        isFood(name, i),
    ),
  )
  if (found.length === 0) return null
  const [first] = found
  const total = sumIn(found, first.unit)
  const quantity = total ?? first.quantity
  return {
    items: found,
    amount: quantity === null ? null : { quantity, unit: first.unit },
    expiresOn: first.expiresOn,
    place: first.location,
  }
}

/** Single things ("6", "6 pcs") and dozens: how many of them one is. */
function pieces(unit: string | null): number | null {
  if (!unit?.trim()) return 1
  const keys = countUnitKeys(unit)
  if (keys.includes('pc') || keys.includes('piece')) return 1
  return keys.includes('dozen') ? 12 : null
}

/** An amount in another unit, or null. A bare number is never litres or grams. */
function amountIn(quantity: number, from: string | null, to: string | null): number | null {
  const [a, b] = [pieces(from), pieces(to)]
  if (a !== null && b !== null) return (quantity * a) / b
  if (!from?.trim() || !to?.trim()) return null
  return convertQuantity(quantity, fold(from), fold(to))
}

/** All of it in one unit; null when any amount is unknown or can't be converted. */
function sumIn(items: readonly InventoryItem[], unit: string | null): number | null {
  let total = 0
  for (const i of items) {
    const q = i.quantity === null ? null : amountIn(i.quantity, i.unit, unit)
    if (q === null) return null
    total += q
  }
  return Math.round(total * 1000) / 1000
}

/**
 * A regular to buy: none at home, or less than half of the usual amount left. In the fridge, food
 * past a date the app only guessed is maybe gone bad: not counted. When either amount is unknown, or they can't be compared, what is at home counts as enough.
 */
export function runningOut(regular: Pick<RegularItem, 'name' | 'quantity'>, items: readonly InventoryItem[], today: string = todayIso()): boolean {
  const home = atHome(regular.name, items, today)
  if (!home) return true
  const good = home.items.filter((i) => !(i.location === 'fridge' && i.expiresOn && i.expiresOn < today))
  if (good.length === 0) return true
  const usual = parseRecipeAmount(regular.quantity)
  if (!usual) return false
  // "12 eggs" for Eggs: the word names the food, so it is a number of pieces.
  const word = usual.unit && normalizeFoodName(usual.unit)
  const unit = word && normalizeFoodName(regular.name).split(' ').includes(word) ? null : usual.unit
  const left = sumIn(good, unit)
  return left !== null && left < usual.quantity / 2
}
