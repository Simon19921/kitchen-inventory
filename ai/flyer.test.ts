import { describe, expect, it } from 'vitest'
import { scoreFlyer, type FlyerCase } from './flyer.ts'
import type { FlyerDeal } from '../supabase/functions/_shared/ai/flyer.ts'

const deal = (p: Partial<FlyerDeal>): FlyerDeal => ({ name: 'Milk', brand: null, price: 5.49, per: 'item', size: '4 L', until: '2026-12-24', listItem: 'Milk', ...p })
const expectation: FlyerCase['expect'] = {
  until: '2026-12-24',
  deals: [
    { line: 'Milk', price: 5.49, per: 'item' },
    { line: 'Chicken', price: 11, per: 'kg' },
  ],
  noDeal: ['Bread'],
  notFood: ['soap'],
}

describe('flyer eval scoring', () => {
  it('passes the right prices, per kg within 1%, the last day, no forced match, food only', () => {
    const r = scoreFlyer(expectation, [deal({}), deal({ name: 'Chicken breasts', price: 11.0, per: 'kg', size: null, listItem: 'Chicken' }), deal({ name: 'Bananas', listItem: null, until: null })])
    expect(r).toEqual({ passed: 5, total: 5, problems: [] })
    expect(scoreFlyer(expectation, [deal({}), deal({ name: 'Chicken', price: 10.95, per: 'kg', listItem: 'Chicken' })]).problems).toEqual([])
  })

  it('names each problem', () => {
    const r = scoreFlyer(expectation, [
      deal({ price: 6.79 }),
      deal({ name: 'Chicken', price: 4.99, per: 'item', listItem: 'Chicken', until: null }),
      deal({ name: 'Bagels', listItem: 'Bread' }),
      deal({ name: 'Dish soap', listItem: null }),
    ])
    expect(r.passed).toBe(0)
    expect(r.problems).toEqual([
      'Milk: 6.79/item, expected 5.49/item',
      'Chicken: 4.99/item, expected 11/kg',
      'until 2026-12-24, none, expected 2026-12-24',
      'Bread matched to Bagels',
      'not food listed: Dish soap',
    ])
  })
})
