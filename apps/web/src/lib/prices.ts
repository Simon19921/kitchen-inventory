// M8: Price Check. Prices never go to the shared database (Spec rule): they stay on this phone.
// Every store has a price source behind one interface (Plan §7 step 3). No store allows its
// prices to be read automatically (docs/PRICES.md): each store has the prices typed on this
// phone, and, once a city is chosen, the chain prices GroceryPulse publishes (lib/grocerypulse.ts).
import { readCache, writeCache } from './cache'
import { normalizeFoodName } from './shelfLife'
import type { Banner, FlyerDeal, ShoppingItem, Store } from '../services/types'
import { onlinePrice, savedCity, type City } from './grocerypulse'
import { quebecDay } from './week'

export const GROCERYPULSE = 'https://grocerypulse.ca'

export type UnitPrice = { value: number; per: 'kg' | 'L' | 'unit' }

/** One product's price at one store (the plugin contract of Plan §7 step 3). */
export type PriceQuote = {
  name: string
  /** As typed or read: "4 L", "500 g", "6 x 355 mL". */
  size: string | null
  /** Canadian dollars. */
  price: number
  unitPrice: UnitPrice | null
  onSale: boolean
  /** 'manual' for a price typed on this phone; else the page it was read from. */
  source: 'manual' | string
  /** When it was typed or read (ISO). */
  at: string
  /** Where a price kept on this phone came from (typed, a receipt or a flyer). */
  from?: PriceFrom
  /** A flyer price's last day (yyyy-mm-dd, Québec), when the flyer says it. */
  until?: string | null
  /**
   * An estimate made on this phone (source 'estimate', lib/priceEstimates.ts): the reference
   * chain's online price, moved by how this store's own prices compare with that chain's.
   */
  estimate?: { reference: string; percent: number; foods: number }
}

export interface PriceSource {
  /** 'manual': prices typed by the user. 'online': GroceryPulse's chain prices, else typed ones. */
  readonly kind: 'manual' | 'online'
  /** The store's products for a shopping-list line, best match first. */
  findProducts(query: string): Promise<PriceQuote[]>
}

// ---- Prices typed on this phone ----------------------------------------------------------

export type PriceFrom = 'typed' | 'receipt' | 'flyer'
export type ManualPrice = {
  price: number
  size: string | null
  onSale: boolean
  at: string
  /** Missing on prices saved before 2026-12-20: typed. */
  from?: PriceFrom
  /** A flyer price's last day (yyyy-mm-dd): the price is dropped the day after. */
  until?: string | null
  /** A flyer price's first day, when the flyer says it: it counts for nothing before. */
  startsOn?: string | null
  /** A flyer price keeps what it replaced: in effect before it starts and again once it ends. */
  prior?: ManualPrice
}
/** By store id, then by item name key. */
type PriceBook = Record<string, Record<string, ManualPrice>>

const DAY = 86_400_000
/** A typed price is shown as possibly out of date after this many days… */
export const STALE_DAYS = 14
/** …and forgotten after this many. */
const KEEP_DAYS = 90

/** Prices are remembered by item name: "Milk 2%" and "milk 2 %" share one; "Lait" is another. */
export const itemKey = (name: string) => normalizeFoodName(name)
/** Prices saved before 2026-12-22 have "tomatoe" for tomatoes: now the same food as tomato. */
const currentKey = (key: string) => key.replace(/(\w{3}[^aeiou]o)e\b/g, '$1')

const bookKey = (householdId: string) => `prices:${householdId}`

function readBook(householdId: string, now = Date.now()): PriceBook {
  const book = readCache<PriceBook>(bookKey(householdId)) ?? {}
  const today = quebecDay(new Date(now))
  const fresh: PriceBook = {}
  for (const [store, items] of Object.entries(book)) {
    for (const [key, p] of Object.entries(items ?? {})) {
      const kept = prune(p, today, now)
      if (kept) (fresh[store] ??= {})[currentKey(key)] = kept
    }
  }
  return fresh
}

/** Drops ended flyers and forgotten prices; an ended flyer gives way to what it replaced. */
function prune(p: ManualPrice | undefined, today: string, now: number): ManualPrice | undefined {
  if (!p) return undefined
  const prior = prune(p.prior, today, now)
  if (typeof p.price !== 'number' || !(now - Date.parse(p.at) < KEEP_DAYS * DAY) || (p.until && p.until < today)) return prior
  const own = { ...p }
  delete own.prior
  return prior ? { ...own, prior } : own
}

