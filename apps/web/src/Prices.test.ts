import { beforeEach, describe, expect, it, vi } from 'vitest'
import { agreedRatio } from './lib/priceEstimates'
import { buyingPlan, compare, HISTORY_MAX, isStale, manualPrice, manualSource, parsePrice, priceHistory, priceInsight, priceSource, quoteStale, quotesFor, setManualPrice, unitPrice, type PricePoint, type PriceQuote, type Quotes } from './lib/prices'
import type { ShoppingItem, Store } from './services/types'

beforeEach(() => localStorage.clear())

const store = (id: string, banner: Store['banner'] = 'metro'): Store => ({ id, banner, name: id, website: null })
const item = (id: string, name = id): ShoppingItem => ({ id, name, quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:00Z' })
const q = (price: number): PriceQuote => ({ name: 'x', size: null, price, unitPrice: null, onSale: false, source: 'manual', at: '2026-12-18T00:00:00Z' })
const quotes = (table: Record<string, Record<string, number | null>>): Quotes =>
  new Map(Object.entries(table).map(([s, items]) => [s, new Map(Object.entries(items).map(([i, p]) => [i, p === null ? null : q(p)]))]))

describe('reading prices and sizes', () => {
  it('reads prices written the English or French way', () => {
    expect(parsePrice('3.99')).toBe(3.99)
    expect(parsePrice('3,99 $')).toBe(3.99)
    expect(parsePrice('$12')).toBe(12)
    for (const bad of ['', 'abc', '0', '-2', '3.999', '1001', '1e3']) expect(parsePrice(bad), bad).toBeNull()
  })

  it('works out the price per kg, per litre or per unit from the size', () => {
    expect(unitPrice(6.49, '4 L')).toEqual({ value: 6.49 / 4, per: 'L' })
    expect(unitPrice(2.5, '500 g')).toEqual({ value: 5, per: 'kg' })
    expect(unitPrice(5.99, '6 x 355 mL')?.value).toBeCloseTo(5.99 / 2.13)
    expect(unitPrice(3, '12')).toEqual({ value: 0.25, per: 'unit' })
    expect(unitPrice(3, '1,5 kg')).toEqual({ value: 2, per: 'kg' })
    expect(unitPrice(3, '2 unités')).toEqual({ value: 1.5, per: 'unit' })
    // Spelled-out units, as people type them.
    expect(unitPrice(4, '2 litres')).toEqual({ value: 2, per: 'L' })
    expect(unitPrice(5, '500 gr')).toEqual({ value: 10, per: 'kg' })
    expect(unitPrice(3, '1 kilo')).toEqual({ value: 3, per: 'kg' })
    expect(unitPrice(4.536, '2 livres')?.value).toBeCloseTo(5)
    expect(unitPrice(4.536, '2 lbs')?.value).toBeCloseTo(5)
    for (const bad of [null, '', 'big bag', '0 g', '3 cups']) expect(unitPrice(3, bad), String(bad)).toBeNull()
  })
})

describe('price history on this phone', () => {
  const D = (iso: string) => new Date(iso)
  const regular = (price: number, at: string, from: PricePoint['from'] = 'typed'): PricePoint => ({ price, size: null, onSale: false, at, from })

  it('keeps one price per day, the last 8, for a year; a same-day removal takes it out', () => {
    setManualPrice('h1', 's', 'Eggs', { price: 4.29, size: null, onSale: false }, D('2026-12-01T15:00:00Z'))
    setManualPrice('h1', 's', 'Eggs', { price: 4.49, size: null, onSale: false }, D('2026-12-08T15:00:00Z'))
    // Corrected the same day: only the last one stays.
    setManualPrice('h1', 's', 'Eggs', { price: 4.59, size: null, onSale: false }, D('2026-12-08T16:00:00Z'))
    expect(priceHistory('h1', 's', 'eggs', Date.parse('2026-12-09T00:00:00Z')).map((p) => p.price)).toEqual([4.29, 4.59])
    // Removed the same day (a mistake): out of the history; older prices stay.
    setManualPrice('h1', 's', 'Eggs', null, D('2026-12-08T17:00:00Z'))
    expect(priceHistory('h1', 's', 'Eggs', Date.parse('2026-12-09T00:00:00Z')).map((p) => p.price)).toEqual([4.29])

    for (let i = 0; i < 12; i++) setManualPrice('h1', 's', 'Milk', { price: 5 + i / 100, size: '4 L', onSale: false }, D(`2027-01-${String(i + 1).padStart(2, '0')}T15:00:00Z`))
    const milk = priceHistory('h1', 's', 'Milk', Date.parse('2027-01-20T00:00:00Z'))
    expect(milk).toHaveLength(HISTORY_MAX)
    expect(milk[0].price).toBe(5.04)
    expect(priceHistory('h1', 's', 'Milk', Date.parse('2028-02-01T00:00:00Z'))).toEqual([])
  })

  it('the days are Québec days: 22:00 and 23:30 the same evening are one day', () => {
    setManualPrice('h1', 's', 'Eggs', { price: 4, size: null, onSale: false }, D('2026-12-09T03:00:00Z')) // 22:00 on the 8th
    setManualPrice('h1', 's', 'Eggs', { price: 5, size: null, onSale: false }, D('2026-12-09T04:30:00Z')) // 23:30 on the 8th
    expect(priceHistory('h1', 's', 'Eggs', Date.parse('2026-12-10T00:00:00Z')).map((p) => p.price)).toEqual([5])
  })

  it('the usual price is the middle regular price of the same size, from 2 days or more', () => {
    const q = { price: 3.49, size: null, at: '2026-12-20T15:00:00Z' }
    expect(priceInsight([regular(4.49, '2026-11-01T00:00:00Z')], q).usual).toBeNull()
    const points = [regular(4.49, '2026-11-01'), regular(4.29, '2026-11-08'), regular(4.99, '2026-11-15'), { ...regular(2.99, '2026-11-22'), onSale: true }, { ...regular(9.99, '2026-11-29'), size: '1 dozen' }]
    expect(priceInsight(points, q)).toEqual({ usual: 4.49, below: 22, paid: null })
    // Less than 10% under: no saving shown.
    expect(priceInsight(points, { ...q, price: 4.19 }).below).toBeNull()
    expect(priceInsight([regular(4, 'a'), regular(5, 'b')], q).usual).toBe(4.5)
  })

  it('the last price paid comes from a receipt, unless it is the price shown', () => {
    const points = [regular(4.29, '2026-12-01T15:00:00Z', 'receipt'), regular(4.49, '2026-12-08T15:00:00Z')]
    expect(priceInsight(points, { price: 4.49, size: null, at: '2026-12-08T15:00:00Z' }).paid).toEqual({ price: 4.29, at: '2026-12-01T15:00:00Z' })
    expect(priceInsight(points, { price: 4.29, size: null, at: '2026-12-01T15:00:00Z' }).paid).toBeNull()
  })

  it('a flyer price lasts until its last day, then goes', async () => {
    setManualPrice('h1', 's', 'Butter', { price: 4.44, size: '454 g', onSale: true, from: 'flyer', until: '2026-12-24' }, D('2026-12-18T15:00:00Z'))
    vi.useFakeTimers({ now: Date.parse('2026-12-18T15:00:00Z'), toFake: ['Date'] })
    try {
      const [quote] = await manualSource('h1', 's').findProducts('Butter')
      expect(quote).toMatchObject({ from: 'flyer', until: '2026-12-24', onSale: true })
      // A sale price is usually checked after 7 days, but the flyer said until when.
      expect(quoteStale(quote, Date.parse('2026-12-24T20:00:00Z'))).toBe(false)
      vi.setSystemTime(Date.parse('2026-12-24T20:00:00Z'))
      expect(manualPrice('h1', 's', 'Butter')).not.toBeNull()
      // 9 p.m. on its last day in Québec, already the 25th in UTC.
      vi.setSystemTime(Date.parse('2026-12-25T02:00:00Z'))
      expect(manualPrice('h1', 's', 'Butter')).not.toBeNull()
      vi.setSystemTime(Date.parse('2026-12-25T15:00:00Z'))
      expect(manualPrice('h1', 's', 'Butter')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('prices typed on this phone', () => {
  it('are kept per store and per item name, and can be removed', async () => {
    setManualPrice('h1', 'metro', 'Milk 2%', { price: 6.49, size: '4 L', onSale: true })
    expect(manualPrice('h1', 'metro', 'milk 2 %')).toMatchObject({ price: 6.49, size: '4 L', onSale: true })
    expect(manualPrice('h1', 'maxi', 'Milk 2%')).toBeNull()
    expect(manualPrice('h2', 'metro', 'Milk 2%')).toBeNull()

    const found = await priceSource('h1', { id: 'metro', banner: 'metro' }).findProducts('Milk 2%')
    expect(found).toEqual([expect.objectContaining({ price: 6.49, unitPrice: { value: 6.49 / 4, per: 'L' }, onSale: true, source: 'manual' })])

    setManualPrice('h1', 'metro', 'Milk 2%', null)
    expect(manualPrice('h1', 'metro', 'Milk 2%')).toBeNull()
  })

  it('are marked old after 14 days and forgotten after 90', () => {
    const now = Date.parse('2026-12-18T12:00:00Z')
    setManualPrice('h1', 's', 'Eggs', { price: 4, size: null, onSale: false }, new Date(now - 100 * 86_400_000))
    expect(manualPrice('h1', 's', 'Eggs')).toBeNull()
    expect(isStale(new Date(now - 15 * 86_400_000).toISOString(), now)).toBe(true)
    expect(isStale(new Date(now - 13 * 86_400_000).toISOString(), now)).toBe(false)
    // A sale price is from the week's flyer.
    expect(isStale(new Date(now - 8 * 86_400_000).toISOString(), now, true)).toBe(true)
    expect(isStale(new Date(now - 6 * 86_400_000).toISOString(), now, true)).toBe(false)
  })

  it('a store that takes too long gives no prices; the others still do', async () => {
    const slow = { kind: 'online' as const, findProducts: () => new Promise<never>(() => {}) }
    setManualPrice('h1', 'a', 'Eggs', { price: 4, size: null, onSale: false })
    const got = await quotesFor('h1', [store('a'), store('b')], [item('e', 'Eggs')], 20, (h, s) => (s.id === 'b' ? slow : manualSource(h, s.id)))
    expect(got.get('a')?.get('e')?.price).toBe(4)
    expect(got.has('b')).toBe(false)
  })

  it('asks every store; one store failing leaves the others', async () => {
    setManualPrice('h1', 'a', 'Eggs', { price: 4, size: null, onSale: false })
    const got = await quotesFor('h1', [store('a'), store('b')], [item('e', 'Eggs'), item('m', 'Milk')])
    expect(got.get('a')?.get('e')?.price).toBe(4)
    expect(got.get('a')?.get('m')).toBeNull()
    expect(got.get('b')?.get('e')).toBeNull()
  })
})

describe('comparing', () => {
  const stores = [store('metro'), store('maxi'), store('iga')]
  const items = [item('milk'), item('eggs'), item('bread')]

  it('finds the best price per item, store totals, the cheapest single store and the saving from splitting', () => {
    const c = compare(items, stores, quotes({
      metro: { milk: 6.49, eggs: 4.99, bread: 3.5 },
      maxi: { milk: 5.99, eggs: 5.29, bread: 3.5 },
      iga: { milk: 6.99, eggs: null, bread: 2.99 },
    }))
    expect(c.best.get('milk')).toEqual(['maxi'])
    expect(c.best.get('bread')).toEqual(['iga'])
    expect(c.totals.map((t) => [t.store.id, t.total, t.missing])).toEqual([['metro', 14.98, 0], ['maxi', 14.78, 0], ['iga', 9.98, 1]])
    expect(c.cheapestStore?.store.id).toBe('maxi')
    expect(c.split).toEqual({ total: 5.99 + 4.99 + 2.99, priced: 3 })
    expect(c.saving).toBeCloseTo(14.78 - 13.97)
  })

  it('a typed sale with no last day, too old to trust, is not compared; old regular prices are', () => {
    const now = Date.parse('2026-12-20T12:00:00Z')
    const typed = (price: number, days: number, onSale: boolean, extra: Partial<PriceQuote> = {}): PriceQuote => ({
      ...q(price), at: new Date(now - days * 86_400_000).toISOString(), onSale, unitPrice: { value: price, per: 'kg' }, ...extra,
    })
    const compared = (a: PriceQuote) =>
      compare([item('e')], [store('a'), store('b')], new Map([['a', new Map([['e', a]])], ['b', new Map([['e', typed(5, 30, false)]])]]), now)

    const old = compared(typed(2, 8, true))
    expect(old.best.get('e')).toEqual(['b'])
    expect(old.bestValue.size).toBe(0)
    expect(old.totals.map((t) => [t.total, t.missing])).toEqual([[0, 1], [5, 0]])
    expect(old.cheapestStore?.store.id).toBe('b')
    expect(old.split).toEqual({ total: 5, priced: 1 })

    // Still counted: a recent sale, a sale with its last day, an online one.
    for (const kept of [typed(2, 6, true), typed(2, 8, true, { until: '2026-12-24' }), typed(2, 8, true, { source: 'https://x.ca' })])
      expect(compared(kept).best.get('e')).toEqual(['a'])
  })

  it('a tie shows every store with the lowest price', () => {
    const c = compare([item('bread')], stores, quotes({ metro: { bread: 3.5 }, maxi: { bread: 3.5 }, iga: { bread: 3.99 } }))
    expect(c.best.get('bread')).toEqual(['metro', 'maxi'])
  })

  it('with no store priced for every item there is no cheapest single store and no saving', () => {
    const c = compare(items, stores, quotes({ metro: { milk: 6.49 }, maxi: { eggs: 5 } }))
    expect(c.cheapestStore).toBeNull()
    expect(c.saving).toBeNull()
    expect(c.split).toEqual({ total: 11.49, priced: 2 })
    expect(compare([], stores, new Map()).cheapestStore).toBeNull()
  })

  it('a bigger size that costs more but less per litre is marked as the best per litre', () => {
    const sized = (price: number, size: string): PriceQuote => ({ ...q(price), size, unitPrice: unitPrice(price, size) })
    const table: Quotes = new Map([
      ['metro', new Map([['milk', sized(6.49, '4 L')], ['eggs', sized(4.99, '12')]])],
      ['maxi', new Map([['milk', sized(4.29, '2 L')], ['eggs', sized(3.99, '12')]])],
      ['iga', new Map([['milk', sized(4.5, '2 L')], ['eggs', q(3.5)]])],
    ])
    const c = compare([item('milk'), item('eggs')], stores, table)
    expect(c.best.get('milk')).toEqual(['maxi'])
    expect(c.bestValue.get('milk')).toEqual({ stores: ['metro'], per: 'L' })
    // A price with no size: the sizes can't all be compared.
    expect(c.bestValue.has('eggs')).toBe(false)
    // Same winner both ways: no second tag.
    const same = compare([item('milk')], stores, new Map([['metro', new Map([['milk', sized(5, '4 L')]])], ['maxi', new Map([['milk', sized(4, '2 L')]])]]))
    expect(same.bestValue.size).toBe(1)
    const alike = compare([item('milk')], stores, new Map([['metro', new Map([['milk', sized(3, '2 L')]])], ['maxi', new Map([['milk', sized(4, '2 L')]])]]))
    expect(alike.bestValue.size).toBe(0)
  })
})

describe('where to buy each item', () => {
  const stores = [store('metro'), store('maxi'), store('iga')]

  it('groups each item at its cheapest store, ties going to the store with more items, unpriced apart', () => {
    const items = [item('milk'), item('eggs'), item('bread'), item('salt')]
    const table = quotes({
      metro: { milk: 6.49, eggs: 4.99, bread: 3.5 },
      maxi: { milk: 5.99, eggs: 5.29, bread: 3.5 },
      iga: { milk: 6.99, eggs: 5.5, bread: 3.99 },
    })
    const plan = buyingPlan(items, stores, table, compare(items, stores, table).best)
    // Bread is the same at Metro and Maxi; Metro already has the eggs and Maxi the milk: the first wins.
    expect(plan.stops.map((s) => [s.store.id, s.items.map((l) => l.item.id), s.total])).toEqual([
      ['metro', ['eggs', 'bread'], 8.49],
      ['maxi', ['milk'], 5.99],
    ])
    expect(plan.unpriced.map((i) => i.id)).toEqual(['salt'])
  })

  it('a tie goes to the store that is cheapest for more items', () => {
    const items = [item('milk'), item('eggs'), item('bread')]
    const table = quotes({ metro: { bread: 3 }, maxi: { milk: 5, eggs: 4, bread: 3 } })
    const plan = buyingPlan(items, stores, table, compare(items, stores, table).best)
    expect(plan.stops.map((s) => [s.store.id, s.items.length])).toEqual([['maxi', 3]])
  })

  it('marks the prices read online as estimates (GroceryPulse, 2026-12-21)', () => {
    const items = [item('milk'), item('eggs')]
    const table = quotes({ maxi: { milk: 5, eggs: 4 } })
    table.get('maxi')!.set('eggs', { ...table.get('maxi')!.get('eggs')!, source: 'https://grocerypulse.ca' })
    const plan = buyingPlan(items, stores, table, compare(items, stores, table).best)
    expect(plan.stops[0].items.map((l) => [l.item.id, l.estimate])).toEqual([['milk', false], ['eggs', true]])
  })
})

describe('estimates from a store’s own prices (2026-12-21)', () => {
  it('needs 3 foods that agree, most of them, and takes their middle ratio', () => {
    expect(agreedRatio([0.95, 0.94])).toBeNull()
    expect(agreedRatio([0.95, 0.94, 0.96])).toEqual({ ratio: 0.95, foods: 3 })
    // One odd food (another size, a sale) is left out.
    expect(agreedRatio([0.95, 0.94, 0.96, 2.1])).toEqual({ ratio: 0.95, foods: 3 })
    // Foods all over the place: no estimate.
    expect(agreedRatio([0.6, 0.95, 1.4, 1.9, 0.94])).toBeNull()
  })
})
