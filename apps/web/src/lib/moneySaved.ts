// Money saved and thrown out (owner requests 2026-12-22 and 2026-12-24): an estimate made on this
// phone. The database keeps removed food for 7 days with its reason, so the phone reads it, puts a
// price on it and keeps its own history, with the names, to list what made each total over any dates.
// No price goes to the shared database.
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

/** What a food is worth, and the price it was worked out from. */
export type FoodPrice = { value: number; price: number; size: string | null; from: 'own' | 'average' }

/** A food's value: at the last price kept on this phone, else at the average price in Québec. */
export function priceFood(householdId: string, food: Pick<RemovedFood, 'name' | 'canonicalName' | 'category' | 'quantity' | 'unit'>, now = Date.now()): FoodPrice | null {
  const names = [food.name, food.canonicalName].filter((n): n is string => !!n)
  const typical = names.map((n) => typicalPrice(n, food.category)).find(Boolean) ?? null
  const own = names.map((n) => lastPrice(householdId, n, now)).find(Boolean)
  const mine = own ? worth(food.quantity, food.unit, { price: own.price, size: own.size, piece: typical?.piece, pack: typical?.pack }) : null
  if (own && mine !== null) return { value: mine, price: own.price, size: own.size, from: 'own' }
  const value = typical && worth(food.quantity, food.unit, typical)
  return typical && value !== null ? { value, price: typical.price, size: typical.size, from: 'average' } : null
}

export const foodValue = (...args: Parameters<typeof priceFood>): number | null => priceFood(...args)?.value ?? null

/** One removal as kept on this phone. `soon`: in its last days, not past its date. The later
 *  fields are missing on removals kept before the list was built. */
export type Kept = {
  at: string
  as: RemovedAs
  soon: boolean
  value: number | null
  name?: string
  quantity?: number | null
  unit?: string | null
  /** Days left before its date when removed (below 0: past it); null: no date. */
  left?: number | null
  price?: number
  size?: string | null
  from?: 'own' | 'average'
  /** Corrected by hand after a mistake (owner request 2026-12-31), kept over what the database says. */
  fix?: Fix
}
/** `amount`: the amount that was really used up or thrown out; `value`: what it was really worth,
 *  with `estimate`, the worth worked out before it was typed. */
export type Fix = { amount?: { quantity: number | null; unit: string | null }; value?: number; estimate?: number }
export type Ledger = Record<string, Kept>

const DAY = 86_400_000
/** The database deletes removed rows after 7 days (hourly): younger than this, a missing row was put back. */
const STILL_THERE_MS = 6.5 * DAY
/** The history is kept this long, then dropped, so it can't fill the phone's storage. */
const KEEP_MS = 3 * 366 * DAY

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)