const notStarted = (p: ManualPrice, today: string) => Boolean(p.startsOn && p.startsOn > today)

/** The price in effect today: a flyer that starts later is not yet one. */
const inEffect = (p: ManualPrice | undefined, today: string): ManualPrice | undefined => (p && notStarted(p, today) ? inEffect(p.prior, today) : p)

/** The price that isn't a flyer's, under any flyers. */
const regularOf = (p: ManualPrice | undefined): ManualPrice | undefined => (p?.from === 'flyer' ? regularOf(p.prior) : p)

/** What is kept once `price` (null: removed by hand) is saved over `old`. */
function replaced(old: ManualPrice | undefined, price: ManualPrice | null, today: string): ManualPrice | undefined {
  if (price?.from === 'flyer') {
    if (notStarted(price, today)) {
      // What runs now stays until the new flyer starts (next week's flyer, read early).
      let prior = old && (inEffect(old, today) === old || (old.until && old.until < price.startsOn!)) ? old : old?.prior
      // A flyer with no last day ends when the next one starts.
      if (prior?.from === 'flyer' && !prior.until) prior = { ...prior, until: quebecDay(new Date(Date.parse(`${price.startsOn}T12:00:00Z`) - DAY)) }
      return prior ? { ...price, prior } : price
    }
    // This week's flyer read after next week's: next week's stays on top.
    // The same when this week's is saved again, though the two overlap.
    if (old && notStarted(old, today) && price.until && (price.until < old.startsOn! || price.until === inEffect(old, today)?.until)) return { ...old, prior: replaced(old.prior, price, today) }
    const regular = regularOf(old)
    return regular ? { ...price, prior: regular } : price
  }
  // Typed or removed while a flyer waits to start: it changes the price in effect now.
  if (old && notStarted(old, today)) {
    const { prior, ...upcoming } = old
    const under = replaced(prior, price, today)
    return under ? { ...upcoming, prior: under } : upcoming
  }
  if (price) return price
  return old?.from === 'flyer' ? regularOf(old.prior) : undefined
}

/** The price in effect today for an item at a store, if any. */
export function manualPrice(householdId: string, storeId: string, itemName: string): ManualPrice | null {
  return inEffect(readBook(householdId)[storeId]?.[itemKey(itemName)], quebecDay(new Date())) ?? null
}

/** The first day of a flyer price kept for later, if there is one. */
export function upcomingFlyer(householdId: string, storeId: string, itemName: string): string | null {
  const p = readBook(householdId)[storeId]?.[itemKey(itemName)]
  return p && notStarted(p, quebecDay(new Date())) ? p.startsOn! : null
}

/**
 * Saves (or with null, forgets) the price of an item at a store, on this phone only. The price
 * also goes in the item's price history; forgetting it the day it was saved takes it out again
 * (a typo fixed), while older history stays.
 */
export function setManualPrice(
  householdId: string,
  storeId: string,
  itemName: string,
  price: (Omit<ManualPrice, 'at' | 'from'> & { from?: PriceFrom; at?: string }) | null,
  now = new Date(),
) {
  const book = readBook(householdId, now.getTime())
  const key = itemKey(itemName)
  if (!key) return
  let saved: ManualPrice | null = null
  if (price) {
    saved = { price: price.price, size: price.size, onSale: price.onSale, at: price.at ?? now.toISOString(), from: price.from ?? 'typed' }
    if (price.until) saved.until = price.until
    if (price.startsOn) saved.startsOn = price.startsOn
  }
  const today = quebecDay(now)
  const next = replaced(book[storeId]?.[key], saved, today)
  if (next) (book[storeId] ??= {})[key] = next
  else if (book[storeId]) delete book[storeId][key]
  writeCache(bookKey(householdId), book)
  // A flyer that hasn't started is not a price seen yet.
  if (saved && notStarted(saved, today)) return
  // A price of an earlier day saved again: only its size can be new.
  if (saved && quebecDay(new Date(saved.at)) !== today) return resizeHistory(householdId, storeId, key, saved, now)
  // Removing a flyer's price brings the regular one back, in today's history too if typed today.
  const back = saved ?? inEffect(next, today)
  recordHistory(householdId, storeId, key, back && quebecDay(new Date(back.at)) === today ? back : null, now)
}

