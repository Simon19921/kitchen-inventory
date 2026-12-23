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

describe('a flyer’s last day', () => {
  it('drops a deal that is already over, around New Year too', () => {
    for (const until of ['2026-12-22', '2026-12-01', '2026-10-24', '2027-12-18']) expect(read({ until }), until).toBeUndefined()
    expect(read({ until: '2026-12-31' }, '2027-01-03')).toBeUndefined()
    expect(read({ until: '2027-12-31' }, '2027-01-03')).toBeUndefined()
  })

  it('keeps one that starts today or later: its last day was misread', () => {
    expect(read({ from: '2026-12-24', until: '2026-12-18' })).toMatchObject({ from: '2026-12-24', until: null })
    expect(read({ from: '2026-12-10', until: '2026-12-16' })).toBeUndefined()
  })

  it('the AI is asked for the printed day, even past', () => {
    expect(flyerSystemPrompt({ language: 'en', today: '2026-12-23' })).toContain('even when it is already past')
  })

  it('keeps one valid today or later under some year, and one whose date can’t be read', () => {
    expect(read({ until: '2026-12-23' })).toMatchObject({ until: '2026-12-23' })
    // The page printed no year and the AI took the wrong one.
    expect(read({ until: '2026-01-06' })).toMatchObject({ until: '2027-01-06' })
    for (const until of [undefined, 'soon', '2026-02-30', '2027-03-01', '2026-06-01']) expect(read({ until }), until).toMatchObject({ until: null })
  })
})
