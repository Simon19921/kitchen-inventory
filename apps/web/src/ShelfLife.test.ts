import { describe, expect, it } from 'vitest'
import table from './lib/shelfLife.data.json'
import { AISLES, aisleOf, estimateExpiry, expiryForChange, expiryForNew, findFood, normalizeFoodName, roughDuration, shelfLifeDays } from './lib/shelfLife'
import { CATEGORIES, LOCATIONS } from './services/types'
import { fakeItem } from './test/fakeServices'

const today = new Date(2026, 11, 18, 9, 0)

describe('shelf-life table', () => {
  it('has a default for every category and place', () => {
    for (const c of CATEGORIES) for (const l of LOCATIONS) expect(table.categories[c][l]).toBeGreaterThan(0)
  })

  it('every food has at least one time and no name twice', () => {
    const seen = new Set<string>()
    for (const f of table.foods) {
      expect(LOCATIONS.some((l) => l in f), f.names[0]).toBe(true)
      for (const n of f.names) {
        const key = normalizeFoodName(n)
        expect(seen.has(key), n).toBe(false)
        seen.add(key)
      }
    }
  })

  it('every food has a store aisle, and shopping lines find theirs (M7)', () => {
    for (const f of table.foods) expect(AISLES as readonly string[], f.names[0]).toContain(f.aisle)
    expect(['Carrots', 'pommes', 'Lait 2 %', 'oeufs', 'Ground beef', 'saumon', 'Baguette', 'Basmati rice', 'Ketchup', 'Frozen peas', 'pois surgelés', 'jus d’orange', 'Mystery sauce'].map(aisleOf)).toEqual([
      'produce', 'produce', 'dairy', 'dairy', 'meat', 'meat', 'bakery', 'pantry', 'pantry', 'frozen', 'frozen', 'beverages', 'other',
    ])
  })

  it('finds foods by English or French name, without accents, capitals or plurals', () => {
    expect(findFood('milk')?.names[0]).toBe('milk')
    expect(findFood('Lait')?.names[0]).toBe('milk')
    expect(findFood('Bœuf haché')?.src).toBe('HC:ground') // "œ" is read as "oe" (French keyboards type it)
    expect(findFood('boeuf haché')?.src).toBe('HC:ground')
    expect(findFood('Fraises')?.names[0]).toBe('strawberry')
    expect(findFood('carrots')?.names[0]).toBe('carrot')
  })

  it('finds the longest known name inside a longer one, the main word winning a tie', () => {
    expect(findFood('frozen ground beef')?.src).toBe('HC:ground')
    expect(findFood('organic baby carrots')?.names[0]).toBe('baby carrot')
    expect(findFood('milk chocolate')?.names[0]).toBe('chocolate')
    expect(findFood('something unknown')).toBeNull()
  })

  it('uses Health Canada for raw meat, poultry and fish', () => {
    expect(shelfLifeDays({ name: 'x', canonicalName: 'ground beef', category: 'meat' }, 'fridge')).toBe(1)
    expect(shelfLifeDays({ name: 'x', canonicalName: 'chicken breast', category: 'meat' }, 'fridge')).toBe(2)
    expect(shelfLifeDays({ name: 'x', canonicalName: 'chicken breast', category: 'meat' }, 'freezer')).toBe(180)
    expect(shelfLifeDays({ name: 'x', canonicalName: 'salmon', category: 'seafood' }, 'fridge')).toBe(3)
  })

  it('falls back to the category when the food or the place is not in the table', () => {
    expect(shelfLifeDays({ name: 'Mystery stew', category: 'leftovers' }, 'fridge')).toBe(7)
    // Leftovers keep a week (owner decision 2026-12-20); plain cooked meat keeps Health Canada's 3 days.
    expect(shelfLifeDays({ name: 'Cooked meat', category: 'leftovers' }, 'fridge')).toBe(3)
    // Lettuce has no freezer time: the produce default is used.
    expect(shelfLifeDays({ name: 'lettuce', category: 'produce' }, 'freezer')).toBe(table.categories.produce.freezer)
    expect(shelfLifeDays({ name: 'Salt', category: 'condiments' }, 'pantry')).toBe('never')
  })

  it('prefers the simple name from the AI over the label name', () => {
    expect(shelfLifeDays({ name: 'Québon 2%', canonicalName: 'milk', category: 'dairy' }, 'fridge')).toBe(7)
  })
})

describe('estimated dates', () => {
  it('counts calendar days, across months and years', () => {
    expect(estimateExpiry({ name: 'milk', category: 'dairy' }, 'fridge', '2026-12-28')).toBe('2027-01-04')
    expect(estimateExpiry({ name: 'salt', category: 'condiments' }, 'pantry', '2026-12-28')).toBeNull()
  })

  it('a new item gets an estimate unless a date (or no date) is given', () => {
    const base = { name: 'Milk', category: 'dairy' as const, quantity: 1, unit: 'L', location: 'fridge' as const }
    expect(expiryForNew(base, today)).toEqual({ expiresOn: '2026-12-25', expiryEstimated: true })
    expect(expiryForNew({ ...base, expiresOn: '2026-12-20' }, today)).toEqual({ expiresOn: '2026-12-20', expiryEstimated: false })
    expect(expiryForNew({ ...base, expiresOn: null }, today)).toEqual({ expiresOn: null, expiryEstimated: false })
  })

  it('moving an estimated item counts again from today; renaming counts from the day it was added', () => {
    const peas = fakeItem({ name: 'Chicken breast', category: 'meat', location: 'fridge', addedAt: '2026-12-15T15:00:00Z', expiresOn: '2026-12-17', expiryEstimated: true })
    expect(expiryForChange(peas, { location: 'freezer' }, today)).toEqual({ expiresOn: '2027-06-16', expiryEstimated: true })
    expect(expiryForChange(peas, { name: 'Ground beef' }, today)).toEqual({ expiresOn: '2026-12-16', expiryEstimated: true })
    expect(expiryForChange(peas, { quantity: 2 }, today)).toEqual({})
  })

  it('a date the person set is kept when the item moves, and a new date always wins', () => {
    const mine = fakeItem({ name: 'Milk', location: 'fridge', expiresOn: '2026-12-30', expiryEstimated: false })
    expect(expiryForChange(mine, { location: 'freezer' }, today)).toEqual({})
    const est = fakeItem({ name: 'Milk', location: 'fridge', expiresOn: '2026-12-25', expiryEstimated: true })
    expect(expiryForChange(est, { location: 'freezer', expiresOn: '2027-01-02' }, today)).toEqual({ expiresOn: '2027-01-02', expiryEstimated: false })
    expect(expiryForChange(est, { expiresOn: null }, today)).toEqual({ expiresOn: null, expiryEstimated: false })
  })

  it('rounds durations for the hint', () => {
    expect(roughDuration(1)).toEqual({ unit: 'days', count: 1 })
    expect(roughDuration(21)).toEqual({ unit: 'weeks', count: 3 })
    expect(roughDuration(180)).toEqual({ unit: 'months', count: 6 })
    expect(roughDuration(730)).toEqual({ unit: 'years', count: 2 })
  })
})
