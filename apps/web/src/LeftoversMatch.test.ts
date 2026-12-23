// Leftovers are a dish, not the food they are named after (evening walkthrough 2026-12-23).
import { describe, expect, it } from 'vitest'
import { leftAfter, parseRecipeAmount, planCooked } from './lib/cooked'
import { withInventory } from './lib/recipes'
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
