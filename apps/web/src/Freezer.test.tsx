import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import i18n from './i18n'
import { createFakeServices, fakeItem, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'
import { nextDays } from './lib/week'
import { frozenIngredients } from './lib/recipes'
import type { SavedRecipe } from './services/types'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const food = [
  { id: 'beef', name: 'Ground beef', location: 'freezer' as const },
  { id: 'peas', name: 'Peas', location: 'freezer' as const },
  { id: 'chicken', name: 'Chicken', location: 'fridge' as const },
]
const beef = { name: 'Ground beef', quantity: '500 g', status: 'have' as const, itemId: 'beef' }
const chicken = { name: 'Chicken', quantity: '500 g', status: 'have' as const, itemId: 'chicken' }
const peas = { name: 'Peas', quantity: '1 cup', status: 'have' as const, itemId: 'peas' }
const saved = (title: string, ingredients: SavedRecipe['recipe']['ingredients']): SavedRecipe => ({
  id: `s-${title}`,
  recipe: fakeRecipe({ title, ingredients }),
  starred: false,
  createdAt: '2026-12-01T00:00:00Z',
})

describe('food from the freezer', () => {
  it('only what the household has in the freezer counts', () => {
    const r = fakeRecipe({ ingredients: [beef, chicken, { name: 'Leek', quantity: '1', status: 'missing', itemId: null }] })
    expect(frozenIngredients(r, food.map((f) => fakeItem(f)))).toEqual(['Ground beef'])
  })

  it('a recipe card says what comes from the freezer and how to thaw it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Shepherd’s pie', [beef, chicken])]
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Shepherd’s pie/ }))
    const card = screen.getByRole('article', { name: 'Shepherd’s pie' })
    expect(within(card).getByText('Ground beef (500 g), in the freezer')).toBeInTheDocument()
    expect(within(card).getByText('Chicken (500 g)')).toBeInTheDocument()
    expect(within(card).getByText('From the freezer: Ground beef').parentElement).toHaveTextContent('Thaw in the fridge the day before, or the same day in cold water or the microwave.')
  })

  it('Home says what today’s meals take from the freezer, and what to take out tonight for tomorrow', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    const [today, tomorrow] = nextDays(2)
    fake.state.savedRecipes = [saved('Shepherd’s pie', [beef, chicken]), saved('Pea soup', [peas]), saved('Chicken bowl', [chicken]), saved('Beef tacos', [beef])]
    fake.state.mealPlan = [
      { id: 'p1', day: today, savedId: 's-Shepherd’s pie', meal: 'supper', leftovers: false },
      { id: 'p2', day: tomorrow, savedId: 's-Pea soup', meal: 'supper', leftovers: false },
      { id: 'p3', day: tomorrow, savedId: 's-Chicken bowl', meal: 'breakfast', leftovers: false },
      // Leftovers were cooked the day before: nothing to take out.
      { id: 'p4', day: tomorrow, savedId: 's-Beef tacos', meal: 'lunch', leftovers: true },
    ]
    renderApp(fake.services, '/')
    const section = await screen.findByRole('region', { name: 'On the menu today' })
    expect(within(section).getByRole('link', { name: /Shepherd’s pie/ })).toHaveTextContent('From the freezer: Ground beef')
    expect(within(section).getByText('For tomorrow, take out of the freezer tonight: Peas')).toBeInTheDocument()
  })

  it('with nothing planned today, the reminder for tomorrow still shows, in French too', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Beef tacos', [beef])]
    fake.state.mealPlan = [{ id: 'p1', day: nextDays(2)[1], savedId: 's-Beef tacos', meal: 'supper', leftovers: false }]
    renderApp(fake.services, '/')
    const section = await screen.findByRole('region', { name: 'For tomorrow' })
    expect(within(section).getByText('For tomorrow, take out of the freezer tonight: Ground beef')).toBeInTheDocument()
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByText('Pour demain, à sortir du congélateur ce soir : Ground beef')).toBeInTheDocument()
  })
})

describe('food from the freezer: the week plan', () => {
  it('each planned meal says what it takes from the freezer, except leftovers', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    const [, , later] = nextDays(3)
    fake.state.savedRecipes = [saved('Beef tacos', [beef]), saved('Chicken bowl', [chicken])]
    fake.state.mealPlan = [
      { id: 'p1', day: later, savedId: 's-Beef tacos', meal: 'supper', leftovers: false },
      { id: 'p2', day: later, savedId: 's-Chicken bowl', meal: 'lunch', leftovers: false },
    ]
    renderApp(fake.services, '/recipes/week')
    const tacos = await screen.findByRole('button', { name: /^Supper Beef tacos/ })
    expect(tacos).toHaveTextContent('From the freezer: Ground beef')
    expect(screen.getByRole('button', { name: /^Lunch Chicken bowl/ })).not.toHaveTextContent('From the freezer')
  })
})
