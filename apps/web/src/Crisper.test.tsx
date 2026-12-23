import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { todayIso } from './lib/inventory'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'
import type { SavedRecipe } from './services/types'

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value })
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}

beforeEach(async () => {
  localStorage.clear()
  setOnline(true)
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => {
  setOnline(true)
  vi.useRealTimers()
})

const signedIn = { signedIn: true, household: true }
const saved = (title: string): SavedRecipe => ({ id: `s-${title}`, recipe: fakeRecipe({ title }), starred: false, createdAt: '2026-12-01T00:00:00Z' })
const unfold = async (name: string) => {
  const button = await screen.findByRole('button', { name })
  if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button)
}

describe('home, short and calm', () => {
  it('puts the tiles, then Expiring soon, before the extras, with sync and install last', async () => {
    renderApp(createFakeServices({ ...signedIn, items: [{ id: 'rice', name: 'Rice', location: 'pantry' }] }).services, '/')
    const soon = await screen.findByRole('heading', { name: 'Expiring Soon' })
    const after = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    const status = screen.getByRole('region', { name: 'Update status' })
    expect(after(screen.getByRole('link', { name: 'Shopping List' }), soon)).toBe(true)
    expect(after(soon, status)).toBe(true)
    expect(after(status, screen.getByRole('heading', { name: 'Install the app' }))).toBe(true)
    expect(screen.getByText('Nothing is expiring soon.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View all' })).toBeInTheDocument()
  })

  it('the install guide is one row that opens into the steps', async () => {
    renderApp(createFakeServices(signedIn).services, '/')
    const row = await screen.findByRole('button', { name: 'Install the app' })
    expect(row).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/opens full-screen and works offline/)).not.toBeInTheDocument()
    fireEvent.click(row)
    expect(screen.getByText(/opens full-screen and works offline/)).toBeInTheDocument()
  })
})

