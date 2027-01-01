import { describe, expect, it } from 'vitest'
import { receiptTally } from './receiptCount'
import { markPate } from './shelfLife'
import { markPate as markPateOnReceipt } from '../../../../supabase/functions/_shared/ai/receiptLines'
import { proposedItem } from '../test/fakeServices'
import type { ProposedItem } from '../services/types'

type Opt = { units?: number; price?: number; canonical?: string; edge?: 'top' | 'bottom' }
const line = (photo: number, name: string, o: Opt = {}): ProposedItem =>
  proposedItem({
    name,
    canonicalName: o.canonical ?? name.toLowerCase(),
    photo,
    bought: true,
    location: 'pantry',
    quantity: o.units ?? 1,
    unit: 'pcs',
    ...(o.units ? { units: o.units } : {}),
    ...(o.price ? { price: { amount: o.price, per: 'item' as const } } : {}),
    ...(o.edge ? { edge: o.edge } : {}),
  })
const total = (read: ProposedItem[], photos = [0, 1], receipts = {}) => receiptTally(read, new Set(photos), receipts)!.total

describe('the items read on a receipt (owner request 2026-12-31)', () => {
  it('counts each article: a line "(2)" twice, a line without a count once, what isn’t food too', () => {
    const read = [line(0, 'Soup', { units: 2 }), line(0, 'Pasta'), line(0, 'Crackers', { units: 1 }), line(0, 'Crackers', { units: 1 })]
    expect(receiptTally(read, new Set([0]), { 0: { others: [{ name: 'Soap', units: 1 }], printed: 12 } })).toEqual({
      total: 6,
      others: [{ name: 'Soap', units: 1 }],
      printed: 12,
      cutTwice: [],
    })
  })

  it('a receipt in parts: a whole line in two photos where they overlap counts once, food or not', () => {
    const read = [line(0, 'Rice', { units: 1, price: 4.25 }), line(1, 'Rice', { units: 1, price: 4.25 }), line(1, 'Cheddar', { units: 1, price: 7.5 })]
    const receipts = { 0: { others: [{ name: 'Soap', units: 1 }], printed: null }, 1: { others: [{ name: 'soap', units: 1 }], printed: 4 } }
    expect(receiptTally(read, new Set([0, 1]), receipts)).toEqual({ total: 3, others: [{ name: 'Soap', units: 1 }], printed: 4, cutTwice: [] })
  })

  it('only receipt photos count; none is no count at all', () => {
    const read = [line(0, 'Milk'), proposedItem({ name: 'Jam', photo: 1 }), line(2, 'Rice')]
    expect(receiptTally(read, new Set([2]), {})).toEqual({ total: 1, others: [], printed: null, cutTwice: [] })
    expect(receiptTally(read, new Set(), {})).toBeNull()
  })
})

describe('a line cut where two parts of a receipt meet (2027-01-01)', () => {
  it('counts once when the next part holds it whole', () => {
    expect(total([line(0, 'Apples'), line(0, 'Juice', { canonical: 'juice', edge: 'bottom' }), line(1, 'Orange juice', { canonical: 'juice', price: 3.99 }), line(1, 'Bread')])).toBe(3)
  })

  it('a drink cut and read as not food counts once, from the food line that holds it', () => {
    const read = [line(0, 'Apples'), line(1, 'Orange juice', { canonical: 'juice', price: 3.99 }), line(1, 'Bread')]
    const receipts = { 0: { others: [{ name: 'Juice', units: 1, edge: 'bottom' as const }, { name: 'Soap', units: 1 }], printed: null }, 1: { others: [], printed: 4 } }
    expect(receiptTally(read, new Set([0, 1]), receipts)).toEqual({ total: 4, others: [{ name: 'Soap', units: 1 }], printed: 4, cutTwice: [] })
  })

  it('a cut line read both as food and as not food counts once, and the list may show it twice', () => {
    const read = [line(0, 'Juice', { canonical: 'juice', edge: 'bottom' }), line(1, 'Orange juice', { canonical: 'juice', price: 3.99 })]
    const receipts = { 0: { others: [{ name: 'Juice', units: 1, edge: 'bottom' as const }], printed: null } }
    expect(receiptTally(read, new Set([0, 1]), receipts)).toEqual({ total: 1, others: [], printed: null, cutTwice: ['Juice / Orange juice'] })
  })

  it('a line cut at the top of the second part counts from the first', () => {
    expect(total([line(0, 'Rice', { units: 1, price: 4.25 }), line(1, 'Rice', { edge: 'top' }), line(1, 'Bread')])).toBe(2)
  })

  it('cut in both parts: once when it is the same food, twice when the names say two foods', () => {
    expect(total([line(0, 'Apples'), line(0, 'Chicken', { edge: 'bottom' }), line(1, 'Chicken', { edge: 'top' }), line(1, 'Bread')])).toBe(3)
    expect(total([line(0, 'Bœuf', { canonical: 'beef', edge: 'bottom' }), line(1, 'Bœuf haché', { canonical: 'ground beef', edge: 'top' })])).toBe(2)
  })

  it('two packages on two lines, the second cut: still two', () => {
    expect(total([line(0, 'Yogurt', { price: 4.5 }), line(0, 'Yogurt', { price: 4.5, edge: 'bottom' }), line(1, 'Yogurt', { price: 4.5 })])).toBe(2)
  })

  it('stays when the next part doesn’t hold that very food', () => {
    // Marked cut by mistake, or the next part not read.
    expect(total([line(0, 'Soap', { edge: 'bottom' }), line(1, 'Bread')])).toBe(2)
    expect(total([line(0, 'Apples'), line(0, 'Chicken', { edge: 'bottom' })])).toBe(2)
    // Another food with a word or a simple name in common, another price, or a line that isn't food.
    expect(total([line(0, 'Butter', { edge: 'bottom' }), line(1, 'Peanut butter')])).toBe(2)
    expect(total([line(0, 'Skim milk', { canonical: 'milk', edge: 'bottom' }), line(1, 'Milk 2%', { canonical: 'milk' })])).toBe(2)
    expect(total([line(0, 'Pâté', { canonical: 'liver pate', edge: 'bottom' }), line(1, 'Pâte', { canonical: 'dough' })])).toBe(2)
    expect(total([line(0, 'Chicken', { price: 9.99, edge: 'bottom' }), line(1, 'Chicken', { price: 12.49 })])).toBe(2)
    expect(receiptTally([line(0, 'Bag of spinach', { canonical: 'spinach', edge: 'bottom' })], new Set([0, 1]), { 1: { others: [{ name: 'Bag', units: 1 }], printed: null } })!.total).toBe(2)
  })

  it('only the lines near the join can hold it', () => {
    const cut = line(0, 'Juice', { canonical: 'juice', edge: 'bottom' })
    const next = [...['Bread', 'Rice', 'Pasta'].map((n) => line(1, n)), line(1, 'Orange juice', { canonical: 'juice' })]
    expect(total([cut, ...next])).toBe(5)
    expect(total([cut, ...next.reverse()])).toBe(4)
  })

  it('stays when no part is next to it: the bottom of the last part, the top of the first', () => {
    expect(total([line(0, 'Soup', { edge: 'top' }), line(0, 'Pasta'), line(1, 'Juice', { edge: 'bottom' })])).toBe(3)
  })
})

it('the receipt rule marks pâté as the app does', () => {
  for (const name of ['Pâté', 'pâté de campagne', 'Pate', 'Pâte', 'Pâtes', 'PÂTÉ', 'Pâté\u0301']) expect(markPateOnReceipt(name)).toBe(markPate(name))
})