// ---- Price history on this phone (A2, 2026-12-20) ----------------------------------------

/** One price seen for an item at a store: the usual price and the last one paid come from these. */
export type PricePoint = { price: number; size: string | null; onSale: boolean; at: string; from: PriceFrom }
type History = Record<string, Record<string, PricePoint[]>>

/** At most this many prices per item and store, for at most a year. */
export const HISTORY_MAX = 8
const HISTORY_DAYS = 365

const historyKey = (householdId: string) => `pricehist:${householdId}`

function readHistory(householdId: string, now = Date.now()): History {
  const raw = readCache<History>(historyKey(householdId)) ?? {}
  const kept: History = {}
  for (const [store, items] of Object.entries(raw)) {
    for (const [key, points] of Object.entries(items ?? {})) {
      const recent = (Array.isArray(points) ? points : []).filter((p) => typeof p?.price === 'number' && now - Date.parse(p.at) < HISTORY_DAYS * DAY)
      if (recent.length) (kept[store] ??= {})[currentKey(key)] = recent.slice(-HISTORY_MAX)
    }
  }
  return kept
}

function recordHistory(householdId: string, storeId: string, key: string, price: ManualPrice | null | undefined, now: Date) {
  const history = readHistory(householdId, now.getTime())
  const today = quebecDay(now)
  // One price per day: the day's last one counts.
  const points = (history[storeId]?.[key] ?? []).filter((p) => quebecDay(new Date(p.at)) !== today)
  if (price) points.push({ price: price.price, size: price.size, onSale: price.onSale, at: price.at, from: price.from ?? 'typed' })
  if (points.length) (history[storeId] ??= {})[key] = points.slice(-HISTORY_MAX)
  else if (history[storeId]) delete history[storeId][key]
  writeCache(historyKey(householdId), history)
}

function resizeHistory(householdId: string, storeId: string, key: string, price: ManualPrice, now: Date) {
  const history = readHistory(householdId, now.getTime())
  const point = history[storeId]?.[key]?.find((p) => p.at === price.at)
  if (!point) return
  point.size = price.size
  writeCache(historyKey(householdId), history)
}

/** The prices kept for an item at a store, oldest first. */
export function priceHistory(householdId: string, storeId: string, itemName: string, now = Date.now()): PricePoint[] {
  return readHistory(householdId, now)[storeId]?.[itemKey(itemName)] ?? []
}

/**
 * The latest regular price kept for each food at a store (typed or from a receipt, not on sale,
 * not from a flyer), newest first: what the store's prices are compared on (lib/priceEstimates.ts).
 */
export function regularPrices(householdId: string, storeId: string, now = Date.now()): (PricePoint & { key: string })[] {
  const byKey = readHistory(householdId, now)[storeId] ?? {}
  return Object.entries(byKey)
    .flatMap(([key, points]) => {
      const last = [...points].reverse().find((p) => !p.onSale && p.from !== 'flyer')
      return last ? [{ ...last, key }] : []
    })
    .sort((a, b) => b.at.localeCompare(a.at))
}

/** The last price kept for a food at any store (typed or from a receipt; a flyer's price wasn't paid). */
export function lastPrice(householdId: string, itemName: string, now = Date.now()): PricePoint | null {
  const key = itemKey(itemName)
  if (!key) return null
  const points = Object.values(readHistory(householdId, now)).flatMap((byItem) => (byItem[key] ?? []).filter((p) => p.from !== 'flyer'))
  return points.reduce<PricePoint | null>((last, p) => (!last || p.at > last.at ? p : last), null)
}

export type PriceInsight = {
  /** The middle regular price of the same size, from at least two days. */
  usual: number | null
  /** How much less than usual the price is, in %, when it is at least 10% less. */
  below: number | null
  /** The last price paid (from a receipt), unless it is the price shown. */
  paid: { price: number; at: string } | null
}

