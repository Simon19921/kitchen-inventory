import { describe, expect, it } from 'vitest'
import { forHousehold, scaleQuantity, scaleRecipe } from './lib/scale'
import { fakeRecipe } from './test/fakeServices'
import type { Recipe } from './services/types'

describe('scaling an amount', () => {
  it('kitchen measures and counts become fractions a cook can measure', () => {
    expect(scaleQuantity('1/2 cup', 3)).toBe('1 ½ cup')
    expect(scaleQuantity('1 ½ tasse', 2)).toBe('3 tasse')
    expect(scaleQuantity('2 eggs', 0.5)).toBe('1 eggs')
    expect(scaleQuantity('3 carrots', 0.5)).toBe('1 ½ carrots')
    expect(scaleQuantity('1 tsp salt', 1 / 3)).toBe('⅓ tsp salt')
    expect(scaleQuantity('¼ c. à thé', 0.5)).toBe('⅛ c. à thé')
    expect(scaleQuantity('1 1/2 cups', 2)).toBe('3 cups')
  })

  it('"1-1/2" is a mixed number, not a range', () => {
    expect(scaleQuantity('1-1/2 cups', 2)).toBe('3 cups')
    expect(scaleQuantity('1-½ cups', 2)).toBe('3 cups')
    expect(scaleQuantity('1-2 cups', 2)).toBe('2-4 cups')
    expect(scaleQuantity('1/2-3/4 cup', 2)).toBe('1-1 ½ cup')
  })

  it('grams and millilitres are rounded; a French comma stays a comma', () => {
    expect(scaleQuantity('200 g', 1.5)).toBe('300 g')
    expect(scaleQuantity('454 g', 0.5)).toBe('225 g')
    expect(scaleQuantity('250 ml', 3)).toBe('750 ml')
    expect(scaleQuantity('1,5 kg', 0.5)).toBe('0,8 kg')
    expect(scaleQuantity('125 ml', 1 / 3)).toBe('42 ml')
  })

  it('ranges scale both ends; no number, no change', () => {
    expect(scaleQuantity('2-3 carrots', 2)).toBe('4-6 carrots')
    expect(scaleQuantity('2 à 3 gousses', 2)).toBe('4 à 6 gousses')
    expect(scaleQuantity('to taste', 2)).toBe('to taste')
    expect(scaleQuantity('au goût', 2)).toBe('au goût')
    expect(scaleQuantity(null, 2)).toBeNull()
    expect(scaleQuantity('2 tomatoes', 2)).toBe('4 tomatoes')
  })
})

describe('scaling a recipe', () => {
  const recipe: Recipe = {
    title: 'Omelette',
    mealType: 'breakfast',
    minutes: 10,
    difficulty: 'easy',
    servings: 2,
    ingredients: [
      { name: 'Eggs', quantity: '4', status: 'have', itemId: 'i1' },
      { name: 'Milk', quantity: '60 ml', status: 'missing', itemId: null },
      { name: 'Salt', quantity: null, status: 'staple', itemId: null },
    ],
    steps: ['Beat', 'Cook'],
    source: null,
  }

  it('scales every amount and the servings; the rest is the same', () => {
    const four = scaleRecipe(recipe, 4)
    expect(four.servings).toBe(4)
    expect(four.ingredients.map((g) => g.quantity)).toEqual(['8', '120 ml', null])
    expect(four.ingredients[1].status).toBe('missing')
    expect(four.steps).toBe(recipe.steps)
    expect(scaleRecipe(recipe, 2)).toBe(recipe)
  })
})

describe('forHousehold', () => {
  const recipe = { ...fakeRecipe({ servings: 2 }), ingredients: [{ name: 'Rice', quantity: '1 cup', status: 'have' as const, itemId: 'r' }] }
  it('scales to the household’s portions, or keeps the recipe as written', () => {
    expect(forHousehold(recipe, 4).ingredients[0].quantity).toBe('2 cup')
    expect(forHousehold(recipe, null)).toBe(recipe)
    expect(forHousehold({ ...recipe, servings: 0 }, 4).servings).toBe(0)
  })
})
