// Review fixes (2026-12-22): a recipe card stays under the person while it is used.
import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { nextDays } from './lib/week'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'
import type { SavedRecipe } from './services/types'

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const chicken = { name: 'Chicken', quantity: '1', status: 'have' as const, itemId: 'chicken' }
const leek = { name: 'Leek', quantity: '1', status: 'missing' as const, itemId: null }
const make = () =>
  createFakeServices({ signedIn: true, household: true, items: [{ id: 'chicken', name: 'Chicken', location: 'fridge', quantity: 2, unit: 'pcs' }] })
const saved = (title: string, ingredients: SavedRecipe['recipe']['ingredients'] = [chicken]): SavedRecipe => ({
  id: `s-${title}`,
  starred: false,
  createdAt: '2026-12-01T00:00:00Z',
  recipe: fakeRecipe({ title, ingredients, steps: ['Cook it.'] }),
})

describe('pull to refresh', () => {
  it('is not set off by a swipe inside cooking mode', async () => {
    const fake = make()
    renderApp(fake.services, '/recipes')
    fireEvent.click((await screen.findAllByRole('button', { name: 'Cooking mode' }))[0])
    const dialog = screen.getByRole('dialog')
    const asked = fake.state.recipeCalls.length
    fireEvent.touchStart(dialog, { touches: [{ clientY: 200 }] })
    fireEvent.touchEnd(dialog, { changedTouches: [{ clientY: 500 }] })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(fake.state.recipeCalls).toHaveLength(asked)
  })
})

describe('an open card stays', () => {
  it('after I made it takes it out of “You have everything”, until it is folded', async () => {
    const fake = make()
    fake.state.savedRecipes = [saved('Roast')]
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('radio', { name: /have/i }))
    const row = await screen.findByRole('button', { name: /^Roast/ })
    fireEvent.click(row)
    fireEvent.click(screen.getByRole('button', { name: 'I made it' }))
    fireEvent.click(screen.getByRole('button', { name: 'All used: Chicken' }))
    fireEvent.click(screen.getByRole('button', { name: 'Update the inventory' }))
    expect(await screen.findByText('Did you like it?')).toBeInTheDocument()
    await waitFor(() => expect(fake.state.items).toHaveLength(0))
    expect(screen.getByRole('article', { name: 'Roast' })).toBeInTheDocument()
    fireEvent.click(row)
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Roast/ })).not.toBeInTheDocument())
  })

  it('in its section when starred, and moves once folded', async () => {
    const fake = make()
    fake.state.savedRecipes = [saved('Roast')]
    renderApp(fake.services, '/recipes/saved')
    const row = await screen.findByRole('button', { name: /^Roast/ })
    fireEvent.click(row)
    const card = screen.getByRole('article', { name: 'Roast' })
    fireEvent.click(within(card).getByRole('button', { name: 'Favorite' }))
    await waitFor(() => expect(fake.state.savedRecipes[0].starred).toBe(true))
    expect(screen.getByRole('article', { name: 'Roast' })).toBe(card)
    expect(screen.queryByRole('region', { name: 'Your favorites' })).not.toBeInTheDocument()
    fireEvent.click(row)
    expect(await screen.findByRole('region', { name: 'Your favorites' })).toBeInTheDocument()
  })

  it('in cooking mode when the other phone leaves it 2 things to buy', async () => {
    localStorage.setItem('recipeFilters', JSON.stringify({ meal: 'supper', oneToBuy: true }))
    const fake = make()
    fake.state.recipeAnswers = [['One', 'Two'].map((title) => fakeRecipe({ title, ingredients: [chicken, leek] }))]
    renderApp(fake.services, '/recipes')
    fireEvent.click((await screen.findAllByRole('button', { name: 'Cooking mode' }))[0])
    act(() => fake.remoteChange({ type: 'remove', id: 'chicken' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // The card nobody was using follows the filter.
    expect(screen.queryByRole('article', { name: 'Two', hidden: true })).not.toBeInTheDocument()
  })
})

it('week plan: a second tap does not add the missing items again', async () => {
  const fake = make()
  fake.state.savedRecipes = [saved('Stew', [leek])]
  fake.state.mealPlan = [{ id: 'p1', day: nextDays()[1], savedId: 's-Stew', meal: 'supper', leftovers: false }]
  renderApp(fake.services, '/recipes/week')
  fireEvent.click(await screen.findByRole('button', { name: 'Add 1 missing item for the week' }))
  expect(await screen.findByText('The missing items are all on your shopping list.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /missing item/ })).not.toBeInTheDocument()
  expect(fake.state.shoppingItems.map((i) => i.name)).toEqual(['Leek'])
})

it('removing a planned recipe says its meals go too, and can be cancelled', async () => {
  const fake = make()
  fake.state.savedRecipes = [saved('Stew')]
  fake.state.mealPlan = [{ id: 'p1', day: nextDays()[1], savedId: 's-Stew', meal: 'supper', leftovers: false }]
  renderApp(fake.services, '/recipes/saved')
  fireEvent.click(await screen.findByRole('button', { name: /^Stew/ }))
  fireEvent.click(screen.getByRole('button', { name: 'More' }))
  fireEvent.click(screen.getByRole('button', { name: 'Remove from saved' }))
  expect(await screen.findByText(/planned meals leave the week plan too/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(fake.state.savedRecipes).toHaveLength(1)
})

it('week plan: a plan still being made shows on return and cannot be started twice', async () => {
  const fake = make()
  const suggest = fake.services.recipes.suggest
  let release = () => {}
  const wait = new Promise<void>((r) => (release = r))
  let calls = 0
  fake.services.recipes.suggest = async (...args) => {
    if (args[1].mode === 'plan') calls++
    if (args[1].mode === 'plan') await wait
    return suggest(...args)
  }
  fake.state.savedRecipes = [saved('Stew')]
  renderApp(fake.services, '/recipes/week')
  fireEvent.click(await screen.findByRole('button', { name: 'Make the plan' }))
  fireEvent.click(screen.getByRole('button', { name: 'Back' }))
  fireEvent.click(await screen.findByRole('link', { name: /Week plan/ }))
  const button = await screen.findByRole('button', { name: /Making the plan/ })
  expect(button).toBeDisabled()
  expect(calls).toBe(1)
  await act(async () => release())
  // The page open now says how it went.
  expect(await screen.findByText(/meals planned/)).toBeInTheDocument()
})

it('cooking ticks are cleared once “I made it” is saved', async () => {
  const fake = make()
  fake.state.savedRecipes = [saved('Roast')]
  renderApp(fake.services, '/recipes/saved')
  fireEvent.click(await screen.findByRole('button', { name: /^Roast/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Cooking mode' }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('checkbox', { name: /Cook it/ }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'I made it' }))
  fireEvent.click(screen.getByRole('button', { name: 'Update the inventory' }))
  await screen.findByText('Did you like it?')
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cooking mode' }))
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Steps 0/1' })).toBeInTheDocument()
})