/** What the history says about a price: its usual price, the saving, the last price paid. */
export function priceInsight(points: PricePoint[], quote: Pick<PriceQuote, 'price' | 'size' | 'at'>): PriceInsight {
  const sameSize = (p: PricePoint) => (p.size ?? '').toLowerCase().replace(/\s+/g, '') === (quote.size ?? '').toLowerCase().replace(/\s+/g, '')
  const regular = points.filter((p) => !p.onSale && sameSize(p)).map((p) => p.price).sort((a, b) => a - b)
  const usual = regular.length >= 2 ? (regular.length % 2 ? regular[(regular.length - 1) / 2] : (regular[regular.length / 2 - 1] + regular[regular.length / 2]) / 2) : null
  const pct = usual ? Math.round((1 - quote.price / usual) * 100) : 0
  const receipt = [...points].reverse().find((p) => p.from === 'receipt')
  return {
    usual,
    below: usual && pct >= 10 ? pct : null,
    paid: receipt && receipt.at !== quote.at ? { price: receipt.price, at: receipt.at } : null,
  }
}

export function manualSource(householdId: string, storeId: string): PriceSource {
  return {
    kind: 'manual',
    async findProducts(query) {
      const p = manualPrice(householdId, storeId, query)
      return p
        ? [{ name: query, size: p.size, price: p.price, unitPrice: unitPrice(p.price, p.size), onSale: p.onSale, source: 'manual', at: p.at, from: p.from ?? 'typed', until: p.until ?? null }]
        : []
    },
  }
}

/**
 * Online prices for the chains GroceryPulse tracks (docs/PRICES.md), once a city is chosen on
 * this phone. A price typed on this phone wins: it is the person's own store and size.
 */
export function onlineSource(householdId: string, storeId: string, banner: Banner, city: City, fetcher?: typeof fetch): PriceSource {
  const manual = manualSource(householdId, storeId)
  return {
    kind: 'online',
    async findProducts(query) {
      const typed = await manual.findProducts(query)
      // A sale that may be over gives way to an online price, if there is one.
      if (typed.length && !saleExpired(typed[0], Date.now())) return typed
      const p = await onlinePrice(city, banner, query, fetcher)
      return p ? [{ name: query, size: p.size, price: p.price, unitPrice: unitPrice(p.price, p.size), onSale: p.onSale, source: p.url ?? GROCERYPULSE, at: p.at }] : typed
    },
  }
}

/** The price source for a store: online where GroceryPulse has the chain and a city is chosen. */
export function priceSource(householdId: string, store: Pick<Store, 'id' | 'banner'>): PriceSource {
  const city = savedCity()
  // Every chain asks GroceryPulse: Metro and Super C show up by themselves the day it includes them.
  return city ? onlineSource(householdId, store.id, store.banner, city) : manualSource(householdId, store.id)
}

/** Asks every store at once; a store that fails or takes over 8 s gives no prices, the others still do. */
export async function quotesFor(householdId: string, stores: Store[], items: ShoppingItem[], timeoutMs = 8000, sourceFor = priceSource): Promise<Quotes> {
  const quotes: Quotes = new Map()
  await Promise.allSettled(
    stores.map(async (store) => {
      const source = sourceFor(householdId, store)
      let timer: ReturnType<typeof setTimeout> | undefined
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs)
      })
      try {
        const found = await Promise.race([Promise.all(items.map(async (i) => [i.id, (await source.findProducts(i.name))[0] ?? null] as const)), timeout])
        quotes.set(store.id, new Map(found))
      } finally {
        clearTimeout(timer)
      }
    }),
  )
  return quotes
}

// ---- Reading prices and sizes ------------------------------------------------------------

/** "3,99", "3.99", "$3.99", "3,99 $" → 3.99; null when not a price (0 < price ≤ 1000). */
export function parsePrice(text: string): number | null {
  const t = text.replace(/\s|\$/g, '').replace(',', '.')
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return null
  const n = Number(t)
  return n > 0 && n <= 1000 ? n : null
}