describe('finishing a food from its row', () => {
  const stocked = () => createFakeServices({ ...signedIn, items: [{ id: 'milk', name: 'Milk', location: 'fridge' }, { id: 'rice', name: 'Rice', location: 'pantry' }] })

  it.each([
    ['Used it all', 'used', 'Milk: used it all.'],
    ['Threw it out', 'thrown', 'Milk: thrown out.'],
  ] as const)('%s removes it, counts it, and Undo brings both back', async (choice, as, said) => {
    const fake = stocked()
    renderApp(fake.services, '/inventory')
    fireEvent.click(await screen.findByRole('button', { name: 'Used or thrown out: Milk' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Used or thrown out: Milk' })).getByRole('button', { name: choice }))
    expect(await screen.findByText(said)).toBeInTheDocument()
    expect(fake.state.items.map((i) => i.name)).toEqual(['Rice'])
    expect(fake.state.outcomes[as]).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Milk is back.')).toBeInTheDocument()
    expect(fake.state.items.map((i) => i.name).sort()).toEqual(['Milk', 'Rice'])
    expect(fake.state.outcomes[as]).toBe(0)
  })

  it('a line ticked off before is not “on the list”: Add to the shopping list adds one to buy', async () => {
    const fake = stocked()
    fake.state.shoppingItems = [{ id: '1', name: 'Milk', quantity: null, recipeTitle: null, checked: true, createdAt: '2026-12-18T00:00:00Z' }]
    renderApp(fake.services, '/inventory')
    fireEvent.click(await screen.findByRole('button', { name: 'Used or thrown out: Milk' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Used or thrown out: Milk' })).getByRole('button', { name: 'Used it all' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add to the shopping list' }))
    await waitFor(() => expect(fake.state.shoppingItems.map((l) => [l.name, l.checked])).toEqual([['Milk', true], ['Milk', false]]))
  })

  it('the same food finished again after Undo can be undone again', async () => {
    const fake = stocked()
    renderApp(fake.services, '/inventory')
    for (let i = 0; i < 2; i++) {
      fireEvent.click(await screen.findByRole('button', { name: 'Used or thrown out: Milk' }))
      fireEvent.click(within(screen.getByRole('group', { name: 'Used or thrown out: Milk' })).getByRole('button', { name: 'Used it all' }))
      expect(await screen.findByText('Milk: used it all.')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(await screen.findByText('Milk is back.')).toBeInTheDocument()
    }
    expect(fake.state.items).toHaveLength(2)
  })

  it('closing the choices changes nothing; the row still opens the item; no button when changes are paused', async () => {
    const fake = stocked()
    renderApp(fake.services, '/inventory')
    fireEvent.click(await screen.findByRole('button', { name: 'Used or thrown out: Milk' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel: Milk' }))
    expect(screen.queryByRole('button', { name: 'Used it all' })).not.toBeInTheDocument()
    expect(fake.state.items).toHaveLength(2)
    expect(screen.getByRole('link', { name: /^Milk/ })).toHaveAttribute('href', '/inventory/milk')
    setOnline(false)
    expect(screen.queryByRole('button', { name: /^Used or thrown out/ })).not.toBeInTheDocument()
  })

  it('an empty inventory shows only the ways to add food', async () => {
    renderApp(createFakeServices(signedIn).services, '/inventory')
    await screen.findByText(/Your inventory is empty/)
    expect(screen.getByRole('link', { name: 'Scan a photo' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Tell the app' })).toHaveLength(1)
    expect(screen.getAllByRole('link', { name: 'Add item' })).toHaveLength(1)
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: 'Where' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Scan' })).not.toBeInTheDocument()
  })
})

describe('saving an item sends only what was changed', () => {
  it('keeps what another phone changed meanwhile', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'milk', name: 'Milk', quantity: 2, unit: 'L', expiresOn: '2026-12-30' }] })
    const update = vi.spyOn(fake.services.inventory, 'update')
    renderApp(fake.services, '/inventory/milk')
    await screen.findByLabelText('Name')
    fake.state.items = [{ ...fake.state.items[0], quantity: 1, expiresOn: '2026-12-25' }]
    fireEvent.click(screen.getByRole('radio', { name: 'Freezer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.state.items[0].location).toBe('freezer'))
    expect(update.mock.calls[0][1]).toEqual({ location: 'freezer' })
    expect(fake.state.items[0]).toMatchObject({ quantity: 1, expiresOn: '2026-12-25' })
  })

  it('an estimated date picked by hand becomes the person’s own, even the same day', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'milk', name: 'Milk', expiresOn: '2026-12-30', expiryEstimated: true }] })
    const update = vi.spyOn(fake.services.inventory, 'update')
    renderApp(fake.services, '/inventory/milk')
    const date = await screen.findByLabelText('Expiry date')
    fireEvent.change(date, { target: { value: '2026-12-29' } })
    fireEvent.change(date, { target: { value: '2026-12-30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(update.mock.calls[0][1]).toMatchObject({ expiresOn: '2026-12-30' })
  })

  it('sends nothing when nothing was changed', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'milk', name: 'Milk' }] })
    const update = vi.spyOn(fake.services.inventory, 'update')
    renderApp(fake.services, '/inventory/milk')
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument())
    expect(update).not.toHaveBeenCalled()
  })
})

