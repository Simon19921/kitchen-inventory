import { beforeEach, describe, expect, it } from 'vitest'
import { compare, isStale, manualPrice, manualSource, parsePrice, priceSource, quotesFor, setManualPrice, unitPrice, type PriceQuote, type Quotes } from './lib/prices'
import type { ShoppingItem, Store } from './services/types'

beforeEach(() => localStorage.clear())

const store = (id: string, banner: Store['banner'] = 'other'): Store => ({ id, banner, name: id, address: null, website: null })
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
    for (const bad of [null, '', 'big bag', '0 g', '3 cups']) expect(unitPrice(3, bad), String(bad)).toBeNull()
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
})
