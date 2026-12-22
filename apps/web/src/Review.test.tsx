// Fixes from the review of 2026-12-22 that belong to no single feature test.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { cacheKeys } from './lib/cache'
import { saveCity } from './lib/grocerypulse'
import { nextDays } from './lib/week'
import { ServiceError, type RecipeAnswer } from './services/types'
import { createFakeServices, fakeItem, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
})

const signedIn = { signedIn: true, household: true }

describe('review of 2026-12-22', () => {
  it('a household left or removed from leaves nothing on the phone; the others stay', async () => {
    const fake = createFakeServices(signedIn)
    fake.state.others = [{ household: { id: 'h3', name: 'Le chalet', dietaryPreference: null, language: 'fr-CA' }, members: [{ userId: 'u1', displayName: 'Me', role: 'member' }] }]
    const first = renderApp(fake.services, '/')
    await screen.findByRole('list', { name: 'Your households' })
    localStorage.setItem('cache:inventory:h3', JSON.stringify([fakeItem({ id: 's', name: 'Maple syrup', householdId: 'h3' })]))
    localStorage.setItem('cache:shopping:h3', '[]')
    first.unmount()

    fake.state.others = []
    renderApp(fake.services, '/')
    await waitFor(() => expect(cacheKeys('').filter((k) => k.includes('h3'))).toEqual([]))
    await waitFor(() => expect(cacheKeys('inventory:h1')).toHaveLength(1))
  })

  it('a shopping list that can’t be loaded says so and can be tried again', async () => {
    const fake = createFakeServices(signedIn)
    fake.state.shoppingItems = [{ id: '1', name: 'Leeks', quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:01Z' }]
    const list = fake.services.shopping.list
    fake.services.shopping.list = async () => {
      throw new ServiceError('unknown')
    }
    renderApp(fake.services, '/list')
    const alert = await screen.findByRole('alert')
    fake.services.shopping.list = list
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Leeks')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('a recipe search still on its way when a new sentence is read is neither shown nor saved', async () => {
    const fake = createFakeServices(signedIn)
    fake.state.aiRecipeWish = { dish: 'butter chicken', save: true }
    let answer: (a: RecipeAnswer) => void = () => {}
    fake.services.recipes.suggest = () => new Promise((resolve) => (answer = resolve))
    renderApp(fake.services, '/inventory/update')
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'We ate butter chicken, save a recipe like it' } })
    fireEvent.click(screen.getByRole('button', { name: 'Read my change' }))
    await screen.findByRole('heading', { name: 'A recipe like “butter chicken”' })
    fake.state.aiRecipeWish = null
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'I ate an apple' } })
    fireEvent.click(screen.getByRole('button', { name: 'Read my change' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'A recipe like “butter chicken”' })).not.toBeInTheDocument())
    await act(async () => answer({ recipes: [fakeRecipe({ title: 'Butter chicken' })], cached: false, usage: null, searchSuggestionsHtml: null, fallback: null }))
    expect(fake.state.savedRecipes).toEqual([])
    expect(screen.queryByRole('heading', { name: 'Butter chicken' })).not.toBeInTheDocument()
  })

  it('removing someone takes the ended invitation off the screen', async () => {
    const fake = createFakeServices({ ...signedIn, otherMembers: [{ userId: 'u2', displayName: 'Lee', role: 'member' }] })
    fake.state.invite = { code: 'WXYZ2345', expiresAt: new Date(Date.now() + 3600e3) }
    renderApp(fake.services, '/more/household')
    expect(await screen.findByText(/WXYZ/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Manage Lee' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Lee' }))
    fake.state.invite = null
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(screen.queryByText(/WXYZ/)).not.toBeInTheDocument())
  })

  it('moving a food with an estimated date clears the old date, and saves a new estimate', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'm', name: 'Milk', category: 'dairy', location: 'fridge', expiresOn: '2026-12-24', expiryEstimated: true }] })
    renderApp(fake.services, '/inventory/m')
    expect(await screen.findByLabelText('Expiry date')).toHaveValue('2026-12-24')
    fireEvent.click(screen.getByRole('radio', { name: 'Freezer' }))
    expect(screen.getByLabelText('Expiry date')).toHaveValue('')
    fireEvent.click(screen.getByRole('radio', { name: 'Fridge' }))
    expect(screen.getByLabelText('Expiry date')).toHaveValue('2026-12-24')
  })

  it('an online price is not filled in as if it were typed by hand', async () => {
    saveCity('montreal')
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      json: async () => ({ stores: [{ key: 'maxi', totalCad: 11.5, pricedItemIds: [7], onSaleItemIds: [], itemObservationDates: [{ itemId: 7, observedAt: '2026-12-17' }], storeLinks: [] }] }),
    }))
    try {
      const fake = createFakeServices(signedIn)
      fake.state.shoppingItems = [{ id: '1', name: 'Chicken breasts', quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:01Z' }]
      renderApp(fake.services, '/prices')
      const item = await screen.findByRole('region', { name: 'Chicken breasts' })
      const row = within(item).getByRole('button', { name: /^Chicken breasts/ })
      if (row.getAttribute('aria-expanded') === 'false') fireEvent.click(row)
      fireEvent.click(await within(item).findByRole('button', { name: /^Change the price at Maxi .*\$11\.50/ }))
      expect(await screen.findByLabelText(/^Price/)).toHaveValue('')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('planning a recipe the other phone just removed also takes it out of the choices', async () => {
    const fake = createFakeServices(signedIn)
    const recipe = { id: 's1', recipe: fakeRecipe({ title: 'Leek pie' }), starred: false, createdAt: '2026-12-18T00:00:00Z', cookedAt: null, plannedUntil: null }
    fake.state.savedRecipes = [recipe, { ...recipe, id: 's2', recipe: fakeRecipe({ title: 'Lime chicken' }) }]
    renderApp(fake.services, '/recipes/week')
    fireEvent.click(await screen.findByRole('button', { name: 'Add a meal' }))
    const choice = await screen.findByRole('combobox', { name: 'Recipe' })
    fireEvent.change(choice, { target: { value: 's1' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Day' }), { target: { value: nextDays(2)[1] } })
    fake.state.savedRecipes = fake.state.savedRecipes.filter((s) => s.id !== 's1')
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await waitFor(() => expect(within(screen.getByRole('combobox', { name: 'Recipe' })).queryByRole('option', { name: 'Leek pie' })).not.toBeInTheDocument())
  })
})
