// Money saved this month (owner request 2026-12-22): an estimate made on this phone. The database
// keeps removed food for 7 days with its reason, so the phone reads it, puts a price on it and
// keeps only the amounts. No price goes to the shared database, and no food name is kept here.
import { readCache, writeCache } from './cache'
import { EXPIRING_SOON_DAYS, isCountUnit } from './inventory'
import { lastPrice, readSize } from './prices'
import { fold } from './proposals'
import { normalizeFoodName } from './shelfLife'
import table from './typicalPrices.data.json'
import { quebecDay } from './week'
import type { RemovedAs, RemovedFood } from '../services/types'

/** The month of the average prices (YYYY-MM): Statistics Canada, Québec. */
export const PRICES_MONTH = table.month

type Priced = { price: number; size: string | null; /** Grams of one piece, and of one package. */ piece?: number; pack?: number }
type Typical = Priced & { names: string[]; categories: string[] }

/** One removal is never worth more than this: a wrong unit must not make the month's total. */
const MAX_VALUE = 75

let words: { text: string; food: Typical }[] | null = null
/** The average price for a food: the longest known name inside its name, in a category that fits. */
export function typicalPrice(name: string, category: string): Typical | null {
  words ??= (table.foods as Typical[])
    .flatMap((food) => food.names.map((n) => ({ text: ` ${normalizeFoodName(n)} `, food })))
    .sort((a, b) => b.text.length - a.text.length)
  const text = ` ${normalizeFoodName(name)} `
  return words.find((w) => text.includes(w.text) && w.food.categories.includes(category))?.food ?? null
}

/** What an amount of a food is worth at a price, or null when the two can't be compared. */
export function worth(quantity: number | null, unit: string | null, p: Priced): number | null {
  const size = readSize(p.size)
  const word = fold(unit ?? '')
  let value: number | null = null
  if (isCountUnit(unit)) {
    if (/^(portions?|servings?|slices?|tranches?)$/.test(word)) return null
    const dozen = /^(doz|dozens?|douzaines?)$/.test(word)
    const pieces = dozen || /^(|pcs?|pieces?|unites?)$/.test(word)
    const n = (quantity ?? 1) * (dozen ? 12 : 1)
    const grams = (pieces && quantity !== null && p.piece) || p.pack
    if (pieces && quantity !== null && size?.per === 'unit') value = (n / size.amount) * p.price
    else if (grams && size && size.per !== 'unit') value = ((n * grams) / 1000 / size.amount) * p.price
    // Each one is a package ("2 bottles", "1" butter); many pieces of unknown weight are one package.
    else value = p.price * (pieces && n > 3 ? 1 : n)
  } else if (quantity !== null && size) {
    const amount = readSize(`${quantity} ${unit}`)
    if (!amount || amount.per === 'unit') return null
    // A litre counts as a kilo ("500 mL" of yogurt sold by 500 g): close enough here.
    if (size.per !== 'unit') value = (amount.amount / size.amount) * p.price
    else if (p.piece) value = ((amount.amount * 1000) / p.piece / size.amount) * p.price
  }
  return value !== null && value > 0 ? Math.min(value, MAX_VALUE) : null
}

/** A food's value: at the last price kept on this phone, else at the average price in Québec. */
export function foodValue(householdId: string, food: Pick<RemovedFood, 'name' | 'canonicalName' | 'category' | 'quantity' | 'unit'>, now = Date.now()): number | null {
  const names = [food.name, food.canonicalName].filter((n): n is string => !!n)
  const typical = names.map((n) => typicalPrice(n, food.category)).find(Boolean) ?? null
  const own = names.map((n) => lastPrice(householdId, n, now)).find(Boolean)
  const mine = own ? worth(food.quantity, food.unit, { price: own.price, size: own.size, piece: typical?.piece, pack: typical?.pack }) : null
  return mine ?? (typical && worth(food.quantity, food.unit, typical))
}

/** One removal as kept on this phone. `soon`: in its last days, not past its date. */
type Kept = { at: string; as: RemovedAs; soon: boolean; value: number | null }
type Ledger = Record<string, Kept>

const DAY = 86_400_000
/** The database deletes removed rows after 7 days (hourly): younger than this, a missing row was put back. */
const STILL_THERE_MS = 6.5 * DAY

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)

/** The ledger with what the database has now: new removals added, food put back (Undo) taken out. */
export function updateLedger(before: Ledger, removed: RemovedFood[], value: (food: RemovedFood) => number | null, now: Date): Ledger {
  const month = quebecDay(now).slice(0, 7)
  const last = previous(month)
  const next: Ledger = {}
  for (const [id, k] of Object.entries(before)) {
    const m = quebecDay(new Date(k.at)).slice(0, 7)
    if ((m === month || m === last) && now.getTime() - Date.parse(k.at) >= STILL_THERE_MS) next[id] = k
  }
  for (const r of removed) {
    const left = r.expiresOn ? daysBetween(quebecDay(new Date(r.removedAt)), r.expiresOn) : null
    next[r.id] = { at: r.removedAt, as: r.removedAs, soon: left !== null && left >= 0 && left <= EXPIRING_SOON_DAYS, value: value(r) }
  }
  return next
}

const previous = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

export type MoneySaved = {
  /** Worth of the food finished in its last days, this month and last month. */
  saved: number
  savedLast: number
  /** Worth of the food thrown out this month. */
  thrown: number
  /** How many of this month's foods have a price. */
  priced: number
}

export function summarize(ledger: Ledger, now: Date): MoneySaved {
  const month = quebecDay(now).slice(0, 7)
  const out = { saved: 0, savedLast: 0, thrown: 0, priced: 0 }
  for (const k of Object.values(ledger)) {
    const m = quebecDay(new Date(k.at)).slice(0, 7)
    if (k.value === null) continue
    const saved = k.as === 'used' && k.soon ? k.value : 0
    if (m === previous(month)) out.savedLast += saved
    if (m !== month) continue
    out.priced++
    out.saved += saved
    if (k.as === 'thrown') out.thrown += k.value
  }
  return out
}

/** This month's estimate, from what the database has now (null: can't be read) and what this phone kept. */
export function moneySaved(householdId: string, removed: RemovedFood[] | null, now = new Date()): MoneySaved {
  const key = `money:${householdId}`
  let ledger = readCache<Ledger>(key) ?? {}
  if (removed) {
    ledger = updateLedger(ledger, removed, (r) => foodValue(householdId, r, now.getTime()), now)
    writeCache(key, ledger)
  }
  return summarize(ledger, now)
}
