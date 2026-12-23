// Leftovers are a dish, not the food they are named after (evening walkthrough 2026-12-23).
import { describe, expect, it } from 'vitest'
import { leftAfter, parseRecipeAmount, planCooked } from './lib/cooked'
import { keptPortions } from './lib/leftovers'
import { sameFood, withInventory } from './lib/recipes'
import { todayIso } from './lib/inventory'
import { findFood } from './lib/shelfLife'
import { substitutesFor } from './lib/substitutes'
import { fakeItem, fakeRecipe } from './test/fakeServices'

const dish = (name: string) => fakeItem({ id: 'dish', name, canonicalName: 'leftovers', category: 'leftovers', quantity: 2, unit: 'portion' })
const needs = (name: string, itemId: string | null = null) => fakeRecipe({ ingredients: [{ name, quantity: '500 g', status: itemId ? 'have' : 'missing', itemId }] })
const status = (name: string, left: string) => withInventory(needs(name), [dish(left)]).ingredients[0].status

describe('leftovers and ingredients', () => {
  it('a dish named after its ground chicken is not ground chicken, on the card or once cooked', () => {
    const left = dish('Poulet haché crémeux aux épinards')
    const recipe = withInventory(needs('Poulet haché'), [left])
    expect(recipe.ingredients[0]).toMatchObject({ status: 'missing', itemId: null })
    expect(planCooked(recipe, [left])).toEqual([])
    expect(status('Poulet haché', 'Restes : Poulet haché crémeux')).toBe('missing')
    expect(status('poulet cuit', 'Poulet haché crémeux')).toBe('missing')
  })

  it('real ground chicken beside it is the one found', () => {
    const items = [dish('Restes de poulet'), fakeItem({ id: 'raw', name: 'Poulet haché', category: 'meat' })]
    expect(withInventory(needs('Poulet haché'), items).ingredients[0].itemId).toBe('raw')
  })

  it('counts under its own name, as the cooked food asked for, or when the recipe chose it', () => {
    expect(status('Chili', 'Chili')).toBe('have')
    expect(status('riz cuit', 'Restes : riz')).toBe('have')
    expect(status('leftover chicken', 'Chicken')).toBe('have')
    expect(withInventory(needs('Poulet', 'dish'), [dish('Poulet rôti')]).ingredients[0]).toMatchObject({ status: 'have', itemId: 'dish' })
  })

  it('is not offered as a substitute you have', () => {
    const recipe = fakeRecipe({ ingredients: [{ name: 'butter', quantity: '50 g', status: 'missing', itemId: null }] })
    const offered = substitutesFor(recipe.ingredients[0], recipe, [dish('Margarine')], [], 'en')
    expect(offered.length).toBeGreaterThan(0)
    expect(offered.filter((s) => s.have)).toEqual([])
  })
})

describe('a French unit in a recipe', () => {
  it('takes cans off an item kept in "can"', () => {
    const beans = { name: 'Haricots rouges', canonicalName: 'kidney beans', quantity: 4, unit: 'can' }
    expect(leftAfter(beans, parseRecipeAmount('1 conserve')!)).toBe(3)
    expect(leftAfter(beans, parseRecipeAmount('1 boîte')!)).toBe(3)
    expect(leftAfter(beans, parseRecipeAmount('1 pot')!)).toBeNull()
  })
})

