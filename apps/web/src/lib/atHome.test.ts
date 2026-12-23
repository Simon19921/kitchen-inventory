import { describe, expect, it } from 'vitest'
import { fakeItem } from '../test/fakeServices'
import i18n from '../i18n'
import { amountAtHome, atHome, notCounted, runningOut } from './atHome'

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
    ['Pain', 'Pain brun', 'brown bread'],
    ['Bread', 'Brown bread', 'brown bread'],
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
    ['Sucre', 'Cassonade', 'brown sugar'],
    ['Bread', 'Breadcrumbs', 'breadcrumbs'],
  ])('%s is not %s', (name, have, canonical) => {
    expect(at(name, item(have, { canonicalName: canonical }))).toBeNull()
  })

  it.each([
    ['Lait', 'Milk 2%'],
    ['Milk', 'Lait 2 %'],
    ['Œufs', 'Large eggs'],
    ['Pommes de terre', 'Potato'],
    ['Potatoes', 'Patates'],
    ['Poulet', 'Chicken thighs'],
    ['Turkey', 'Dinde'],
    ['Turkey', 'Dindon'],
    ['Fromage à la crème', 'Cream cheese'],
    ['Cassonade', 'Brown sugar'],
    ['Fraises', 'Strawberry'],
    ['Fraises', 'Strawberries'],
    ['Cherry', 'Cerises'],
  ])('%s finds %s, typed by hand in the other language', (name, have) => {
    expect(at(name, item(have))).not.toBeNull()
  })

  it.each([
    ['Lait', 'Coconut milk'],
    ['Lait', 'Chocolate milk'],
    ['Beurre', 'Peanut butter'],
    ['Fromage', 'Cream cheese'],
    ['Sucre', 'Brown sugar'],
    ['Pêches', 'Pears'],
    ['Pommes', 'Potatoes'],
    ['Pommes', 'Apple juice'],
    ['Poivre', 'Peppers'],
    ['Raisins', 'Grapes'],
    ['Pâté', 'Pasta'],
    ['Poulet', 'Chicken broth'],
    ['Pain', 'Breadcrumbs'],
    ['Eau', 'Coconut water'],
  ])('%s is not %s, typed by hand in the other language', (name, have) => {
    expect(at(name, item(have))).toBeNull()
  })

  it('leaves out what is used up, past its date, leftovers or at zero', () => {
    expect(at('Milk', item('Milk', { status: 'used_up' }))).toBeNull()
    expect(at('Milk', item('Milk', { expiresOn: '2026-12-22', expiryEstimated: false }))).toBeNull()
    expect(at('Milk', item('Milk', { quantity: 0 }))).toBeNull()
    expect(at('Rice', item('Rice', { category: 'leftovers', canonicalName: 'leftovers' }))).toBeNull()
  })

  it('adds up two packages in one place; several places stay apart, the soonest date first', () => {
    const home = at(
      'Milk',
      item('Milk', { quantity: 1, unit: 'L', expiresOn: '2027-01-05', location: 'pantry' }),
      item('Milk 2%', { quantity: 500, unit: 'mL', expiresOn: '2026-12-28', location: 'fridge' }),
      item('Milk 1%', { quantity: 1, unit: 'L', expiresOn: '2026-12-29', location: 'fridge' }),
    )
    expect(home).toMatchObject({
      expiresOn: '2026-12-28',
      places: [
        { place: 'fridge', amounts: [{ quantity: 1500, unit: 'mL' }] },
        { place: 'pantry', amounts: [{ quantity: 1, unit: 'L' }] },
      ],
    })
  })

  const said = (name: string, ...items: ReturnType<typeof item>[]) => amountAtHome(at(name, ...items)!, i18n.t, i18n.resolvedLanguage ?? 'en')

  it('says every amount, also those that can’t be added up, with the place when there are several', async () => {
    const bag = item('Pain', { canonicalName: 'bread', quantity: 0.5, unit: 'bag', location: 'pantry', expiresOn: '2027-01-01' })
    const frozen = (p: Parameters<typeof fakeItem>[0] = {}) => item('Pain brun', { canonicalName: 'brown bread', quantity: 1, unit: null, location: 'freezer', ...p })
    expect(said('Pain', bag, frozen())).toBe('½ bag (pantry) + 1 (freezer)')
    expect(said('Pain', bag, frozen({ unit: 'bag' }))).toBe('½ bag (pantry) + 1 bag (freezer)')
    expect(said('Pain', bag, frozen({ quantity: null }))).toBe('½ bag (pantry) + freezer')
    expect(said('Pain', frozen())).toBe('1')
    const milk = item('Milk', { quantity: 1, unit: 'L', expiresOn: '2026-12-28' })
    expect(said('Milk', milk, item('Milk 2%', { quantity: 1, unit: 'carton' }))).toBe('1 L + 1 carton')
    expect(said('Milk', milk, item('Milk 2%', { quantity: null }))).toBe('1 L + more')
    expect(said('Milk', item('Milk', { quantity: null }))).toBe('')
    await i18n.changeLanguage('fr-CA')
    expect(said('Pain', bag, frozen())).toBe('½ sac (garde-manger) + 1 (congélateur)')
    await i18n.changeLanguage('en')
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

describe('a food that counts only under its own name', () => {
  const have = [item('Pain', { canonicalName: 'bread' }), item('Pain fesse', { canonicalName: 'bread' })]
  const exact = ['Pain fesse']
  const names = (found: { name: string }[] | undefined) => found?.map((i) => i.name)

  it('counts only for that name, whatever the plural or accents', () => {
    expect(names(atHome('Pain', have, today, exact)?.items)).toEqual(['Pain'])
    expect(names(atHome('Pains fesses', have, today, exact)?.items)).toContain('Pain fesse')
    expect(names(notCounted('Pain', have, exact, today))).toEqual(['Pain fesse'])
    expect(notCounted('Pain fesse', have, exact, today)).toEqual([])
  })

  it('leaves a regular running out when it is all there is', () => {
    expect(runningOut({ name: 'Pain', quantity: null }, [have[1]], today)).toBe(false)
    expect(runningOut({ name: 'Pain', quantity: null }, [have[1]], today, exact)).toBe(true)
  })
})
