import { describe, expect, it } from 'vitest'
import { receiptTally } from './receiptCount'
import { proposedItem } from '../test/fakeServices'

const line = (photo: number, name: string, units?: number, price?: number) =>
  proposedItem({ name, photo, bought: true, location: 'pantry', quantity: units ?? 1, unit: 'pcs', ...(units ? { units } : {}), ...(price ? { price: { amount: price, per: 'item' as const } } : {}) })

describe('the items read on a receipt (owner request 2026-12-31)', () => {
  it('counts each article: a line "(2)" twice, a line without a count once, what isn’t food too', () => {
    const read = [line(0, 'Soup', 2), line(0, 'Pasta'), line(0, 'Toaster strudel', 1), line(0, 'Toaster strudel', 1)]
    expect(receiptTally(read, new Set([0]), { 0: { others: [{ name: 'Diapers', units: 1 }], printed: 67 } })).toEqual({
      total: 6,
      others: [{ name: 'Diapers', units: 1 }],
      printed: 67,
    })
  })

  it('a receipt in parts: a line in two photos where they overlap counts once, food or not', () => {
    const read = [line(0, 'Yogurt', 1, 10.49), line(1, 'Yogurt', 1, 10.49), line(1, 'Brie', 1, 10.69)]
    const receipts = { 0: { others: [{ name: 'Diapers', units: 1 }], printed: null }, 1: { others: [{ name: 'diapers', units: 1 }], printed: 4 } }
    expect(receiptTally(read, new Set([0, 1]), receipts)).toEqual({ total: 3, others: [{ name: 'Diapers', units: 1 }], printed: 4 })
  })

  it('only receipt photos count; none is no count at all', () => {
    const read = [line(0, 'Milk'), proposedItem({ name: 'Jam', photo: 1 }), line(2, 'Rice')]
    expect(receiptTally(read, new Set([2]), {})).toEqual({ total: 1, others: [], printed: null })
    expect(receiptTally(read, new Set(), {})).toBeNull()
  })
})