describe('the week plan', () => {
  const today = () => todayIso()

  it('loads a recipe saved on another phone when a planned meal needs it', async () => {
    const fake = createFakeServices(signedIn)
    const plan = fake.services.recipes.plan
    fake.services.recipes.plan = async (h) => {
      // The other phone saved and planned it after this one loaded its recipes.
      fake.state.savedRecipes = [saved('Leek pie')]
      fake.state.mealPlan = [{ id: 'p1', day: today(), savedId: 's-Leek pie', meal: 'supper', leftovers: false }]
      return plan(h)
    }
    const list = fake.services.recipes.saved
    let first = true
    fake.services.recipes.saved = async (h) => {
      if (!first) return list(h)
      first = false
      return []
    }
    renderApp(fake.services, '/recipes/week')
    expect(await screen.findByText('Leek pie')).toBeInTheDocument()
  })

  it('asks only once for a recipe that is really gone, and catches up when back in front', async () => {
    const fake = createFakeServices(signedIn)
    fake.state.mealPlan = [{ id: 'p1', day: today(), savedId: 's-gone', meal: 'supper', leftovers: false }]
    const list = vi.spyOn(fake.services.recipes, 'saved')
    const plan = vi.spyOn(fake.services.recipes, 'plan')
    renderApp(fake.services, '/recipes/week')
    await screen.findByRole('button', { name: 'Add a meal' })
    await new Promise((r) => setTimeout(r, 50))
    expect(list.mock.calls.length).toBeLessThanOrEqual(2)
    const [recipes, plans] = [list.mock.calls.length, plan.mock.calls.length]

    fake.state.savedRecipes = [saved('Lime soup')]
    fake.state.mealPlan = [{ id: 'p2', day: today(), savedId: 's-Lime soup', meal: 'supper', leftovers: false }]
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(await screen.findByText('Lime soup')).toBeInTheDocument()
    expect(list.mock.calls.length).toBe(recipes + 1)
    expect(plan.mock.calls.length).toBe(plans + 1)
  })

  it('left open overnight, plans the day the selector shows: today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-22T15:00:00Z'))
    const fake = createFakeServices(signedIn)
    fake.state.savedRecipes = [saved('Leek pie')]
    renderApp(fake.services, '/recipes/week')
    await unfold('Add a meal')
    vi.setSystemTime(new Date('2026-12-23T15:00:00Z'))
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }))
    await waitFor(() => expect(fake.state.mealPlan.map((p) => p.day)).toEqual(['2026-12-23']))
  })

  it('left open overnight, the AI plan does not fill yesterday', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-22T15:00:00Z'))
    const fake = createFakeServices(signedIn)
    renderApp(fake.services, '/recipes/week')
    const make = await screen.findByRole('button', { name: 'Make the plan' })
    vi.setSystemTime(new Date('2026-12-23T15:00:00Z'))
    fireEvent.click(make)
    await screen.findByText(/meals planned\./)
    expect(fake.state.mealPlan.map((p) => p.day).sort()[0]).toBe('2026-12-23')
    expect(fake.state.mealPlan.filter((p) => p.meal === 'supper')).toHaveLength(7)
  })

  it('shows the days first; the AI fold opens only when nothing is planned', async () => {
    const fake = createFakeServices(signedIn)
    fake.state.savedRecipes = [saved('Leek pie')]
    fake.state.mealPlan = [{ id: 'p1', day: today(), savedId: 's-Leek pie', meal: 'supper', leftovers: false }]
    renderApp(fake.services, '/recipes/week')
    const ai = await screen.findByRole('button', { name: 'Plan with the AI' })
    expect(ai).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: 'Add a meal' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('Leek pie').compareDocumentPosition(ai) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('a new household’s first day', () => {
  it('an empty inventory on Home says so, with one way to add food', async () => {
    renderApp(createFakeServices(signedIn).services, '/')
    expect(await screen.findByText('Your inventory is empty.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add food' })).toHaveAttribute('href', '/inventory')
    expect(screen.queryByRole('heading', { name: 'Expiring Soon' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'View all' })).not.toBeInTheDocument()
    expect(screen.queryByText('Nothing is expiring soon.')).not.toBeInTheDocument()
  })

  it('who can’t change the inventory reads that it is empty, without the button', async () => {
    renderApp(createFakeServices({ ...signedIn, myRole: 'recipes' }).services, '/')
    expect(await screen.findByText('Your inventory is empty.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Add food' })).not.toBeInTheDocument()
  })

  it('while the inventory loads, Home stays as it was', async () => {
    const fake = createFakeServices(signedIn)
    fake.services.inventory.list = () => new Promise(() => {})
    renderApp(fake.services, '/')
    expect(await screen.findByRole('heading', { name: 'Expiring Soon' })).toBeInTheDocument()
    expect(screen.queryByText('Your inventory is empty.')).not.toBeInTheDocument()
  })

  it('empty Recipes offers to add food, not just “Inventory”', async () => {
    renderApp(createFakeServices(signedIn).services, '/recipes')
    expect(await screen.findByRole('link', { name: 'Add food' })).toHaveAttribute('href', '/inventory')
    expect(screen.queryByRole('link', { name: 'Inventory' })).not.toBeInTheDocument()
  })

  it('typing a change has one name on the inventory, empty or not', async () => {
    const first = renderApp(createFakeServices(signedIn).services, '/inventory')
    expect(await screen.findByRole('link', { name: 'Tell the app' })).toHaveAttribute('href', '/inventory/update')
    first.unmount()
    renderApp(createFakeServices({ ...signedIn, items: [{ id: 'milk', name: 'Milk' }] }).services, '/inventory')
    expect(await screen.findByRole('link', { name: 'Tell the app' })).toHaveAttribute('href', '/inventory/update')
  })
})