const UNITS: Record<string, { per: UnitPrice['per']; factor: number }> = {
  kg: { per: 'kg', factor: 1 },
  g: { per: 'kg', factor: 0.001 },
  lb: { per: 'kg', factor: 0.453592 },
  l: { per: 'L', factor: 1 },
  ml: { per: 'L', factor: 0.001 },
  // Spelled out, as people type them (English and Québec French, 2026-12-20).
  kilo: { per: 'kg', factor: 1 },
  kilos: { per: 'kg', factor: 1 },
  gr: { per: 'kg', factor: 0.001 },
  gram: { per: 'kg', factor: 0.001 },
  grams: { per: 'kg', factor: 0.001 },
  gramme: { per: 'kg', factor: 0.001 },
  grammes: { per: 'kg', factor: 0.001 },
  lbs: { per: 'kg', factor: 0.453592 },
  livre: { per: 'kg', factor: 0.453592 },
  livres: { per: 'kg', factor: 0.453592 },
  pound: { per: 'kg', factor: 0.453592 },
  pounds: { per: 'kg', factor: 0.453592 },
  litre: { per: 'L', factor: 1 },
  litres: { per: 'L', factor: 1 },
  liter: { per: 'L', factor: 1 },
  liters: { per: 'L', factor: 1 },
  un: { per: 'unit', factor: 1 },
  unit: { per: 'unit', factor: 1 },
  units: { per: 'unit', factor: 1 },
  unite: { per: 'unit', factor: 1 },
  unites: { per: 'unit', factor: 1 },
}