describe('the same food in several packages', () => {
  const in2 = (days: number) => todayIso(new Date(Date.now() + days * 86_400_000))
  const beef = (id: string, p: Parameters<typeof fakeItem>[0] = {}) => fakeItem({ id, name: 'Boeuf haché', canonicalName: 'ground beef', category: 'meat', quantity: 500, unit: 'g', expiryEstimated: false, ...p })
  const used = (items: ReturnType<typeof fakeItem>[], expiredToo = false) => planCooked(withInventory(needs('Boeuf haché'), items, expiredToo), items).map((r) => [r.item.id, r.left])

  it('uses the fresh one before the frozen one, whichever was added first', () => {
    const items = [beef('frozen', { location: 'freezer', quantity: 900 }), beef('fresh', { location: 'fridge', expiresOn: in2(2) })]
    expect(used(items)).toEqual([['fresh', 0]])
  })

  it('uses the one to expire first', () => {
    expect(used([beef('undated', { location: 'fridge' }), beef('later', { location: 'fridge', expiresOn: in2(4) }), beef('soon', { location: 'fridge', expiresOn: in2(1) })])).toEqual([['soon', 0]])
  })

  it('a dish already cooked used the good one, then the one past its date, and the freezer last', () => {
    const past = beef('past', { location: 'fridge', expiresOn: in2(-3) })
    expect(used([past, beef('fresh', { location: 'fridge', expiresOn: in2(2) })], true)).toEqual([['fresh', 0]])
    expect(used([past, beef('frozen', { location: 'freezer' })], true)).toEqual([['past', 0]])
    expect(used([past, beef('frozen', { location: 'freezer' })])).toEqual([['frozen', 0]])
    expect(used([past], true)).toEqual([['past', 0]])
  })

  it('the very food named before one that only counts as it, among those as good to use', () => {
    const food = (id: string, name: string, over = {}) => fakeItem({ id, name, category: 'meat', location: 'fridge', expiresOn: in2(4), ...over })
    const chosen = (name: string, ...items: ReturnType<typeof fakeItem>[]) => withInventory(needs(name), items).ingredients[0].itemId
    expect(chosen('Poitrines de poulet', food('any', 'Poulet', { expiresOn: in2(1) }), food('named', 'Poitrines de poulet'))).toBe('named')
    expect(chosen('Riz basmati', food('any', 'Riz', { category: 'grains' }), food('named', 'Riz basmati', { category: 'grains', expiresOn: null }))).toBe('named')
    // Not taken out of the freezer for its name when some is ready in the fridge.
    expect(chosen('Poitrines de poulet', food('any', 'Poulet'), food('named', 'Poitrines de poulet', { location: 'freezer' }))).toBe('any')
  })

  it('counts every container of a leftover dish, the fridge first, not what is past its date', () => {
    const chili = (location: 'fridge' | 'freezer', quantity: number, expiresOn: string | null = in2(3)) => fakeItem({ id: `${location}${quantity}`, name: 'Restes : Chili', category: 'leftovers', location, quantity, unit: 'portion', expiresOn })
    const kept = (...items: ReturnType<typeof fakeItem>[]) => keptPortions(items, (name) => name.includes('Chili'))
    expect(kept(chili('freezer', 4), chili('fridge', 2), chili('fridge', 1))).toEqual({ place: 'fridge', portions: 3 })
    expect(kept(chili('freezer', 4), chili('fridge', 2, in2(-1)))).toEqual({ place: 'freezer', portions: 4 })
    expect(kept(fakeItem({ name: 'Chili', category: 'condiments' }))).toBeNull()
    expect(kept(chili('fridge', 1.1), chili('fridge', 2.2))).toEqual({ place: 'fridge', portions: 3.3 })
  })
})

describe('names in Québec', () => {
  it.each([
    ['Patates', 'Pommes de terre'],
    ['Patates rouges', 'Pommes de terre'],
    ['Steak haché', 'Boeuf haché'],
    ['Blé d’Inde', 'Maïs'],
    ['Yaourt', 'Yogourt'],
    ['Beurre de peanut', 'Beurre d’arachide'],
    ['Melon d’eau', 'Pastèque'],
    ['Bananes', 'Bananes mûres'],
    ['Tomates', 'Tomates mûres'],
    ['Carottes', 'Carottes nantaises'],
  ])('%s and %s are one food', (a, b) => {
    expect(sameFood(a, b)).toBe(true)
    expect(sameFood(b, a)).toBe(true)
  })

  it.each([
    ['Patates', 'Patates douces'],
    ['Pommes de terre', 'Patates douces'],
    ['Pommes', 'Pommes de terre'],
    ['Steak', 'Steak haché'],
    ['Boeuf haché', 'Steak haché de porc'],
    ['Boeuf haché', 'Steak haché végétal'],
    ['Framboises', 'Framboises et mûres'],
    ['Mûres', 'Bananes mûres'],
    ['Pommes de terre', 'Fécule de pomme de terre'],
    ['Bananes', 'Mûres'],
    ['Beurre', 'Beurre de pinottes'],
    ['Beurre', 'Beurre de peanut'],
    ['Melon', 'Melon d’eau'],
    ['Patates', 'Salade de patates'],
  ])('%s and %s are not', (a, b) => {
    expect(sameFood(a, b)).toBe(false)
  })
})

describe('the food table knows the everyday names', () => {
  it.each([
    // Ground meat keeps a day, a steak three.
    ...['Steak haché', 'Steaks hachés maigres', 'Minced beef', 'Bison haché', 'Orignal haché', 'Kefta'].map((n) => [n, 'ground beef']),
    ['Steak', 'beef'],
    ['Dinde hachée', 'ground chicken'],
    ['Beurre de peanuts crémeux', 'peanut butter'],
    ['Beurre de pinottes', 'peanut butter'],
    ['Beurre salé', 'butter'],
    ['Fécule de pomme de terre', 'cornstarch'],
    ['Yaourt nature', 'yogurt'],
    // What comes with raw meat or fish never gives it more time.
    ...['Poulet pinottes', 'Poulet sauce pinottes', 'Poulet mariné yaourt', 'Poulet mariné yogourt', 'Poulet et riz', 'Poulet arachides'].map((n) => [n, 'chicken']),
    ['Porc, sauce aux pinottes', 'pork'],
    ['Crevettes fécule', 'shrimp'],
    ['Steak pinottes', 'beef'],
    ['Saucisses, sauce au yaourt', 'sausage'],
    // Not raw: a broth, a sauce, crackers, a can.
    ['Bouillon de poulet', 'broth carton'],
    ['Steak spice', 'spice'],
  ])('%s is %s', (name, food) => {
    expect(findFood(name)?.names[0]).toBe(food)
  })
})
