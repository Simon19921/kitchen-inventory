import { describe, expect, it } from 'vitest'
import { flyerJsonSchema, flyerOut, flyerSystemPrompt, normalizeFlyer } from './flyer.ts'

const read = (deal: object, today = '2026-12-23') =>
  normalizeFlyer(flyerOut.parse({ deals: [{ name: 'Butter', price: 4, price_per: 'item', ...deal }] }).deals, [], today)[0]

describe('a flyer’s first day', () => {
  it('is asked for and kept, across New Year too', () => {
    expect(flyerJsonSchema.properties.deals.items.properties).toHaveProperty('from')
    expect(flyerSystemPrompt({ language: 'en', today: '2026-12-23' })).toContain('"from"')
    expect(read({ from: '2026-12-31', until: '2027-01-06' })).toMatchObject({ from: '2026-12-31', until: '2027-01-06' })
    // The page printed no year and the AI took the wrong one.
    expect(read({ from: '2026-01-01', until: '2026-01-06' })).toMatchObject({ from: '2027-01-01', until: '2027-01-06' })
    expect(read({ from: '2027-12-31', until: '2027-01-06' })).toMatchObject({ from: '2026-12-31' })
  })

  it('drops bad or absurd ones', () => {
    for (const from of ['soon', '2026-02-30', '2027-03-01', '2024-12-24']) expect(read({ from })).not.toHaveProperty('from')
    expect(read({ from: '2027-01-05', until: '2026-12-30' })).not.toHaveProperty('from')
  })
})
