import { describe, expect, it } from 'vitest'
import table from './lib/shelfLife.data.json'
import { aisleOf } from './lib/aisles'
import { guessCategory, KEPT_COLD, usualPlace } from './lib/guessCategory'
import { AISLES, estimateExpiry, expiryForChange, expiryForNew, findFood, normalizeFoodName, fridgeOnceOpened, openedDays, openedUntil, roughDuration, shelfLifeDays } from './lib/shelfLife'
import { CATEGORIES, LOCATIONS, type Category, type InventoryItem, type ItemLocation } from './services/types'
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
    expect(['Carrots', 'pommes', 'Lait 2 %', 'oeufs', 'Ground beef', 'saumon', 'Baguette', 'Basmati rice', 'Ketchup', 'Frozen peas', 'pois surgelés', 'jus d’orange', 'Mystery sauce', 'Mystery box'].map(aisleOf)).toEqual([
      'produce', 'produce', 'dairy', 'dairy', 'meat', 'meat', 'bakery', 'pantry', 'pantry', 'frozen', 'frozen', 'beverages', 'pantry', 'other',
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
    const peas = fakeItem({ name: 'Chicken breast', category: 'meat', location: 'fridge', addedAt: '2026-12-15T12:00:00Z', expiresOn: '2026-12-17', expiryEstimated: true })
    // Already past its date (Dec 17): it keeps it (owner, 2026-12-31).
    expect(expiryForChange(peas, { location: 'freezer' }, today)).toEqual({ expiresOn: '2026-12-17', expiryEstimated: true })
    expect(expiryForChange({ ...peas, expiresOn: '2026-12-19' }, { location: 'freezer' }, today)).toEqual({ expiresOn: '2027-06-16', expiryEstimated: true })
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

describe('once opened', () => {
  // FoodKeeper: cheddar keeps 180 days in the fridge, 21 once opened; crackers 240 days in the
  // pantry, 30 once opened.
  const cheese = { name: 'Cheddar', category: 'dairy' as const }
  const item = (p: Parameters<typeof fakeItem>[0]) =>
    fakeItem({ name: 'Cheddar', category: 'dairy', location: 'fridge', addedAt: '2026-12-10T12:00:00Z', expiresOn: '2027-06-01', expiryEstimated: true, ...p })

  it('has a time only where the table gives a shorter one; never in the freezer or for leftovers', () => {
    expect(openedDays(cheese, 'fridge')).toBe(21)
    expect(openedDays(cheese, 'freezer')).toBeNull()
    expect(openedDays({ ...cheese, category: 'leftovers' }, 'fridge')).toBeNull()
    // Months in the pantry, days in the fridge: once opened it goes to the fridge.
    for (const [name, days] of [['Coconut milk', 4], ['Spaghetti sauce', 4], ['Almond milk', 7]] as const) expect(openedDays({ name, category: 'other' }, 'pantry'), name).toBe(days)
    expect(openedDays({ name: 'Canned lychees', category: 'canned' }, 'pantry')).toBe(4)
    // These stay in the pantry.
    for (const name of ['Honey', 'Jam', 'Flour', 'Onion', 'Salt', 'Mystery powder']) expect(openedDays({ name, category: 'other' }, 'pantry'), name).toBeNull()
    // Health Canada's times.
    for (const [name, days] of [['Lait', 3], ['Cottage cheese', 3], ['Butter', 21]] as const) expect(openedDays({ name, category: 'dairy' }, 'fridge'), name).toBe(days)
    // Québec's Thermoguide+ (owner request 2026-12-23), and hummus from FoodKeeper.
    for (const [name, days] of [['Crème 15 %', 7], ['Crème à fouetter', 7], ['Crème sure', 14], ['Yogourt grec', 14], ['Yogurt', 14], ['Kéfir', 14], ['Boisson de soya', 7], ['Lait d’avoine', 7], ['Boisson végétale', 7], ['Rice milk', 7], ['Almond milk', 7], ['Tofu', 7], ['Houmous', 7]] as const)
      expect(openedDays({ name, category: 'dairy' }, 'fridge'), name).toBe(days)
    // Already counted as opened.
    expect(openedDays({ name: 'Mayonnaise', category: 'other' }, 'fridge')).toBeNull()
    // A jar opened in the pantry and then put in the fridge: the same days, counted from the day it was opened (review of 2026-12-30).
    expect(openedDays({ name: 'Spaghetti sauce', category: 'other' }, 'fridge')).toBe(4)
    // FoodKeeper says 14 months for pastries: meant as 14 days.
    expect(shelfLifeDays({ name: 'Croissant', category: 'bakery' }, 'fridge')).toBe(14)
  })

  it('counts across the end of a month and of a year', () => {
    expect(openedUntil(cheese, 'fridge', '2026-12-31')).toBe('2027-01-21')
    expect(openedUntil(cheese, 'fridge', '2027-02-15')).toBe('2027-03-08')
  })

  it('a new item: the earlier of the two; a typed date wins', () => {
    const base = { ...cheese, quantity: 1, unit: 'block', location: 'fridge' as const }
    expect(expiryForNew({ ...base, openedOn: '2026-12-18' }, today)).toEqual({ expiresOn: '2027-01-08', expiryEstimated: true })
    expect(expiryForNew({ ...base, openedOn: '2026-12-18', expiresOn: '2027-03-03' }, today)).toEqual({ expiresOn: '2027-03-03', expiryEstimated: false })
  })

  it('setting the day brings an estimate forward, never back, and dates food that keeps', () => {
    expect(expiryForChange(item({}), { openedOn: '2026-12-18' }, today)).toEqual({ expiresOn: '2027-01-08', expiryEstimated: true })
    expect(expiryForChange(item({ expiresOn: '2026-12-20' }), { openedOn: '2026-12-18' }, today)).toEqual({ expiresOn: '2026-12-20', expiryEstimated: true })
    const cocoa = item({ name: 'Cocoa', category: 'grains', location: 'pantry', expiresOn: null })
    expect(expiryForChange(cocoa, { openedOn: '2026-12-18' }, today)).toEqual({ expiresOn: '2027-12-18', expiryEstimated: true })
    // The person's own date never moves.
    expect(expiryForChange(item({ expiryEstimated: false }), { openedOn: '2026-12-18' }, today)).toEqual({})
  })

  it('clearing or correcting the day counts again from the day added, never sooner for it', () => {
    const opened = item({ openedOn: '2026-12-01', expiresOn: '2026-12-22' })
    expect(expiryForChange(opened, { openedOn: null }, today)).toEqual({ expiresOn: '2027-06-08', expiryEstimated: true })
    expect(expiryForChange(opened, { openedOn: '2026-12-11' }, today)).toEqual({ expiresOn: '2027-01-01', expiryEstimated: true })
    expect(expiryForChange(item({ openedOn: '2026-12-01', expiresOn: '2028-01-01' }), { openedOn: null }, today)).toEqual({ expiresOn: '2028-01-01', expiryEstimated: true })
  })

  it('moving counts from the day opened, but time in the freezer doesn’t count', () => {
    const crackers = item({ name: 'Crackers', category: 'snacks', location: 'fridge', openedOn: '2026-12-01', expiresOn: '2027-01-01' })
    expect(expiryForChange(crackers, { location: 'pantry' }, today)).toEqual({ expiresOn: '2026-12-31', expiryEstimated: true })
  })

  // Cheddar once opened: 21 days in the fridge.
  describe('opened, frozen, then thawed (owner decision 2026-12-23)', () => {
    const on = (d: string) => new Date(`${d}T12:00:00`)
    const change = (i: InventoryItem, d: string, patch: object) => ({ ...i, ...patch, ...expiryForChange(i, patch, on(d)) })
    const freeze = (i: InventoryItem, d: string) => change(i, d, { location: 'freezer' })
    const thaw = (i: InventoryItem, d = '2027-02-10') => change(i, d, { location: 'fridge' })
    const bought = (name: string, category: Category, location: ItemLocation, d = '2026-12-01') =>
      item({ name, category, location, addedAt: `${d}T12:00:00Z`, ...expiryForNew({ name, category, location, quantity: 1, unit: null }, on(d)) })
    const opened = item({ openedOn: '2026-12-01', expiresOn: '2026-12-22', addedAt: '2026-12-01T12:00:00Z' })

    it('has the days it had left before freezing', () => {
      const frozen = freeze(opened, '2026-12-11')
      expect(frozen).toMatchObject({ location: 'freezer', openedOn: '2026-12-01', daysLeft: 11 })
      expect(frozen.expiresOn).toBe(estimateExpiry(opened, 'freezer', '2026-12-11'))
      expect(thaw(frozen)).toMatchObject({ expiresOn: '2027-02-21', openedOn: '2026-12-01' })
      expect(thaw(freeze(opened, '2026-12-01')).expiresOn).toBe('2027-03-03') // frozen the day it was opened
      expect(thaw(freeze(opened, '2026-12-22')).expiresOn).toBe('2027-02-10') // none left
      expect(thaw(freeze(opened, '2026-12-25')).expiresOn).toBe('2027-02-07') // already past its date when frozen
      // Opened and frozen in one go in the item form.
      expect(change(item({ addedAt: '2026-12-01T12:00:00Z' }), '2026-12-11', { openedOn: '2026-12-09', location: 'freezer' }).daysLeft).toBe(19)
    })

    it('also food without a time once opened, or opened just before its own date', () => {
      const paste = change(bought('Tomato paste', 'canned', 'pantry', '2026-10-01'), '2026-12-01', { location: 'fridge', openedOn: '2026-12-01' })
      const left = freeze(paste, '2026-12-04')
      expect(left.daysLeft).toBeLessThan(shelfLifeDays(paste, 'fridge') as number)
      expect(thaw(left).expiresOn).toBe(estimateExpiry(paste, 'fridge', '2027-02-07'))
      for (const [name, d] of [['Milk', '2026-12-07'], ['Ricotta', '2026-12-14'], ['Sour cream', '2026-12-14']] as const) {
        const food = change(bought(name, 'dairy', 'fridge'), d, { openedOn: d })
        const days = (Date.parse(food.expiresOn!) - Date.parse(d)) / 86_400_000
        expect(freeze(food, d).daysLeft, name).toBe(days)
        expect(thaw(freeze(food, d), '2027-01-20').expiresOn, name).toBe(`2027-01-${20 + days}`)
      }
    })

    it('a new name, place or opened day after thawing keeps counting from there', () => {
      const back = thaw(freeze(opened, '2026-12-11'))
      expect(change(back, '2027-02-12', { name: 'Vieux cheddar' }).expiresOn).toBe('2027-02-21')
      expect(change(back, '2027-02-12', { category: 'other' }).expiresOn).toBe('2027-02-21')
      expect(change(back, '2027-02-12', { openedOn: '2026-11-30' }).expiresOn).toBe('2027-02-20')
      // Named as a food that keeps less: its time from now.
      expect(change(back, '2027-02-10', { name: 'Milk' }).expiresOn).toBe('2027-02-13')
      const pantry = change(back, '2027-02-10', { location: 'pantry' })
      expect(pantry.expiresOn! <= '2027-02-21').toBe(true)
      expect(change(pantry, '2027-02-10', { location: 'fridge' }).expiresOn).toBe(pantry.expiresOn)
      const milk = thaw(freeze(change(bought('Milk', 'dairy', 'fridge'), '2026-12-01', { openedOn: '2026-12-01' }), '2026-12-02'))
      expect(change(milk, '2027-02-10', { name: 'Milk bio' }).expiresOn).toBe(milk.expiresOn)
    })

    it('frozen again, it has what was left the second time', () => {
      const twice = freeze(thaw(freeze(opened, '2026-12-11')), '2027-02-12')
      expect(twice.daysLeft).toBe(9)
      expect(thaw(twice, '2027-04-01').expiresOn).toBe('2027-04-10')
    })

    it('in the freezer, a new name gives no days back and a corrected day counts', () => {
      const frozen = freeze(opened, '2026-12-11')
      const named = change(frozen, '2027-01-05', { name: 'Mozzarella' })
      expect(named.daysLeft).toBe(11)
      expect(named.expiresOn).toBe(estimateExpiry({ name: 'Mozzarella', category: 'dairy' }, 'freezer', '2026-12-11'))
      expect(thaw(named).expiresOn).toBe('2027-02-21')
      expect(change(frozen, '2027-01-05', { openedOn: '2026-11-29' }).daysLeft).toBe(9)
    })

    it('marked "Not opened": the days left are forgotten', () => {
      expect(change(freeze(opened, '2026-12-11'), '2027-01-05', { openedOn: null }).daysLeft).toBeNull()
      const closed = change(thaw(freeze(opened, '2026-12-11')), '2027-02-12', { openedOn: null })
      expect(closed).toMatchObject({ daysLeft: null, expiresOn: estimateExpiry(opened, 'fridge', '2027-02-10') })
      // A date typed by hand ends them too, and stays.
      const typed = change(freeze(opened, '2026-12-11'), '2027-01-05', { expiresOn: '2027-03-01' })
      expect(typed).toMatchObject({ daysLeft: null, expiryEstimated: false })
      expect(thaw(typed).expiresOn).toBe('2027-03-01')
    })

    it('opened while in the freezer, or never opened: its time starts once thawed', () => {
      expect(thaw(change(freeze(item({}), '2026-12-11'), '2027-01-20', { openedOn: '2027-01-20' })).expiresOn).toBe('2027-03-03')
      const closed = freeze(item({ expiresOn: '2027-06-08' }), '2026-12-11')
      expect(closed.daysLeft).toBeUndefined()
      expect(thaw(closed).expiresOn).toBe(estimateExpiry(closed, 'fridge', '2027-02-10'))
    })

    it('several changes in one save, and undone or replaced food', () => {
      const frozen = freeze(opened, '2026-12-11')
      expect(change(frozen, '2027-01-05', { name: 'Vieux cheddar', openedOn: '2026-11-26' }).daysLeft).toBe(6)
      // The opened day corrected after thawing, then "Not opened": still from the day it was thawed.
      const fixed = change(thaw(frozen), '2027-02-10', { openedOn: '2026-12-03' })
      expect(change(fixed, '2027-02-10', { openedOn: null }).expiresOn).toBe(change(thaw(frozen), '2027-02-10', { openedOn: null }).expiresOn)
      // Replaced in the freezer by one opened two days ago (Tell the app): its own days.
      const fresh = { name: 'Cheddar', category: 'dairy' as const, location: 'freezer' as const, quantity: 1, unit: null, openedOn: '2027-01-08' }
      expect(change(frozen, '2027-01-10', { openedOn: '2027-01-08', ...expiryForNew(fresh, on('2027-01-10')) }).daysLeft).toBe(19)
      // An older app marked it "Not opened" and left the days: they don't count.
      const stale = { ...freeze(item({}), '2026-12-11'), daysLeft: -1 }
      expect(change(stale, '2027-01-20', { openedOn: '2027-01-20' }).daysLeft).toBeNull()
      // A year typed wrong never goes past what the database takes.
      expect(change(item({}), '2026-12-11', { openedOn: '0202-12-01', location: 'freezer' }).daysLeft).toBe(-9999)
    })

    it('added to the freezer already opened', () => {
      const cream = { name: 'Cheddar', category: 'dairy' as const, location: 'freezer' as const, quantity: 1, unit: null, openedOn: '2026-12-08' }
      expect(expiryForNew(cream, today).daysLeft).toBe(11)
      expect(expiryForNew({ ...cream, name: 'Tomato paste', category: 'canned', openedOn: '2026-12-14' }, today).daysLeft).toBe((shelfLifeDays({ name: 'Tomato paste', category: 'canned' }, 'fridge') as number) - 4)
      expect(expiryForNew({ ...cream, openedOn: null }, today)).not.toHaveProperty('daysLeft')
    })
  })

  it('renaming counts from the day added, then the time once opened', () => {
    expect(expiryForChange(item({ name: 'Fromage X', openedOn: '2026-12-01' }), { name: 'Cheddar' }, today)).toEqual({ expiresOn: '2026-12-22', expiryEstimated: true })
  })

  it('cream: a week from the day opened (Thermoguide+)', () => {
    const cream = item({ name: 'Crème 15 %', expiresOn: '2026-12-31' })
    expect(expiryForChange(cream, { openedOn: '2026-12-18' }, today)).toEqual({ expiresOn: '2026-12-25', expiryEstimated: true })
  })

  it('food already counted as opened starts again the day it is, within what the closed package keeps', () => {
    // Hummus added December 1: a week, as if open. Opened on the 18th: a week from then.
    const hummus = item({ name: 'Hummus', category: 'other', addedAt: '2026-12-01T12:00:00Z', expiresOn: '2026-12-08' })
    expect(expiryForChange(hummus, { openedOn: '2026-12-18' }, today)).toEqual({ expiresOn: '2026-12-25', expiryEstimated: true })
    // Opened by mistake: back to the careful date.
    expect(expiryForChange({ ...hummus, openedOn: '2026-12-18', expiresOn: '2026-12-25' }, { openedOn: null }, today)).toEqual({ expiresOn: '2026-12-08', expiryEstimated: true })
    // Deli meat: the closed package keeps two weeks, opened on the last day or not.
    const ham = item({ name: 'Deli meat', category: 'meat', addedAt: '2026-12-05T12:00:00Z', expiresOn: '2026-12-08' })
    expect(expiryForChange(ham, { openedOn: '2026-12-18' }, today)).toEqual({ expiresOn: '2026-12-19', expiryEstimated: true })
    // Smoked fish: two weeks from packaging, open or not.
    const salmon = item({ name: 'Smoked salmon', category: 'seafood', addedAt: '2026-12-01T12:00:00Z', expiresOn: '2026-12-15' })
    expect(expiryForChange(salmon, { openedOn: '2026-12-18' }, today).expiresOn).toBe('2026-12-15')
  })

  it('yogurt and kefir: Québec’s 2 weeks, from the day opened (owner choice 2026-12-23)', () => {
    for (const name of ['Yogourt', 'Kéfir']) {
      expect(shelfLifeDays({ name, category: 'dairy' }, 'fridge'), name).toBe(14)
      const it10 = item({ name, addedAt: '2026-12-08T12:00:00Z', expiresOn: '2026-12-22' })
      expect(expiryForChange(it10, { openedOn: '2026-12-18' }, today), name).toEqual({ expiresOn: '2027-01-01', expiryEstimated: true })
      // One added before this change, with the 7 days it had then.
      expect(expiryForChange({ ...it10, addedAt: '2026-12-16T12:00:00Z', expiresOn: '2026-12-23' }, { openedOn: '2026-12-18' }, today).expiresOn, name).toBe('2027-01-01')
    }
  })

  it('renaming food replaced or thawed since counts from that day, not from the day first added', () => {
    // Milk added December 1, replaced on the 17th: a week from the 17th.
    const milk = item({ name: 'Milk', addedAt: '2026-12-01T12:00:00Z', expiresOn: '2026-12-24' })
    expect(expiryForChange(milk, { name: 'Milk 2%' }, today)).toEqual({ expiresOn: '2026-12-24', expiryEstimated: true })
  })

  it('a date given with its kind is put back as it was (Undo)', () => {
    expect(expiryForChange(item({ openedOn: '2026-12-18' }), { openedOn: null, expiresOn: '2027-01-05', expiryEstimated: true }, today)).toEqual({ expiresOn: '2027-01-05', expiryEstimated: true })
    expect(expiryForChange(item({}), { quantity: 1 }, today)).toEqual({})
  })

  it('an item cached without the field is not opened', () => {
    const old = item({})
    delete (old as Partial<typeof old>).openedOn
    expect(expiryForChange(old, { quantity: 1 }, today)).toEqual({})
    expect(expiryForChange(old, { openedOn: null }, today)).toEqual({})
  })
})

describe('a product made from a food has its own time, not that of the food or of a cake', () => {
  it.each([
    // Kept too long before: seven days as a cake, a month as an apple.
    ['Fish cakes', 'fish'], ['Crab cakes', 'shrimp'], ['Salmon cakes', 'salmon'], ['Galettes de poisson', 'fish'],
    ['Croustade aux pommes', 'pie'], ['Apple crisp', 'pie'], ['Purée de pommes', 'applesauce'], ['Boisson aux amandes', 'almond milk'],
    // Thrown out too early before: two days, as fresh strawberries.
    ['Barres aux fraises', 'granola bar'], ['Strawberry bars', 'granola bar'], ['Fraises séchées', 'dried fruit'], ['Rice cakes', 'crackers'], ['Galettes de riz', 'crackers'],
    // Not changed by these.
    ['Purée de pommes de terre', 'mashed potato'], ['Fraises', 'strawberry'], ['Pommes', 'apple'], ['Riz', 'rice'], ['Gâteau aux fraises', 'cake'], ['Barre de chocolat', 'chocolate'],
  ])('%s: %s', (name, food) => {
    expect(findFood(name)?.names[0]).toBe(food)
  })
})

describe('what comes with a food never gives it more time (second review 2026-12-23)', () => {
  const days = (name: string, category: Category = 'other') => shelfLifeDays({ name, category }, 'fridge')
  it.each([
    ['Sausage crumbles', 'Sausage'], ['Chicken crumbles', 'Chicken'], ['Beef crumbles', 'Beef'], ['Pork with dried figs', 'Pork'],
    ['Chicken with dried apricots', 'Chicken'], ['Chicken with apples', 'Chicken'], ['Ground beef with dried apples', 'Ground beef'], ['Chicken salad with dried apples', 'Chicken salad'],
    ['Poulet et abricots secs', 'Poulet'], ['Poulet aux abricots secs', 'Poulet'], ['Brie et figues séchées', 'Brie'], ['Brie & dried figs', 'Brie'],
    ['Goat cheese and dried cranberries', 'Goat cheese'], ['Chicken breast with rice cakes', 'Chicken breast'], ['Korean rice cakes', 'Fresh pasta'],
    ['Turkey, dried cranberries', 'Turkey'], ['Dried apricot chicken', 'Chicken'], ['Chicken salad (dried apples)', 'Chicken salad'], ['Dried cherry pork', 'Pork'],
    ['Tuna, dried cranberries', 'Tuna'], ['Canned tuna with olive oil', 'Canned tuna'], ['Rice cakes with shrimp', 'Shrimp'], ['Chicken and rice cakes', 'Chicken'], ['Kale salad dried cranberries', 'Kale salad'],
  ])('%s keeps like %s', (name, like) => {
    expect(days(name)).toBe(days(like))
  })
  it.each([
    ['Dried strawberries', 'dried fruit'], ['Dried cherries', 'dried fruit'], ['Apple crumble', 'pie'], ['Crumble aux pommes', 'pie'],
    ['Crackers with cheese', 'crackers'], ['Rice cakes', 'crackers'], ['Dried apple slices', 'dried fruit'], ['Mixed dried fruit', 'dried fruit'],
  ])('%s: %s', (name, food) => {
    expect(findFood(name)?.names[0]).toBe(food)
  })
})

describe('dishes and food kept cold (food safety, 2026-12-23)', () => {
  /** As the form fills it in for a typed name: category, place and days. */
  const typed = (name: string) => {
    const category = guessCategory(name) ?? 'other'
    const place = usualPlace(category, name)
    return [category, place, shelfLifeDays({ name, category }, place)]
  }

  it.each([
    'Sandwich', 'Sandwichs', 'Sandwiches', 'Sandwich au fromage', 'Sandwich jambon fromage', 'Ham and cheese sandwich', 'Sandwich jambon moutarde', 'Sandwich aux œufs',
    'Egg sandwich', 'Peanut butter and jelly sandwich', 'Bagel sandwich', 'Club sandwich', 'Panini', 'Sous-marin jambon fromage', 'Burger au fromage', 'Cheeseburger',
    'Omelette au fromage', 'Cheese omelette', 'Frittata aux épinards', 'Grilled cheese', 'Croque-monsieur au jambon', 'Soufflé au fromage', 'Nachos au fromage',
    'Cheese quesadilla', 'Tacos au fromage', 'Burrito aux haricots', 'Poutine au fromage', 'Wrap jambon fromage', 'Wrap au hummus',
  ])('"%s" keeps three days like a cooked dish, not like the cheese or the mustard in it', (name) => {
    expect(typed(name)).toEqual(['leftovers', 'fridge', 3])
  })

  it.each([
    ['Tuna sandwich', 2], ['Sandwich au poulet', 2], ['Sandwich dinde bacon laitue', 2], ['Shrimp sandwich', 1], ['Wrap au poulet', 2], ['Burger au poulet', 1], ['Tacos au bœuf haché', 1],
    ['Burger patties', 1], ['Boulettes à burger', 1], ['Burgers de bœuf', 1],
  ])('"%s" keeps no longer than the meat or fish in it', (name, days) => {
    expect(typed(name).slice(1)).toEqual(['fridge', days])
  })

  it.each([
    ['Pain à sandwich', 'bread'], ['Pain sandwich', 'bread'], ['Sandwich bread', 'bread'], ['Burger buns', 'bread'], ['Pain burger', 'bread'], ['Biscuits sandwich', 'cookie'],
    ['Cheese sandwich crackers', 'crackers'], ['Sandwich pickles', 'pickle'], ['Ice cream sandwich', 'ice cream'], ['Sandwich à la crème glacée', 'ice cream'], ['Fromage à burger', 'cheese'],
    ['Sauce à hamburger', 'burger sauce'], ['Viande à sandwich', 'deli meat'], ['Assaisonnement à tacos', 'spice'], ['Burger seasoning', 'spice'],
    ['Nacho cheese', 'cheese'], ['Fromage à poutine', 'cheese'], ['Sauce poutine', 'poutine sauce'], ['Wraps aux épinards', 'tortilla'], ['Whole wheat wraps', 'tortilla'], ['Maïs soufflé au fromage', 'popcorn'],
  ])('"%s" is the product, not the dish', (name, food) => {
    expect(findFood(name)?.names[0]).toBe(food)
  })

  it.each([
    'Turkey burgers', 'Turkey patties', 'Turkey burger patties', 'Frozen turkey burgers', 'Turkey cheeseburger', 'Burger (turkey)', 'Turkey sliders',
    'Burger de dinde', 'Burgers à la dinde', 'Burgers au dindon', 'Hamburgers de dinde', 'Galettes de dinde', 'Galettes de burger à la dinde',
    'Dinde burger', 'Turkey bacon burger', 'Burgers with turkey', 'Burgers maison à la dinde', 'Sliders de dinde', 'Patties (turkey)',
    'Agneau burger', 'Lamb feta burgers', 'Burgers de viande d’agneau',
    'Lamb burgers', 'Lamb patties', 'Lamb hamburger', 'Burger d’agneau', "Burgers à l'agneau", 'Galettes d’agneau',
  ])('"%s" keeps like ground meat: it may be raw', (name) => {
    expect(guessCategory(name)).toBe(name.startsWith('Frozen') ? 'frozen' : 'meat')
    for (const category of ['meat', 'frozen', 'other'] as const) {
      expect([shelfLifeDays({ name, category }, 'fridge'), shelfLifeDays({ name, category }, 'freezer')]).toEqual([1, 60])
    }
  })

  it.each([
    ['Burgers de dinde', 'turkey'], ['Turkey patties', 'turkey'], ['Burgers d’agneau', 'lamb'], ['Galettes d’agneau', 'lamb'], ['Burgers de dinde', 'burger'],
  ])('"%s" with the short matching name "%s" keeps like ground meat too', (name, canonicalName) => {
    expect(shelfLifeDays({ name, canonicalName, category: 'meat' }, 'fridge')).toBe(1)
    expect(shelfLifeDays({ name: canonicalName === 'lamb' ? 'Agneau' : 'Dinde', canonicalName, category: 'meat' }, 'fridge')).toBeGreaterThan(1)
  })

  // Health Canada: "ground meat and meat mixtures (burgers, sausages, meatballs…)", 1 to 2 days; frozen breaded chicken burgers "are raw inside".
  it.each([
    'Chicken burgers', 'Burger au poulet', 'Burgers de poulet panés', 'Chicken patties', 'Galettes de poulet', 'Frozen chicken burgers', 'Burgers de canard',
    'Pork burgers', 'Burgers de porc', 'Pork patties', 'Galettes de porc', 'Veal burgers', 'Burgers de veau', 'Galettes de veau',
    'Bison burgers', 'Burger au bison', 'Galettes de bison', 'Burgers de cerf', 'Burgers d’orignal', 'Burgers au bœuf', 'Beef sliders', 'Galettes de viande', 'Hamburger steak',
    'Beef and vegan cheese burger',
    'Meatballs', 'Boulettes', 'Boulettes de viande', 'Boulettes suédoises', 'Frozen meatballs', 'Honey garlic meatballs', 'Turkey meatballs', 'Meatballs (turkey)', 'Turkey bacon meatballs',
    'Boulettes de dinde', 'Boulettes au dindon', 'Boulettes de poulet', 'Boulettes de poulet non cuites', 'Lamb meatballs', 'Boulettes d’agneau', 'Beef meatballs', 'Boulettes de bœuf',
    'Boulettes de porc', 'Paquet de boulettes de veau', 'Boulettes de porc et riz', 'Chicken balls', 'Fish and pork meatballs',
    'Dindon haché', 'Dindon haché extra maigre', 'Viande de dindon hachée', 'Dinde haché', 'Haché de dindon', 'Volaille hachée', 'Poitrine de poulet hachée', 'Bœuf extra-maigre haché',
    'Turkey, ground', 'Ground turkey breast', 'Ground white turkey', 'Turkey mince', 'Haché de porc', 'Canard haché', 'Riz au dindon haché',
    // What the animal ate, a brand or a side says nothing about raw or cooked.
    'Vegetarian-fed turkey burgers', 'Burgers de dinde alimentation végétale', 'Lamb burger with vegan tzatziki', 'Turkey veggie burgers', 'Burgers de poulet nourri au grain végétal', 'Dindon haché alimentation végétale',
    'Chicken veggie patties', 'Turkey zucchini meatballs', 'Turkey and corn meatballs', 'Dindon halal haché', 'Dindon du Québec haché', 'Ground halal chicken', 'Turkey ground lean', 'Lapin haché',
    'Boulettes au fromage', 'Boulettes épicées', 'Boulettes sauce tomate', 'Grosses boulettes', 'Boulettes de poulet partiellement cuites', 'Boulettes pas encore cuites', 'Boulettes de porc crues ou cuites',
  ])('"%s" keeps like ground meat too: it may be raw', (name) => {
    expect(guessCategory(name)).toBe(name.startsWith('Frozen') ? 'frozen' : 'meat')
    for (const category of ['meat', 'frozen', 'other'] as const) {
      expect([shelfLifeDays({ name, category }, 'fridge'), shelfLifeDays({ name, category }, 'freezer')]).toEqual([1, 60])
    }
  })

  it.each([
    ['Boulettes de dinde', 'turkey'], ['Burgers de porc', 'pork'], ['Chicken burgers', 'chicken'], ['Boulettes de veau', 'meatball'], ['Burgers de bison', 'burger'], ['Dindon haché', 'turkey'],
  ])('"%s" with the matching name "%s" keeps like ground meat', (name, canonicalName) => {
    expect(shelfLifeDays({ name, canonicalName, category: 'meat' }, 'fridge')).toBe(1)
  })

  it.each([
    ['Boulettes au fromage', 'other', 1], ['Boulettes végétariennes', 'other', 7], ['Boulettes de poisson', 'seafood', 3], ['Boulettes de poulet cuites', 'meat', 2], ['Soupe aux boulettes', 'leftovers', 7],
  ] as const)('"%s" with the matching name "meatball" is read by its own name', (name, category, days) => {
    expect(shelfLifeDays({ name, canonicalName: 'meatball', category }, 'fridge')).toBe(days)
  })

  it('"Dindon haché" keeps a day among the leftovers too, like "Dinde hachée"; cooked meatballs keep the week', () => {
    const left = (name: string) => shelfLifeDays({ name, category: 'leftovers' }, 'fridge')
    expect(['Dindon haché', 'Dinde hachée', 'Boulettes de dinde', 'Meatballs', 'Burgers de porc'].map(left)).toEqual([1, 1, 7, 7, 3])
    expect(['Partially cooked chicken patties', 'Boulettes de porc crues', 'Haché de poulet cuit'].map(left)).toEqual([1, 1, 3])
  })

  it.each(['Meatballs with coleslaw', 'Meatballs with potato salad', 'Turkey burgers and coleslaw', 'Boulettes de porc et salade de chou', 'Boulettes de poulet rôti',
    'Chicken meatballs with coleslaw', 'Turkey meatballs with potato salad', 'Boulettes de poulet et salade de chou', 'Chicken with coleslaw', 'Poulet et salade de chou'])(
    'leftover "%s" keeps no longer than the prepared food in its name', (name) => {
      expect(shelfLifeDays({ name, category: 'leftovers' }, 'fridge')).toBe(3)
    })
  it('raw meatballs with a prepared side keep a day', () => {
    expect(shelfLifeDays({ name: 'Raw meatballs with coleslaw', category: 'leftovers' }, 'fridge')).toBe(1)
  })

  it.each([
    // Fish: no official time for it ground, so the fish's own.
    ['Burgers de poisson', 'leftovers', 3], ['Salmon burgers', 'leftovers', 3], ['Galettes de saumon', 'seafood', 3], ['Boulettes de poisson', 'seafood', 3], ['Fish meatballs', 'seafood', 3],
    ['Tuna burgers', 'seafood', 2], ['Burgers aux crevettes', 'seafood', 1],
    // Cooked dishes
    ['Spaghetti aux boulettes', 'leftovers', 7], ['Soupe aux boulettes', 'leftovers', 7], ['Ragoût de boulettes', 'leftovers', 7], ['Chili au dindon haché', 'leftovers', 7], ['Pâté chinois au dindon haché', 'leftovers', 7],
    ['Sandwich aux boulettes', 'leftovers', 3], ['Pain de viande à la dinde', 'leftovers', 7], ['Boulettes de poulet cuites', 'meat', 2], ['Galette de sarrasin au poulet', 'meat', 2], ['Sandwich au poulet', 'meat', 2],
    // Products, and food that only looks like it
    ['Chicken burger buns', 'bakery', 14], ['Beef slider buns', 'bakery', 14], ['Meatball seasoning', 'condiments', 90], ['Assaisonnement pour boulettes', 'condiments', 90],
    ['Meatball sauce', null, 7], ['Sauce à boulettes', null, 7], ['Boulettes de riz', 'leftovers', 4], ['Galettes de pommes de terre', 'produce', 7], ['Peppermint patties', null, 7],
    ['Steak with ground pepper', 'meat', 3], ['Poulet aux herbes hachées', 'meat', 2], ['Pork chops', 'meat', 3], ['Bison', 'meat', 3], ['Sausage patties', 'meat', 1],
    // Made of plants
    ['Veggie burgers', 'other', 3], ['Burger végé', 'leftovers', 3], ['Plant-based chicken burgers', 'meat', 2], ['Vegan meatballs', null, 7], ['Boulettes végétariennes', null, 7], ['Boulettes sans viande', null, 7], ['Tofu meatballs', 'other', 7], ['Boulettes au tofu', 'other', 7], ['Meat-free meatballs', null, 7],
    ['Burgers de poulet cuits', 'meat', 2], ['Pulled pork burger', 'leftovers', 3],
  ] as const)('"%s" does not become ground meat', (name, category, days) => {
    expect([guessCategory(name), shelfLifeDays({ name, category: category ?? 'other' }, 'fridge')]).toEqual([category, days])
  })

  it('the meat itself and the buns keep their own time', () => {
    expect(['Turkey', 'Dinde', 'Lamb', 'Agneau'].map((name) => shelfLifeDays({ name, category: 'meat' }, 'fridge'))).toEqual([2, 2, 3, 3])
    for (const name of ['Turkey burger buns', 'Lamb burger buns', 'Turkey burger brioche buns']) expect(findFood(name)?.names[0], name).toBe('bread')
  })

  it('a dish keeps the shorter time of its category (burgers under meat may be raw)', () => {
    expect(shelfLifeDays({ name: 'Burgers', category: 'meat' }, 'fridge')).toBe(2)
    expect(shelfLifeDays({ name: 'Sandwich', category: 'dairy' }, 'fridge')).toBe(3)
    // A cooked dish with tuna is not the tuna, in the leftovers.
    expect(shelfLifeDays({ name: 'Sandwich au thon', category: 'leftovers' }, 'fridge')).toBe(3)
  })

  it('food sold and kept cold goes in the fridge, typed or just bought', () => {
    for (const name of ['Hummus', 'Fresh pasta', 'Pâtes fraîches', 'Raviolis', 'Ravioli frais au fromage', 'Cheesecake', 'Gâteau au fromage', 'Guacamole', 'Salsa fraîche', 'Kimchi', 'Pâte feuilletée', 'Crêpes']) {
      const category = guessCategory(name)!
      expect([name, usualPlace(category, name), usualPlace(category, name, true)]).toEqual([name, 'fridge', 'fridge'])
    }
    expect(['Pasta', 'Crackers', 'Miso', 'Pesto', 'Bouillon de poulet', 'Raviolis en conserve'].map((n) => usualPlace(guessCategory(n)!, n, true))).toEqual(Array(6).fill('pantry'))
    for (const name of KEPT_COLD) expect(findFood(name)?.names[0], name).toBe(name)
  })

  it('a wrong place never gives it months', () => {
    for (const name of ['Hummus', 'Fresh pasta', 'Cheesecake', 'Guacamole', 'Fresh salsa', 'Cookie dough', 'Sandwich']) expect([name, shelfLifeDays({ name, category: guessCategory(name)! }, 'pantry')]).toEqual([name, 1])
  })

  it('pasta in the fridge is cooked; the box in the pantry keeps', () => {
    for (const name of ['Spaghetti', 'Macaroni au fromage', 'Kraft Dinner', 'Egg noodles']) {
      expect([name, shelfLifeDays({ name, category: 'grains' }, 'fridge'), shelfLifeDays({ name, category: 'grains' }, 'pantry')]).toEqual([name, 3, 730])
    }
  })
})

// Found by the review of the dish rule: no name may keep longer than its meat, no product less for a dish's name.
describe('dishes, products named after them, and the meat in both', () => {
  const typed = (name: string) => {
    const category = guessCategory(name) ?? 'other'
    const place = usualPlace(category, name, true)
    return [place, shelfLifeDays({ name, category }, place)]
  }

  it.each([
    ['Macaroni au fromage et poulet', 2], ['Mac and cheese with lobster', 1], ['Macaroni au fromage et jambon', 3], ['Homemade mac and cheese', 3], ['Mac and cheese maison', 3], ['Mac and cheese with brie', 3],
    ['Poulet, assaisonnement cajun', 2], ['Chicken, Italian seasoning', 2], ['Crevettes, assaisonnement cajun', 1],
    ['Garniture à tacos au poulet', 2], ['Lanières pour fajitas au poulet', 2], ['Garniture à sandwich au jambon', 3], ['Trousse à tacos au poisson', 3], ['Half a sandwich with chicken', 2],
    ['Sous-marin au poulet', 2], ['Croque-monsieur au poulet', 2], ['Chicken BLT', 2], ['Grilled cheese au homard', 1], ['Tuna sandwich', 2],
    ['Chicken sandwich spread', 2], ['Ham sandwich spread', 3], ['Hamburger meat', 1], ['Viande à hamburger', 1],
    ['Fettuccine Alfredo', 7], ['Linguine cuites', 7], ['Orzo salad', 7], ['Fusilli au pesto', 7], ['Rigatoni à la viande', 7], ['Olivieri linguine', 1], ['Fettuccine Alfredo au poulet', 2],
    ['Broccoli with lemon seasoning', 3], ['Wings with cajun seasoning', 7], ['Greek yogurt with ranch seasoning', 14], ['Tofu with teriyaki seasoning', 7],
    ['Pain sandwich garni au poulet', 2], ['Pain sandwich jambon fromage', 3], ['Sandwich egg cheese', 3], ['Omelette cheese', 3], ['Burrito bean cheese', 3], ['Nachos supreme with beef and cheese', 3],
    ['Lobster mac & cheese', 1], ['Macaroni au fromage et goberge à saveur de crabe', 7], ['Ravioli aux tomates sèches', 1], ['Raviolis frais aux cèpes séchés', 1], ['Hummus with dried tomatoes', 7], ['Cheesecake with graham crust', 5],
    ['Lean ground hamburger', 1], ['Hamburger haché maigre', 1],
    ['Fresh spaghetti', 1], ['Nouilles udon fraîches', 1], ['Pâtes aux œufs fraîches', 1],
  ])('"%s" stays in the fridge, %i days at most', (name, days) => {
    const [place, kept] = typed(name)
    expect(place).toBe('fridge')
    expect(kept).toBeLessThanOrEqual(days)
  })

  it.each([
    ['Doritos nacho cheese', 'snacks', 90], ['Croustilles saveur cheeseburger', 'snacks', 60], ['Craquelins sandwich au fromage', 'snacks', 90], ['Corn nachos', 'snacks', 90],
    ['Pain sous-marin', 'bakery', 14], ['Pain panini', 'bakery', 14], ['Pain burger au lait', 'bakery', 14], ['Burrito tortillas', 'bakery', 90], ['Burger relish', 'condiments', 365],
    ['Vinaigrette sous-marin', 'condiments', 180], ['Cheesecake mix', 'grains', 365], ['Guacamole mix', 'condiments', 365], ['Macaroni au fromage', 'grains', 730], ['Mac & cheese', 'grains', 730], ['Kraft Mac & Cheese', 'grains', 730], ['Knorr fajita rice', 'grains', 365],
    ['Buns burger', 'bakery', 14], ['Sandwich biscuits', 'snacks', 60], ['Salsa tacos Old El Paso', 'condiments', 365], ['Marinade burger', 'condiments', 365], ['Hamburger dill pickles', 'condiments', 365], ['Nouilles aux œufs frais séchées', 'grains', 365], ['Spaghetti aux tomates fraîches', 'grains', 365],
    ['Taco seasoning', 'condiments', 730],
  ] as const)('"%s" is a product of the pantry', (name, category, days) => {
    expect(shelfLifeDays({ name, category }, 'pantry')).toBeGreaterThanOrEqual(days)
  })

  it('dry mixes stay in the pantry; cheese for burgers keeps like cheese', () => {
    for (const name of ['Waffle mix', 'Mélange à gaufres', 'Cheesecake mix', 'Ravioli secs', 'Dry tortellini', 'Waffle cones']) expect([name, usualPlace(guessCategory(name) ?? 'grains', name, true)]).toEqual([name, 'pantry'])
    for (const name of ['Fromage burger', 'Sandwich cheese', 'Fromage nacho']) expect([name, ...typed(name)]).toEqual([name, 'fridge', 180])
  })

  it('a short matching name does not hide the meat or the fresh pasta', () => {
    const days = (name: string, canonicalName: string, category: Category) => shelfLifeDays({ name, canonicalName, category }, 'fridge')
    expect(days('Sandwich au homard', 'sandwich', 'other')).toBe(1)
    expect(days('Omelette aux crevettes', 'omelette', 'eggs')).toBe(1)
    expect(days('Linguine aux fruits de mer', 'linguine', 'grains')).toBe(1)
    expect(days('Bœuf haché', 'hamburger', 'meat')).toBe(1)
    expect(days('Pâtes fraîches', 'pasta', 'grains')).toBe(1)
    expect(shelfLifeDays({ name: 'Poulet cajun', canonicalName: 'cajun seasoning', category: 'meat' }, 'pantry')).toBe(1)
  })

  it('among the leftovers: a cooked dish has the week, a food typed as itself its own shorter time', () => {
    const left = (name: string) => [name, shelfLifeDays({ name, category: 'leftovers' }, 'fridge')]
    expect(['Spaghetti', 'Spaghetti bolognaise', 'Fettuccine Alfredo'].map(left)).toEqual([['Spaghetti', 7], ['Spaghetti bolognaise', 7], ['Fettuccine Alfredo', 7]])
    expect(['Sauce brune', 'Saumon en conserve', 'Fèves au lard', 'Sauce à spaghetti', 'Pâte de tomate'].map(left)).toEqual([['Sauce brune', 1], ['Saumon en conserve', 1], ['Fèves au lard', 3], ['Sauce à spaghetti', 4], ['Pâte de tomate', 5]])
  })

  it('food for a dish keeps its week among the leftovers', () => {
    for (const name of ['Poulet à fajitas', 'Bœuf haché à tacos', 'Jambon à sandwich']) expect([name, shelfLifeDays({ name, category: 'leftovers' }, 'fridge')]).toEqual([name, 7])
  })

  it('a new name does not add days to a date worked out with an older, longer time', () => {
    const old = fakeItem({ name: 'Sandwich', canonicalName: null, category: 'leftovers', location: 'fridge', addedAt: new Date(2026, 11, 18, 12).toISOString(), expiresOn: '2026-12-25', expiryEstimated: true })
    expect(expiryForChange(old, { name: 'Reste de sandwich' }, new Date(2026, 11, 23, 12)).expiresOn).toBe('2026-12-25')
    // Really another food: its own time, from the day it was added.
    expect(expiryForChange(old, { name: 'Cheddar', category: 'dairy' }, new Date(2026, 11, 23, 12)).expiresOn).toBe('2027-06-16')
  })
})

// From the handoff of 2026-12-23: names that took the date of one word in them.
describe('a food named after another one', () => {
  type Row = [name: string, ...expected: (string | number)[]]
  const typed = (name: string) => {
    const category = guessCategory(name) ?? 'other'
    const place = usualPlace(category, name, true)
    return [category, place, shelfLifeDays({ name, category }, place), shelfLifeDays({ name, category }, 'fridge'), aisleOf(name)]
  }

  it.each<Row>([
    // Breaded and frozen, not the vegetable (60 days in the fridge).
    ...['Onion rings', 'Breaded onion rings', "Rondelles d'oignon", 'Rondelles d’oignons panées'].map((n): Row => [n, 'frozen', 'freezer', 365, 3, 'frozen']),
    ...['Onion ring chips', 'Onion ring flavoured chips', 'Croustilles saveur rondelles d’oignon'].map((n): Row => [n, 'snacks', 'pantry', 60, 60, 'pantry']),
    // Like ice cream, not like the yogurt in the fridge.
    ...['Frozen yogurt', 'Frozen Greek yogurt', 'Yogourt glacé', 'Yogourt grec glacé', 'Yaourt glacé', 'Yogourt glacé aux fraises', 'Yogourt glacé à la vanille', 'Barres glacées au yogourt'].map(
      (n): Row => [n, 'frozen', 'freezer', 180, 3, 'frozen'],
    ),
    // Bread, not butter.
    ...['Pains briochés burger au beurre', 'Pain brioché au beurre', 'Pains à burger briochés au beurre', 'Brioche', 'Brioches au beurre', 'Naan à l’ail et au beurre'].map((n): Row => [n, 'bakery', 'pantry', 14, 14]),
    // The bottle, not the bacon.
    ...['Bacon ranch dressing', 'Kraft Bacon Ranch Salad Dressing', 'Kraft Bacon Ranch Dressing 473 ml', 'Vinaigrette ranch au bacon'].map((n): Row => [n, 'condiments', 'pantry', 180, 21, 'pantry']),
  ])('"%s" is filed under %s and kept in the %s', (name, ...expected) => {
    expect(typed(name).slice(0, expected.length)).toEqual(expected)
  })

  it.each([
    ['Onions', 60], ['Yogurt', 14], ['Yogourt aux fraises', 14], ['Butter', 30], ['Beurre à l’ail', 30], ['Bacon', 7], ['Ranch dressing', 28],
    // Meat or fish in the name still sets the time.
    ['Chicken and onion rings', 2], ['Poulet et rondelles d’oignon', 2], ['Chicken brioche', 2], ['Pain brioché au poulet', 2],
    ['Bacon, ranch dressing', 7], ['Bacon & ranch dressing', 7], ['Bacon with ranch dressing', 7], ['Chicken with bacon ranch dressing', 2], ['Poulet bacon ranch', 2],
    // Found by the review: the meat or the dish wins, in any order.
    ['Naan, poulet au beurre', 2], ['Naan et poulet au beurre', 2], ['Pain, crevettes au beurre', 1], ['Pain farci au poulet au beurre', 2], ['Pain, jambon au beurre', 3],
    ['Burger bacon ranch dressing', 3], ['BLT bacon ranch dressing', 3], ['Club sandwich bacon ranch dressing', 3], ['Wings bacon ranch dressing', 7],
    ['Onion ring chips, ground beef', 1], ['Croustilles rondelles d’oignon et poulet', 2], ['Onion ring chips, ham', 3],
    ['Yogourt glacé et crevettes', 1], ['Frozen yogurt with chicken', 2], ['Frozen yogurt with ground beef', 1], ['Eggs, onion ring chips', 21], ['Meatloaf with onion rings', 7],
    ['Rondelles d’oignon rouge', 60], ['Red onion rings', 60], ['Muffins glacés au yogourt', 14],
  ])('"%s" still keeps %i days in the fridge', (name, days) => {
    expect(typed(name)[3]).toBe(days)
  })

  it('steak with onion rings is still steak in the freezer', () => {
    for (const name of ['Steak, onion rings', 'Steak with onion rings']) expect(shelfLifeDays({ name, category: 'meat' }, 'freezer'), name).toBe(120)
    expect(shelfLifeDays({ name: 'Meatloaf with onion rings', category: 'other' }, 'freezer')).toBe(60)
  })
})

describe('names and places the table must not mix up', () => {
  it('potatoes opened in the pantry keep their date: only food kept for months moves to the fridge', () => {
    const potatoes = fakeItem({ name: 'Potatoes', canonicalName: 'potato', category: 'produce', location: 'pantry', expiresOn: '2027-01-15', expiryEstimated: true })
    const after = expiryForChange(potatoes, { openedOn: '2026-12-20' }, new Date(2026, 11, 20))
    expect(after.expiresOn ?? potatoes.expiresOn).toBe('2027-01-15')
  })

  it('coffee has its own time once opened in the pantry: no advice to put it in the fridge', () => {
    expect(fridgeOnceOpened({ name: 'Coffee', category: 'pantry' as Category })).toBeNull()
  })
})

describe('dates found too late in the review of 2026-12-30 (food safety)', () => {
  const days = (name: string, location: ItemLocation = 'fridge') => shelfLifeDays({ name, category: guessCategory(name) ?? 'other' }, location)

  it.each([
    // Raw meat sold for a dish is the raw meat, not the cooked dish's week.
    ['Viande à tourtière', 1], ['Mélange à pain de viande', 1], ['Meatloaf mix', 1], ['Viande à chili', 1],
    ['Cubes à ragoût', 3], ['Stew meat', 3],
    // French sausages of a meat are raw sausage, not the cut.
    ['Saucisses de porc', 1], ['Saucisses de poulet', 1], ['Saucisse italienne', 1],
    // Variety meats: FoodKeeper's 1 day.
    ['Langue de boeuf', 1], ['Gésiers de poulet', 1], ['Rognons de veau', 1],
    // Meat or fish in bread or with cheese keeps like the meat.
    ['Croissant jambon fromage', 3], ['Quiche jambon fromage', 3], ['Pork buns', 3], ['Ham croissant', 3], ['Lobster roll', 1], ['Tortilla poulet fromage', 2],
    ['California roll', 1], ['Pizza pepperoni', 3],
    // Cooked grains, eggs out of the shell, homemade stock.
    ['Fried rice', 4], ['Riz frit', 4], ['Quinoa salad', 4], ['Blancs d’oeufs', 2], ['Oeufs farcis', 3], ['Egg McMuffin', 3],
    ['Homemade chicken stock', 7], ['Crème de brocoli', 7],
    // Meat and fish the table didn't know: their own short time, not "other".
    ['Ribeye', 3], ['Bavette', 3], ['Merguez', 1], ['Perchaude', 3], ['Octopus', 1], ['Quail', 2],
  ] as const)('"%s" keeps %i days in the fridge', (name, n) => {
    expect(days(name)).toBe(n)
  })

  it('food with meat inside is filed with the meat, in the fridge', () => {
    for (const name of ['Pork buns', 'Ham croissant', 'Croissant jambon fromage']) expect(usualPlace(guessCategory(name)!, name), name).toBe('fridge')
  })

  it('bread for a burger, dry products and plain cheese keep their own time', () => {
    expect(days('Chicken burger buns')).toBe(14)
    expect(findFood('Cheddar fort')?.names[0]).toBe('cheese')
    expect(findFood('Artichoke hearts')?.aisle).not.toBe('meat')
    expect(findFood('Red kidney beans')?.aisle).not.toBe('meat')
  })

  it('an opened can moved to the fridge keeps counting from the day it was opened', () => {
    const can = fakeItem({ name: 'Sauce tomate', category: 'canned', location: 'pantry', addedAt: '2026-12-01T12:00:00Z', openedOn: '2026-12-15', expiryEstimated: true, expiresOn: '2026-12-19' })
    const once = fridgeOnceOpened(can)!
    expect(once).toBeGreaterThan(0)
    const moved = expiryForChange(can, { location: 'fridge' }, today)
    expect(moved.expiresOn).toBe(openedUntil(can, 'pantry', '2026-12-15'))
    expect(moved.expiresOn! <= '2026-12-19').toBe(true)
  })

  it('food already past its date keeps that date when it is moved, to any place (owner, 2026-12-31)', () => {
    const chicken = fakeItem({ name: 'Chicken breast', category: 'meat', location: 'fridge', addedAt: '2026-12-01T12:00:00Z', expiresOn: '2026-12-03', expiryEstimated: true })
    for (const [from, to] of [['fridge', 'pantry'], ['fridge', 'freezer'], ['pantry', 'fridge']] as const)
      expect(expiryForChange({ ...chicken, location: from }, { location: to }, today).expiresOn, `${from} to ${to}`).toBe('2026-12-03')
    // Not past yet: counted again from today, as before.
    expect(expiryForChange({ ...chicken, expiresOn: '2026-12-19' }, { location: 'freezer' }, today).expiresOn).not.toBe('2026-12-19')
  })

  it('food moved out of the Leftovers category loses the leftovers week', () => {
    const beef = fakeItem({ name: 'Bœuf haché', canonicalName: 'leftovers', category: 'leftovers', location: 'fridge', addedAt: '2026-12-18T12:00:00Z', expiresOn: '2026-12-25', expiryEstimated: true })
    expect(shelfLifeDays({ ...beef, category: 'meat' }, 'fridge')).toBe(1)
    expect(expiryForChange(beef, { category: 'meat' }, today).expiresOn).toBe('2026-12-19')
  })
})
