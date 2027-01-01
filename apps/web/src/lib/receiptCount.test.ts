import { describe, expect, it } from 'vitest'
import { receiptTally, shownRead } from './receiptCount'
import { proposedItem } from '../test/fakeServices'

const line = (photo: number, name: string, units?: number, price?: number) =>
  proposedItem({ name, canonicalName: name.toLowerCase(), photo, bought: true, location: 'pantry', quantity: units ?? 1, unit: 'pcs', ...(units ? { units } : {}), ...(price ? { price: { amount: price, per: 'item' as const } } : {}) })
const cut = (photo: number, name: string, edge: 'top' | 'bottom') => ({ ...line(photo, name), edge })

describe('the items read on a receipt (owner request 2026-12-31)', () => {
  it('counts each article: a line "(2)" twice, a line without a count once, what isn’t food too', () => {
    const read = [line(0, 'Soup', 2), line(0, 'Pasta'), line(0, 'Crackers', 1), line(0, 'Crackers', 1)]
    expect(receiptTally(read, new Set([0]), { 0: { others: [{ name: 'Soap', units: 1 }], printed: 12 } })).toEqual({
      total: 6,
      others: [{ name: 'Soap', units: 1 }],
      printed: 12,
    })
  })

  it('a receipt in parts: a whole line in two photos where they overlap counts once, food or not', () => {
    const read = [line(0, 'Rice', 1, 4.25), line(1, 'Rice', 1, 4.25), line(1, 'Cheddar', 1, 7.5)]
    const receipts = { 0: { others: [{ name: 'Soap', units: 1 }], printed: null }, 1: { others: [{ name: 'soap', units: 1 }], printed: 4 } }
    expect(receiptTally(read, new Set([0, 1]), receipts)).toEqual({ total: 3, others: [{ name: 'Soap', units: 1 }], printed: 4 })
  })

  it('only receipt photos count; none is no count at all', () => {
    const read = [line(0, 'Milk'), proposedItem({ name: 'Jam', photo: 1 }), line(2, 'Rice')]
    expect(receiptTally(read, new Set([2]), {})).toEqual({ total: 1, others: [], printed: null })
    expect(receiptTally(read, new Set(), {})).toBeNull()
  })
})

describe('a line cut where two parts of a receipt meet (2027-01-01)', () => {
  it('counts once, from the part that holds it whole, even when the other part read it as not food', () => {
    const read = [line(0, 'Apples'), cut(0, 'Juice', 'bottom'), line(1, 'Brand juice', 1, 3.99), line(1, 'Bread')]
    const receipts = { 0: { others: [{ name: 'Juice', units: 1, edge: 'bottom' as const }, { name: 'Soap', units: 1 }], printed: null }, 1: { others: [], printed: 4 } }
    expect(receiptTally(read, new Set([0, 1]), receipts)).toEqual({ total: 4, others: [{ name: 'Soap', units: 1 }], printed: 4 })
  })

  it('a line cut at the top of the second part counts from the first', () => {
    const read = [line(0, 'Rice', 1, 4.25), cut(1, 'Rice', 'top'), line(1, 'Bread')]
    expect(receiptTally(read, new Set([0, 1]), {})!.total).toBe(2)
  })

  it('cut in both parts: counted once, from the first part', () => {
    const read = [line(0, 'Apples'), cut(0, 'Chicken', 'bottom'), cut(1, 'Chicken thighs', 'top'), line(1, 'Bread')]
    expect(receiptTally(read, new Set([0, 1]), {})!.total).toBe(3)
    expect(shownRead(read, new Set([0, 1]), {}).map((i) => i.name)).toEqual(['Apples', 'Chicken', 'Bread'])
  })

  it('stays when the part next to it doesn’t hold it: marked cut by mistake, or that part not read', () => {
    const wrong = [cut(0, 'Soap', 'bottom'), line(1, 'Bread')]
    expect(receiptTally(wrong, new Set([0, 1]), {})!.total).toBe(2)
    const unread = [line(0, 'Apples'), cut(0, 'Chicken', 'bottom')]
    expect(receiptTally(unread, new Set([0, 1]), {})!.total).toBe(2)
    expect(shownRead(unread, new Set([0, 1]), {})).toHaveLength(2)
  })

  it('stays when no part is next to it: the bottom of the last part, the top of the first', () => {
    const read = [cut(0, 'Soup', 'top'), line(0, 'Pasta'), cut(1, 'Juice', 'bottom')]
    expect(receiptTally(read, new Set([0, 1]), {})!.total).toBe(3)
  })
})
