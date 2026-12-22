// Estimated prices for a store GroceryPulse doesn't follow (owner request 2026-12-21). GroceryPulse
// has no Metro or Super C prices in any of its cities (checked 2026-12-21), so they can't come from
// another city. Instead, this store's own regular prices on this phone (typed or from receipts) are
// compared with a followed chain's online prices for the same foods. When those comparisons agree,
// a missing price is that chain's online price moved by the same percentage, and is shown as an
// estimate. Everything stays on this phone; only GroceryPulse's usual product requests are made.
import { onlinePrice, type City } from './grocerypulse'
import { regularPrices, unitPrice, type PriceQuote, type Quotes } from './prices'
import type { ShoppingItem, Store } from '../services/types'

/** At least this many foods compared, agreeing within AGREE of their middle ratio. */
export const MIN_FOODS = 3
const AGREE = 0.2
/** Most of the foods compared must agree, or the store's prices don't follow the chain's. */
const AGREE_SHARE = 0.6
/** The most recent foods compared per store (each is one GroceryPulse product, asked once a day). */
const MAX_FOODS = 12
/** Own prices older than this are not compared. */
const OWN_DAYS = 180

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * How a store's prices compare with a chain's, from one ratio per food (store ÷ chain): the
 * middle ratio of the foods that agree with each other, or null when too few foods agree.
 */
export function agreedRatio(ratios: number[]): { ratio: number; foods: number } | null {
  if (ratios.length < MIN_FOODS) return null
  const mid = median(ratios)
  const close = ratios.filter((r) => Math.abs(r / mid - 1) <= AGREE)
  if (close.length < MIN_FOODS || close.length < ratios.length * AGREE_SHARE) return null
  return { ratio: median(close), foods: close.length }
}

/** One food's ratio: by the kg, litre or unit when both sizes are known, else the prices as they are. */
function ratioOf(own: { price: number; size: string | null }, chain: { price: number; size: string }): number | null {
  if (own.size) {
    const a = unitPrice(own.price, own.size)
    const b = unitPrice(chain.price, chain.size)
    return a && b && a.per === b.per && b.value > 0 ? a.value / b.value : null
  }
  return chain.price > 0 ? own.price / chain.price : null
}

/**
 * Fills the missing prices of stores GroceryPulse doesn't follow with estimates, when a city is
 * chosen and the store's own prices agree with a followed chain's (the chain with the most foods
 * in agreement). Prices already there are kept as they are.
 */
export async function withEstimates(
  householdId: string,
  stores: Store[],
  items: ShoppingItem[],
  quotes: Quotes,
  city: City | null,
  fetcher: typeof fetch = fetch,
  now = Date.now(),
): Promise<Quotes> {
  if (!city) return quotes
  const online = (q: PriceQuote | null | undefined) => Boolean(q && q.source !== 'manual' && q.source !== 'estimate')
  // Chains GroceryPulse follows here: some online price on the list.
  const followed = stores.filter((s) => [...(quotes.get(s.id)?.values() ?? [])].some(online))
  const out: Quotes = new Map([...quotes].map(([id, m]) => [id, new Map(m)]))
  for (const store of stores) {
    if (followed.includes(store)) continue
    const missing = items.filter((i) => !quotes.get(store.id)?.get(i.id))
    if (!missing.length) continue
    const own = regularPrices(householdId, store.id, now)
      .filter((p) => now - Date.parse(p.at) < OWN_DAYS * 86_400_000)
      .slice(0, MAX_FOODS)
    if (own.length < MIN_FOODS) continue
    let best: { chain: Store; ratio: number; foods: number } | null = null
    for (const chain of followed) {
      const ratios = (
        await Promise.all(
          own.map(async (p) => {
            const c = await onlinePrice(city, chain.banner, p.key, fetcher).catch(() => null)
            return c && !c.onSale ? ratioOf(p, c) : null
          }),
        )
      ).filter((r): r is number => r !== null)
      const agreed = agreedRatio(ratios)
      if (agreed && (!best || agreed.foods > best.foods)) best = { chain, ...agreed }
    }
    if (!best) continue
    const at = new Date(now).toISOString()
    const prices = out.get(store.id) ?? new Map<string, PriceQuote | null>()
    out.set(store.id, prices)
    // Asked together, like the foods above: one that doesn't answer (5 s) doesn't hold up the others.
    const { chain } = best
    const found = await Promise.all(missing.map((item) => onlinePrice(city, chain.banner, item.name, fetcher).catch(() => null)))
    for (const [n, item] of missing.entries()) {
      const c = found[n]
      if (!c || c.onSale) continue
      const price = Math.round(c.price * best.ratio * 100) / 100
      prices.set(item.id, {
        name: item.name,
        size: c.size,
        price,
        unitPrice: unitPrice(price, c.size),
        onSale: false,
        source: 'estimate',
        at,
        estimate: { reference: best.chain.name, percent: Math.round((best.ratio - 1) * 100), foods: best.foods },
      })
    }
  }
  return out
}
