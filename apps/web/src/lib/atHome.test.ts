import { describe, expect, it } from 'vitest'
import { fakeItem } from '../test/fakeServices'
import { atHome, runningOut } from './atHome'

const today = '2026-12-23'
const item = (name: string, p: Parameters<typeof fakeItem>[0] = {}) => fakeItem({ id: name, name, canonicalName: null, ...p })
const at = (name: string, ...items: ReturnType<typeof item>[]) => atHome(name, items, today)

describe('atHome', () => {
  it.each([
    ['Milk', 'Milk 2%', 'milk'],
    ['milk', 'Lait 2 %', 'milk'],
    ['Lait', 'Lait 2 %', 'milk'],
    ['Lait 2 %', 'Lait', null],
    ['Eggs', 'Egg', null],
    ['Œufs', 'Oeufs', 'eggs'],
    ['Chicken', 'Chicken thighs', null],
    ['Poulet', 'Poitrines de poulet', 'chicken breast'],
  ])('%s is %s', (name, have, canonical) => {
    expect(at(name, item(have, { canonicalName: canonical }))).not.toBeNull()
  })

  it.each([
    ['Butter', 'Peanut butter', 'peanut butter'],
    ['Beurre', 'Beurre d’arachide', 'peanut butter'],
    ['Peanut butter', 'Butter', 'butter'],
    ['Chicken', 'Chicken broth', 'chicken broth'],
    ['Poulet', 'Bouillon de poulet', 'chicken broth'],
    ['Milk', 'Coconut milk', 'coconut milk'],
    ['Lait', 'Lait de coco', 'coconut milk'],
    ['Milk', 'Almond milk', 'almond milk'],
    ['Lait', 'Lait d’amande', 'almond milk'],
    ['Milk', 'Chocolate milk', 'milk'],
    ['Lait', 'Lait au chocolat', 'milk'],
    ['Sugar', 'Brown sugar', 'brown sugar'],
    ['Bread', 'Breadcrumbs', 'breadcrumbs'],
  ])('%s is not %s', (name, have, canonical) => {
    expect(at(name, item(have, { canonicalName: canonical }))).toBeNull()
  })

  it('leaves out what is used up, past its date, leftovers or at zero', () => {
    expect(at('Milk', item('Milk', { status: 'used_up' }))).toBeNull()
    expect(at('Milk', item('Milk', { expiresOn: '2026-12-22', expiryEstimated: false }))).toBeNull()
    expect(at('Milk', item('Milk', { quantity: 0 }))).toBeNull()
    expect(at('Rice', item('Rice', { category: 'leftovers', canonicalName: 'leftovers' }))).toBeNull()
  })

  it('adds up two packages, the soonest date and its place first', () => {
    const home = at(
      'Milk',
      item('Milk', { quantity: 1, unit: 'L', expiresOn: '2027-01-05', location: 'pantry' }),
      item('Milk 2%', { quantity: 500, unit: 'mL', expiresOn: '2026-12-28', location: 'fridge' }),
    )
    expect(home).toMatchObject({ amount: { quantity: 1500, unit: 'mL' }, expiresOn: '2026-12-28', place: 'fridge' })
  })

  it('shows the first amount when they can’t be added up', () => {
    const home = at('Milk', item('Milk', { quantity: 1, unit: 'L', expiresOn: '2026-12-28' }), item('Milk 2%', { quantity: 1, unit: 'carton' }))
    expect(home?.amount).toEqual({ quantity: 1, unit: 'L' })
    expect(at('Milk', item('Milk', { quantity: null }))?.amount).toBeNull()
  })
})

describe('runningOut', () => {
  const out = (quantity: string | null, ...items: ReturnType<typeof item>[]) => runningOut({ name: 'Milk', quantity }, items, today)
  const milk = (quantity: number | null, unit: string | null, id = 'Milk') => item(id, { name: 'Milk', quantity, unit })

  it('is true when there is none', () => expect(out('2 L')).toBe(true))

  it('under half of the usual amount is running out', () => {
    expect(out('2 L', milk(900, 'mL'))).toBe(true)
    expect(out('2 L', milk(1, 'L'))).toBe(false)
    expect(out('2 L', milk(500, 'mL', 'a'), milk(500, 'mL', 'b'))).toBe(false)
  })

  it('unknown or incomparable amounts are not', () => {
    expect(out(null, milk(1, 'mL'))).toBe(false)
    expect(out('2 L', milk(null, 'L'))).toBe(false)
    expect(out('2 L', milk(1, null))).toBe(false)
    expect(out('2 L', milk(1, 'carton'))).toBe(false)
    expect(out('a lot', milk(1, 'mL'))).toBe(false)
  })

  it('food in the fridge past a guessed date doesn’t count as enough, in the pantry it does', () => {
    const past = { quantity: 2, unit: 'L', expiresOn: '2026-12-20', expiryEstimated: true, category: 'dairy' as const }
    expect(out('2 L', item('Milk', { ...past, location: 'fridge' }))).toBe(true)
    expect(out('2 L', item('Milk', { ...past, location: 'pantry' }))).toBe(false)
    const fresh = item('Milk 2%', { ...past, location: 'fridge', expiresOn: '2026-12-30' })
    expect(out('2 L', item('Milk', { ...past, location: 'fridge' }), fresh)).toBe(false)
  })

  it('counts pieces and dozens', () => {
    const eggs = (quantity: number, unit: string | null) => [item('Eggs', { quantity, unit })]
    expect(runningOut({ name: 'Eggs', quantity: '12' }, eggs(4, 'pcs'), today)).toBe(true)
    expect(runningOut({ name: 'Eggs', quantity: '12 eggs' }, eggs(8, null), today)).toBe(false)
    expect(runningOut({ name: 'Eggs', quantity: '12' }, eggs(1, 'dozen'), today)).toBe(false)
    expect(runningOut({ name: 'Eggs', quantity: '2 dozen' }, eggs(6, null), today)).toBe(true)
  })
})
