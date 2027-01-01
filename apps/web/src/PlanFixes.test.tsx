import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { planCooked } from './lib/cooked'
import { weekMissing } from './lib/plan'
import { dayLabel, nextDays } from './lib/week'
import { createFakeServices, fakeItem, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'
import type { PlannedMeal, Recipe, SavedRecipe } from './services/types'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const [today, tomorrow] = nextDays(2)
const missing = (name: string, quantity: string | null) => ({ name, quantity, status: 'missing' as const, itemId: null })
const saved = (title: string, over: Partial<Recipe> = {}, lastCookedAt: string | null = null): SavedRecipe => ({
  id: `s-${title}`,
  recipe: fakeRecipe({ title, ...over }),
  starred: false,
  createdAt: '2026-12-01T00:00:00Z',
  lastCookedAt,
})
const line = (id: string, day: string, title: string, over: Partial<PlannedMeal> = {}): PlannedMeal => ({ id, day, savedId: `s-${title}`, meal: 'supper', leftovers: false, ...over })
const week = (plan: PlannedMeal[], recipes: SavedRecipe[], usual: number | null = null, metric: 'en' | null = 'en') =>
  weekMissing(plan, new Map(recipes.map((s) => [s.id, s])), [], usual, metric, today).map((l) => [l.name, l.quantity])

describe('week plan: leftovers for lunch', () => {
  it('opens and counts a supper at the usual portions + 2 when the next lunch is its leftovers', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    await fake.services.households.update('h1', { defaultServings: 4 })
    fake.state.savedRecipes = [saved('Stew', { servings: 4, ingredients: [missing('Beef', '400 g')] })]
    fake.state.mealPlan = [line('p1', today, 'Stew'), line('p2', tomorrow, 'Stew', { meal: 'lunch', leftovers: true })]
    renderApp(fake.services, '/recipes/week')
    const section = await screen.findByRole('region', { name: dayLabel(today, 'en') })
    fireEvent.click(within(section).getByRole('button', { name: /^Supper Stew/ }))
    const card = within(section).getByRole('article', { name: 'Stew' })
    expect(within(card).getByText('6 servings')).toBeInTheDocument()
    expect(within(card).getByText('Beef (600 g)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 missing item' }))
    await waitFor(() => expect(fake.state.shoppingItems.map((i) => i.quantity)).toEqual(['600 g']))
  })
})

describe('week plan: the meal a recipe is planned on', () => {
  const lunch = fakeRecipe({ title: 'Wrap', mealType: 'lunch' })

  it('Plan it uses the recipe’s own meal', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'chicken', name: 'Chicken', location: 'fridge' }] })
    fake.state.recipeAnswers = [[lunch]]
    renderApp(fake.services, '/recipes')
    const card = await screen.findByRole('article', { name: 'Wrap' })
    fireEvent.click(within(card).getByRole('button', { name: 'Plan it' }))
    fireEvent.click(within(card).getByRole('button', { name: dayLabel(tomorrow, 'en', true) }))
    await waitFor(() => expect(fake.state.mealPlan.map((p) => p.meal)).toEqual(['lunch']))
  })

  it('the Add a meal form shows the recipe’s meal until the person picks one', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.savedRecipes = [saved('Apple oats', { mealType: 'breakfast' }), saved('Wrap', { mealType: 'lunch' })]
    renderApp(fake.services, '/recipes/week')
    fireEvent.click(await screen.findByRole('button', { name: 'Add a meal' }))
    const meal = screen.getByRole('combobox', { name: 'Which meal' })
    const recipe = screen.getByRole('combobox', { name: 'Recipe' })
    expect(meal).toHaveValue('breakfast')
    fireEvent.change(recipe, { target: { value: 's-Wrap' } })
    expect(meal).toHaveValue('lunch')
    fireEvent.change(meal, { target: { value: 'supper' } })
    fireEvent.change(recipe, { target: { value: 's-Apple oats' } })
    expect(meal).toHaveValue('supper')
  })
})

