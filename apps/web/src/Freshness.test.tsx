import { describe, expect, it } from 'vitest'
import { dietHash, dislikesHash, keptForDiet } from './lib/chefPick'
import { mergeDetected, photoOperations, rematch } from './lib/proposals'
import { withInventory } from './lib/recipes'
import { shelfLifeDays } from './lib/shelfLife'
import type { Category, ProposedItem } from './services/types'
import { fakeItem, fakeRecipe } from './test/fakeServices'

const days = (name: string, canonicalName: string | null = 'leftovers', category: Category = 'leftovers') =>
  shelfLifeDays({ name, canonicalName, category }, 'fridge')

describe('leftovers keeping time', () => {
  it('a week for a cooked meal’s leftovers', () => {
    for (const name of ['Leftovers: soup', 'Restes : soupe', 'Chili', 'Mom’s Tuesday dish', 'Lasagna', 'Pulled pork', 'Chicken curry']) expect(days(name), name).toBe(7)
  })

  it('a food typed as itself keeps its shorter time', () => {
    expect([days('Egg salad'), days('Chicken salad'), days('Quiche'), days('Potato salad')]).toEqual([3, 3, 3, 3])
    expect([days('Cooked rice'), days('Tuna salad'), days('Salade aux œufs maison')]).toEqual([4, 3, 3])
    // The owner's week is for cooked meals, soup included.
    expect([days('Soup'), days('Broccoli soup'), days('Cooked chicken')]).toEqual([7, 7, 3])
    // The AI's simple name counts when it is a prepared food, not an ingredient.
    expect([days('Lunch bowl', 'egg salad'), days('Pulled pork', 'pork')]).toEqual([3, 7])
  })

  it('nothing in Leftovers gets more than the week, whatever the AI called it', () => {
    expect([days('Rice', 'rice'), days('Cheese sauce', 'cheese sauce')]).toEqual([7, 7])
    expect(shelfLifeDays({ name: 'Rice', canonicalName: 'rice', category: 'leftovers' }, 'freezer')).toBe(60)
  })
})

it('ready-to-eat food takes the time once opened', () => {
  const of = (name: string) => shelfLifeDays({ name, category: 'other' }, 'fridge')
  expect([of('Hummus'), of('Deli meat'), of('Smoked salmon'), of('Pesto'), of('Hot dogs'), of('Pastrami'), of('Caviar')]).toEqual([7, 3, 14, 3, 7, 3, 2])
})

const bought: ProposedItem = {
  name: 'Lait 2 %', canonicalName: 'milk', category: 'dairy', quantity: 4, unit: 'L', location: 'fridge',
  confidence: 0.9, couldFreeze: false, question: null, choices: [], matchId: 'milk', photo: 0, bought: true,
  price: { amount: 6.49, per: 'item' },
}

it('two identical receipt lines add up, keeping the price of one', () => {
  const merged = mergeDetected([[bought, { ...bought, matchId: null }]], new Set([0]))
  expect(merged).toMatchObject([{ quantity: 8, unit: 'L', price: { amount: 6.49, per: 'item' }, matchId: 'milk' }])
  const inventory = [fakeItem({ id: 'milk', name: 'Lait 2 %', quantity: 1, unit: 'L' })]
  expect(photoOperations(merged.map((i) => ({ ...i, key: 'd0', include: true, answered: false })), inventory)).toMatchObject([
    { kind: 'update', id: 'milk', patch: { quantity: 9, unit: 'L' } },
  ])
})

const leftChili = fakeItem({ id: 'chili', name: 'Leftovers: chili', canonicalName: 'leftovers', category: 'leftovers' })
const status = (name: string, item = leftChili, expiredToo = false) =>
  withInventory(fakeRecipe({ ingredients: [{ name, quantity: null, status: 'missing', itemId: null }] }), [item], expiredToo).ingredients[0].status

it('the key all leftovers share matches no dish', () => {
  expect(status('Leftover lasagna')).toBe('missing')
  expect(rematch({ location: 'fridge' }, 'Leftovers', [leftChili])).toBeNull()
})

it('expired food is not "have", except for a dish already cooked', () => {
  const old = fakeItem({ id: 'ham', name: 'Ham', expiresOn: '2000-01-01' })
  expect(status('Ham', old)).toBe('missing')
  expect(status('Ham', old, true)).toBe('have')
  // A date the app only guessed: meat still counts as expired, an onion or frozen meat doesn't.
  const guessed = (over: object) => status('Ham', fakeItem({ id: 'ham', name: 'Ham', expiresOn: '2000-01-01', expiryEstimated: true, ...over }))
  expect([guessed({ category: 'meat' }), guessed({ category: 'produce' }), guessed({ category: 'meat', location: 'freezer' })]).toEqual(['missing', 'have', 'have'])
})

it('a kept answer is read only for the diet it was made for', () => {
  expect(dietHash(' vegetarian ')).toBe('d2cc9629')
  expect(keptForDiet('suggest::supper::::en', null)).toBe(true)
  expect(keptForDiet('suggest::supper::::en', 'vegetarian')).toBe(false)
  expect(keptForDiet(`suggest::supper::::en:diet-${dietHash('vegetarian')}`, 'vegetarian')).toBe(true)
  expect(keptForDiet(`suggest::supper::::en:diet-${dietHash('vegetarian')}`, null)).toBe(false)
  // Foods the household doesn't like: the same value as in the function's test, in any order.
  expect(dislikesHash(['Olives', 'Pâté'])).toBe(dislikesHash(['pate', 'olives']))
  const key = `suggest::supper::::en:no-${dislikesHash(['Olives'])}`
  expect([keptForDiet(key, null, ['olives']), keptForDiet(key, null), keptForDiet(key, null, ['Peas']), keptForDiet('suggest::supper::::en', null, ['Olives'])]).toEqual([true, false, false, false])
})