/** A size like "4 L", "500 g", "6 x 355 mL" or "12", in kg, litres or units. */
export function readSize(size: string | null): { amount: number; per: UnitPrice['per'] } | null {
  if (!size) return null
  const m = size
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .match(/^(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*([a-z]*)\.?$/)
  if (!m) return null
  const unit = UNITS[m[3] || 'un']
  const amount = Number(m[1] ?? 1) * Number(m[2].replace(',', '.')) * (unit?.factor ?? 0)
  return unit && amount > 0 ? { amount, per: unit.per } : null
}

/** The price per kg, per litre or per unit, when the size can be read. */
export function unitPrice(price: number, size: string | null): UnitPrice | null {
  const s = readSize(size)
  return s && { value: price / s.amount, per: s.per }
}

/** For each list line, the place of its cheapest deal: by the kg, litre or unit when every deal
 *  for that line can be compared that way, else by the price shown. */
export function cheapestDeals(deals: FlyerDeal[]): number[] {
  return [...new Set(deals.flatMap((d) => d.listItem ?? []))].map((line) => {
    const mine = deals.flatMap((d, i) => (d.listItem === line ? [{ i, price: d.price, unit: unitPrice(d.price, d.per === 'kg' ? '1 kg' : d.size) }] : []))
    const same = mine.every((m) => m.unit && m.unit.per === mine[0].unit?.per)
    return mine.reduce((a, b) => ((same ? b.unit!.value < a.unit!.value : b.price < a.price) ? b : a)).i
  })
}

// ---- Comparing ---------------------------------------------------------------------------

/** By store id, then by shopping item id: the store's price for that line (null: none). */
export type Quotes = Map<string, Map<string, PriceQuote | null>>

export type StoreTotal = { store: Store; total: number; priced: number; missing: number }
export type Comparison = {
  /** For each item, the stores with its lowest price (several on a tie). */
  best: Map<string, string[]>
  /**
   * For an item whose prices all have a size that compares (all per kg, all per litre or all
   * each), the stores with the lowest price per kg, litre or unit, when they are not the stores
   * with the lowest price: a bigger format can cost more and still be the better buy.
   */
  bestValue: Map<string, { stores: string[]; per: UnitPrice['per'] }>
  totals: StoreTotal[]
  /** The cheapest store that has a price for every item; null when none has. */
  cheapestStore: StoreTotal | null
  /** Buying each item where it is cheapest (only items with a price somewhere). */
  split: { total: number; priced: number }
  /** How much splitting saves against the cheapest single store, when both cover every item. */
  saving: number | null
}

const cents = (n: number) => Math.round(n * 100)

export function compare(items: ShoppingItem[], stores: Store[], quotes: Quotes, now = Date.now()): Comparison {
  // A sale that may be over is still shown at its store, but competes with nothing.
  const current = (storeId: string, itemId: string) => {
    const q = quotes.get(storeId)?.get(itemId)
    return q && !saleExpired(q, now) ? q : null
  }
  const price = (storeId: string, itemId: string) => current(storeId, itemId)?.price ?? null
  const best = new Map<string, string[]>()
  const bestValue: Comparison['bestValue'] = new Map()
  let split = 0
  let splitPriced = 0
  for (const item of items) {
    const prices = stores.map((s) => [s.id, price(s.id, item.id)] as const).filter((p): p is readonly [string, number] => p[1] !== null)
    if (prices.length === 0) continue
    const low = Math.min(...prices.map((p) => cents(p[1])))
    const lowest = prices.filter((p) => cents(p[1]) === low).map((p) => p[0])
    best.set(item.id, lowest)
    split += low
    splitPriced++
    const value = bestByUnit(stores.map((s) => [s.id, current(s.id, item.id)?.unitPrice ?? null] as const), prices.length)
    if (value && value.stores.join() !== lowest.join()) bestValue.set(item.id, value)
  }
  const totals = stores.map((store) => {
    const found = items.map((i) => price(store.id, i.id)).filter((p): p is number => p !== null)
    return { store, total: found.reduce((a, p) => a + cents(p), 0) / 100, priced: found.length, missing: items.length - found.length }
  })
  const complete = totals.filter((t) => items.length > 0 && t.missing === 0).sort((a, b) => a.total - b.total)
  const cheapestStore = complete[0] ?? null
  const splitTotal = split / 100
  const saving = cheapestStore && splitPriced === items.length ? (cents(cheapestStore.total) - split) / 100 : null
  return { best, bestValue, totals, cheapestStore, split: { total: splitTotal, priced: splitPriced }, saving }
}

/** The stores with the lowest price per kg, litre or unit, when every priced store has a size of one kind. */
function bestByUnit(units: (readonly [string, UnitPrice | null])[], priced: number): { stores: string[]; per: UnitPrice['per'] } | null {
  const known = units.filter((u): u is readonly [string, UnitPrice] => u[1] !== null)
  if (known.length < 2 || known.length !== priced || known.some((u) => u[1].per !== known[0][1].per)) return null
  const tenths = (v: number) => Math.round(v * 1000) // to a tenth of a cent
  const low = Math.min(...known.map((u) => tenths(u[1].value)))
  return { stores: known.filter((u) => tenths(u[1].value) === low).map((u) => u[0]), per: known[0][1].per }
}

/** `estimate`: not a price seen at the store: GroceryPulse's city-level chain price, or (`derived`) the app's estimate. */
export type Stop = { store: Store; items: { item: ShoppingItem; price: number; estimate: boolean; derived: boolean }[]; total: number }

/**
 * Where to buy each item to pay the least: each item at a store with its lowest price. On a tie,
 * at the store that is cheapest for the most items, so there are fewer stops. Stores keep the
 * household's order; items with no price anywhere are listed apart.
 */
export function buyingPlan(items: ShoppingItem[], stores: Store[], quotes: Quotes, best: Comparison['best']): { stops: Stop[]; unpriced: ShoppingItem[] } {
  const wins = new Map<string, number>()
  for (const ids of best.values()) for (const id of ids) wins.set(id, (wins.get(id) ?? 0) + 1)
  const byStore = new Map<string, Stop['items']>()
  const unpriced: ShoppingItem[] = []
  for (const item of items) {
    const ids = best.get(item.id)
    if (!ids?.length) {
      unpriced.push(item)
      continue
    }
    const at = ids.reduce((a, b) => ((wins.get(b) ?? 0) > (wins.get(a) ?? 0) ? b : a))
    const quote = quotes.get(at)?.get(item.id)
    byStore.set(at, [...(byStore.get(at) ?? []), { item, price: quote?.price ?? 0, estimate: Boolean(quote && quote.source !== 'manual'), derived: Boolean(quote?.estimate) }])
  }
  const stops = stores
    .filter((s) => byStore.has(s.id))
    .map((store) => {
      const list = byStore.get(store.id)!
      return { store, items: list, total: list.reduce((a, l) => a + cents(l.price), 0) / 100 }
    })
  return { stops, unpriced }
}

/** A sale price comes from a weekly flyer: after this many days the sale may be over. */
export const SALE_DAYS = 7

/** True when a typed price is old enough to check again (a sale price sooner). */
export const isStale = (at: string, now = Date.now(), onSale = false) => now - Date.parse(at) > (onSale ? SALE_DAYS : STALE_DAYS) * DAY

/** True when a quote's typed price is old enough to check again. */
export const quoteStale = (quote: Pick<PriceQuote, 'at' | 'onSale' | 'until'>, now = Date.now()) =>
  // A flyer price with its last day is good until then (it is dropped after).
  quote.until ? false : isStale(quote.at, now, quote.onSale)

/** A sale typed on this phone with no last day, old enough that it may be over: not compared. */
const saleExpired = (quote: PriceQuote, now: number) => quote.source === 'manual' && quote.onSale && quoteStale(quote, now)