/** The ledger with what the database has now: new removals added, food put back (Undo) taken out. */
export function updateLedger(before: Ledger, removed: RemovedFood[], price: (food: RemovedFood) => FoodPrice | null, now: Date): Ledger {
  const next: Ledger = {}
  for (const [id, k] of Object.entries(before)) {
    const age = now.getTime() - Date.parse(k.at)
    if (age >= STILL_THERE_MS && age < KEEP_MS) next[id] = k
  }
  for (const r of removed) {
    const left = r.expiresOn ? daysBetween(quebecDay(new Date(r.removedAt)), r.expiresOn) : null
    // A correction made on this phone stays: the database still has the amount first written.
    const fix = before[r.id]?.fix
    const food = fix?.amount ? { ...r, ...fix.amount } : r
    const p = price(food)
    next[r.id] = {
      at: r.removedAt,
      as: r.removedAs,
      soon: left !== null && left >= 0 && left <= EXPIRING_SOON_DAYS,
      value: fix?.value ?? p?.value ?? null,
      name: r.name,
      quantity: food.quantity,
      unit: food.unit,
      left,
      ...(p ? { price: p.price, size: p.size, from: p.from } : {}),
      ...(fix ? { fix } : {}),
    }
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

/** The dates a list covers (Québec days, both included). */
export type Span = { from: string; to: string }
export type Preset = 'month' | 'week' | 'lastMonth' | 'year' | 'custom'

const shiftDay = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10)

function monthSpan(month: string): Span {
  const [y, m] = month.split('-').map(Number)
  return { from: `${month}-01`, to: `${month}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}` }
}

/** The dates of a choice. A custom choice with its dates the wrong way round is put in order. */
export function spanFor(preset: Preset, now: Date, custom: Span): Span {
  const today = quebecDay(now)
  const month = today.slice(0, 7)
  // The whole month, like the totals on Home.
  if (preset === 'month') return monthSpan(month)
  if (preset === 'lastMonth') return monthSpan(previous(month))
  if (preset === 'week') return { from: shiftDay(today, -6), to: today }
  if (preset === 'year') return { from: shiftDay(today, -364), to: today }
  return custom.from <= custom.to ? custom : { from: custom.to, to: custom.from }
}

export type Row = Kept & { id: string; day: string }
export type Report = {
  /** Finished in its last days, with a price: what makes "saved". */
  saved: Row[]
  /** Thrown out, with a price: what makes "thrown out". */
  thrown: Row[]
  /** In these dates but in neither total (no price, or used early, late or with no date). */
  others: Row[]
  savedTotal: number
  thrownTotal: number
  /** The first day this phone has anything for, in any dates; null: nothing at all. */
  since: string | null
}

/** Everything behind the totals for some dates, newest first. */
export function report(ledger: Ledger, span: Span): Report {
  const all = Object.entries(ledger)
    .map(([id, k]): Row => ({ ...k, id, day: quebecDay(new Date(k.at)) }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const out: Report = { saved: [], thrown: [], others: [], savedTotal: 0, thrownTotal: 0, since: all.at(-1)?.day ?? null }
  for (const r of all) {
    if (r.day < span.from || r.day > span.to) continue
    if (r.value !== null && r.as === 'thrown') {
      out.thrown.push(r)
      out.thrownTotal += r.value
    } else if (r.value !== null && r.soon) {
      out.saved.push(r)
      out.savedTotal += r.value
    } else out.others.push(r)
  }
  return out
}

/** What a correction changes. `value`: a price typed by hand; null goes back to the estimate. */
export type Correction = { as?: RemovedAs; amount?: { quantity: number | null; unit: string | null }; value?: number | null }

const sameUnit = (a: string | null | undefined, b: string | null | undefined) => fold(a ?? '') === fold(b ?? '')

/**
 * A food as corrected by hand. A new amount changes its estimate at the same price: in proportion when
 * the unit stays, else at the price it was worked out from, else it stays (the database's food is
 * priced again from scratch while it is kept: `updateLedger`). A price typed by hand is its worth;
 * the estimate is kept beside it, so clearing the price brings it back.
 */
export function correctKept(k: Kept, c: Correction): Kept {
  const known = { quantity: k.quantity ?? null, unit: k.unit ?? null }
  const amount = c.amount ?? k.fix?.amount ?? known
  const was = k.fix?.value !== undefined ? (k.fix.estimate ?? null) : k.value
  let estimate = was
  if (c.amount) {
    const scaled = was !== null && known.quantity && amount.quantity !== null && sameUnit(known.unit, amount.unit) ? (was * amount.quantity) / known.quantity : null
    estimate = scaled ?? (k.price !== undefined ? worth(amount.quantity, amount.unit, { price: k.price, size: k.size ?? null }) : null) ?? was
    if (estimate !== null) estimate = estimate > 0 ? Math.min(estimate, MAX_VALUE) : null
  }
  const fix: Fix = { ...k.fix }
  if (c.amount) fix.amount = c.amount
  if (c.value === null) delete fix.value
  else if (c.value !== undefined) fix.value = c.value
  if (fix.value !== undefined && estimate !== null) fix.estimate = estimate
  else delete fix.estimate
  const next: Kept = { ...k, as: c.as ?? k.as, quantity: amount.quantity, unit: amount.unit, value: fix.value ?? estimate }
  if (fix.amount || fix.value !== undefined) next.fix = fix
  else delete next.fix
  return next
}

/** Saves a correction in this phone's history; the database's part (used up or thrown out) is done before. */
export function saveCorrection(householdId: string, id: string, c: Correction): Ledger {
  const key = `money:${householdId}`
  const ledger = readCache<Ledger>(key) ?? {}
  if (!ledger[id]) return ledger
  const next = { ...ledger, [id]: correctKept(ledger[id], c) }
  writeCache(key, next)
  return next
}

/** This phone's history, with what the database has now (null: can't be read). */
export function keptLedger(householdId: string, removed: RemovedFood[] | null, now = new Date()): Ledger {
  const key = `money:${householdId}`
  let ledger = readCache<Ledger>(key) ?? {}
  if (removed) {
    ledger = updateLedger(ledger, removed, (r) => priceFood(householdId, r, now.getTime()), now)
    writeCache(key, ledger)
  }
  return ledger
}

/** This month's estimate. `history`: the phone has something to list, even from earlier months. */
export function moneySaved(householdId: string, removed: RemovedFood[] | null, now = new Date()): MoneySaved & { history: boolean } {
  const ledger = keptLedger(householdId, removed, now)
  return { ...summarize(ledger, now), history: Object.keys(ledger).length > 0 }
}
