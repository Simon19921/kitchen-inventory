// M8: Price Check. Prices never go to the shared database (Spec rule): they stay on this phone.
// Every store has a price source behind one interface (Plan §7 step 3). No store allows its
// prices to be read automatically (docs/PRICES.md): each store has the prices typed on this
// phone, and, once a city is chosen, the chain prices GroceryPulse publishes (lib/grocerypulse.ts).
import { readCache, writeCache } from './cache'
import { normalizeFoodName } from './shelfLife'
import type { Banner, ShoppingItem, Store } from '../services/types'
import { onlinePrice, savedCity, type City } from './grocerypulse'

export const GROCERYPULSE = 'https://grocerypulse.ca'
const ONLINE_BANNERS: Banner[] = ['metro', 'superc', 'maxi', 'iga']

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
}

export interface PriceSource {
  /** 'manual': prices typed by the user. 'online': GroceryPulse's chain prices, else typed ones. */
  readonly kind: 'manual' | 'online'
  /** The store's products for a shopping-list line, best match first. */
  findProducts(query: string): Promise<PriceQuote[]>
}

// ---- Prices typed on this phone ----------------------------------------------------------

export type ManualPrice = { price: number; size: string | null; onSale: boolean; at: string }
/** By store id, then by item name key. */
type PriceBook = Record<string, Record<string, ManualPrice>>

const DAY = 86_400_000
/** A typed price is shown as possibly out of date after this many days… */
export const STALE_DAYS = 14
/** …and forgotten after this many. */
const KEEP_DAYS = 90

/** Prices are remembered by item name: "Milk 2%" and "milk 2 %" share one; "Lait" is another. */
export const itemKey = (name: string) => normalizeFoodName(name)

const bookKey = (householdId: string) => `prices:${householdId}`

function readBook(householdId: string, now = Date.now()): PriceBook {
  const book = readCache<PriceBook>(bookKey(householdId)) ?? {}
  const fresh: PriceBook = {}
  for (const [store, items] of Object.entries(book)) {
    for (const [key, p] of Object.entries(items ?? {})) {
      if (typeof p?.price !== 'number' || !(now - Date.parse(p.at) < KEEP_DAYS * DAY)) continue
      ;(fresh[store] ??= {})[key] = p
    }
  }
  return fresh
}

/** The price typed for an item at a store, if any. */
export function manualPrice(householdId: string, storeId: string, itemName: string): ManualPrice | null {
  return readBook(householdId)[storeId]?.[itemKey(itemName)] ?? null
}

/** Saves (or with null, forgets) the price of an item at a store, on this phone only. */
export function setManualPrice(householdId: string, storeId: string, itemName: string, price: Omit<ManualPrice, 'at'> | null, now = new Date()) {
  const book = readBook(householdId, now.getTime())
  const key = itemKey(itemName)
  if (!key) return
  if (price) (book[storeId] ??= {})[key] = { ...price, at: now.toISOString() }
  else if (book[storeId]) delete book[storeId][key]
  writeCache(bookKey(householdId), book)
}

export function manualSource(householdId: string, storeId: string): PriceSource {
  return {
    kind: 'manual',
    async findProducts(query) {
      const p = manualPrice(householdId, storeId, query)
      return p ? [{ name: query, size: p.size, price: p.price, unitPrice: unitPrice(p.price, p.size), onSale: p.onSale, source: 'manual', at: p.at }] : []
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
      if (typed.length) return typed
      const p = await onlinePrice(city, banner, query, fetcher)
      return p ? [{ name: query, size: p.size, price: p.price, unitPrice: unitPrice(p.price, p.size), onSale: p.onSale, source: p.url ?? GROCERYPULSE, at: p.at }] : []
    },
  }
}

/** The price source for a store: online where GroceryPulse has the chain and a city is chosen. */
export function priceSource(householdId: string, store: Pick<Store, 'id' | 'banner'>): PriceSource {
  const city = savedCity()
  return city && ONLINE_BANNERS.includes(store.banner) ? onlineSource(householdId, store.id, store.banner, city) : manualSource(householdId, store.id)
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
  un: { per: 'unit', factor: 1 },
  unit: { per: 'unit', factor: 1 },
  units: { per: 'unit', factor: 1 },
  unite: { per: 'unit', factor: 1 },
  unites: { per: 'unit', factor: 1 },
}

/** The price per kg, per litre or per unit from a size like "4 L", "500 g", "6 x 355 mL" or "12". */
export function unitPrice(price: number, size: string | null): UnitPrice | null {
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
  if (!unit || !(amount > 0)) return null
  return { value: price / amount, per: unit.per }
}

// ---- Comparing ---------------------------------------------------------------------------

/** By store id, then by shopping item id: the store's price for that line (null: none). */
export type Quotes = Map<string, Map<string, PriceQuote | null>>

export type StoreTotal = { store: Store; total: number; priced: number; missing: number }
export type Comparison = {
  /** For each item, the stores with its lowest price (several on a tie). */
  best: Map<string, string[]>
  totals: StoreTotal[]
  /** The cheapest store that has a price for every item; null when none has. */
  cheapestStore: StoreTotal | null
  /** Buying each item where it is cheapest (only items with a price somewhere). */
  split: { total: number; priced: number }
  /** How much splitting saves against the cheapest single store, when both cover every item. */
  saving: number | null
}

const cents = (n: number) => Math.round(n * 100)

export function compare(items: ShoppingItem[], stores: Store[], quotes: Quotes): Comparison {
  const price = (storeId: string, itemId: string) => quotes.get(storeId)?.get(itemId)?.price ?? null
  const best = new Map<string, string[]>()
  let split = 0
  let splitPriced = 0
  for (const item of items) {
    const prices = stores.map((s) => [s.id, price(s.id, item.id)] as const).filter((p): p is readonly [string, number] => p[1] !== null)
    if (prices.length === 0) continue
    const low = Math.min(...prices.map((p) => cents(p[1])))
    best.set(
      item.id,
      prices.filter((p) => cents(p[1]) === low).map((p) => p[0]),
    )
    split += low
    splitPriced++
  }
  const totals = stores.map((store) => {
    const found = items.map((i) => price(store.id, i.id)).filter((p): p is number => p !== null)
    return { store, total: found.reduce((a, p) => a + cents(p), 0) / 100, priced: found.length, missing: items.length - found.length }
  })
  const complete = totals.filter((t) => items.length > 0 && t.missing === 0).sort((a, b) => a.total - b.total)
  const cheapestStore = complete[0] ?? null
  const splitTotal = split / 100
  const saving = cheapestStore && splitPriced === items.length ? (cents(cheapestStore.total) - split) / 100 : null
  return { best, totals, cheapestStore, split: { total: splitTotal, priced: splitPriced }, saving }
}

/** True when a typed price is old enough to check again. */
export const isStale = (at: string, now = Date.now()) => now - Date.parse(at) > STALE_DAYS * DAY