describe('week plan: what is missing', () => {
  it('leaves out today’s meal once cooked today, not the same recipe on another day', () => {
    const recipes = [saved('Soup', { ingredients: [missing('Leek', '1')] }, new Date().toISOString()), saved('Pie', { ingredients: [missing('Lime', '2')] }, '2020-01-01T12:00:00Z')]
    expect(week([line('p1', today, 'Soup'), line('p2', today, 'Pie')], recipes)).toEqual([['Lime', '2']])
    expect(week([line('p1', tomorrow, 'Soup')], recipes)).toEqual([['Leek', '1']])
  })

  it('joins the amounts of a food two meals miss, in metric or as written', () => {
    const recipes = [saved('A', { ingredients: [missing('Flour', '200 g')] }), saved('B', { ingredients: [missing('flour', '1 cup')] })]
    const plan = [line('p1', today, 'A'), line('p2', tomorrow, 'B')]
    expect(week(plan, recipes)).toEqual([['Flour', '200 g + 250 mL']])
    expect(week(plan, recipes, null, null)).toEqual([['Flour', '200 g + 1 cup']])
    expect(week([line('p1', today, 'A'), line('p2', tomorrow, 'A')], recipes)).toEqual([['Flour', '200 g + 200 g']])
  })

  it('never goes past the 40 characters a list line holds', () => {
    const recipes = [saved('A', { ingredients: [missing('Flour', '200 grams, sifted')] })]
    const plan = nextDays(3).map((d, n) => line(`p${n}`, d, 'A'))
    const [[, quantity]] = week(plan, recipes)
    expect(quantity).toBe('200 grams, sifted + 200 grams, sifted +…')
    expect(quantity!.length).toBeLessThanOrEqual(40)
  })
})

describe('I made it: two containers of one food', () => {
  const milk = (id: string, quantity: number, unit = 'L', name = 'Milk') => fakeItem({ id, name, quantity, unit })
  const milkRecipe = (quantity: string) => fakeRecipe({ ingredients: [{ name: 'Milk', quantity, status: 'have', itemId: 'a' }] })
  const left = (quantity: string, inventory: ReturnType<typeof milk>[]) => planCooked(milkRecipe(quantity), inventory).map((r) => [r.item.id, r.left])

  it('takes what the first does not hold from the next, never below 0', () => {
    expect(left('1.5 L', [milk('a', 1), milk('b', 1)])).toEqual([['a', 0], ['b', 0.5]])
    expect(left('1500 ml', [milk('a', 1), milk('b', 1000, 'ml')])).toEqual([['a', 0], ['b', 500]])
    expect(left('5 L', [milk('a', 1), milk('b', 1), milk('c', 1)])).toEqual([['a', 0], ['b', 0], ['c', 0]])
  })

  it('leaves alone another food, or units that don’t compare', () => {
    expect(left('1.5 L', [milk('a', 1), milk('b', 1, 'L', 'Chocolate milk')])).toEqual([['a', 0]])
    expect(left('1.5 L', [milk('a', 1), milk('b', 1, 'pcs')])).toEqual([['a', 0]])
    expect(left('1 L', [milk('a', 1), milk('b', 1)])).toEqual([['a', 0]])
  })
})

describe('week plan: a supper made from leftovers (owner report 2026-12-31)', () => {
  it('counts what is missing for the servings the leftovers make, not the usual ones', () => {
    const rice = saved('Fried rice', { servings: 2, ingredients: [{ name: 'Restes : Riz frit', quantity: '2 portion', status: 'have', itemId: 'rice' }, missing('Green onion', '2')] })
    const items = [fakeItem({ id: 'rice', name: 'Restes : Riz frit', category: 'leftovers', quantity: 2, unit: 'portion', location: 'fridge' })]
    const list = weekMissing([line('p1', today, 'Fried rice')], new Map([[rice.id, rice]]), items, 4, 'en', today)
    expect(list.map((l) => [l.name, l.quantity])).toEqual([['Green onion', '2']])
  })
})
