import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { chefPick } from './lib/chefPick'
import { quebecDay } from './lib/week'
import { ServiceError, type Recipe, type RecipeIngredient } from './services/types'
import { createFakeServices, fakeItem, fakeRecipe } from './test/fakeServices'
import { openMore } from './test/more'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const isoIn = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const have = (name: string, itemId: string): RecipeIngredient => ({ name, quantity: '1', status: 'have', itemId })
const buy = (name: string): RecipeIngredient => ({ name, quantity: '1', status: 'missing', itemId: null })
const dish = (title: string, ingredients: RecipeIngredient[], more: Partial<Recipe> = {}) => fakeRecipe({ title, mealType: 'supper', ingredients, ...more })

const items = [
  fakeItem({ id: 'spinach', name: 'Spinach', expiresOn: isoIn(1) }),
  fakeItem({ id: 'milk', name: 'Milk', expiresOn: isoIn(3) }),
  fakeItem({ id: 'ham', name: 'Ham', expiresOn: isoIn(-1) }),
  fakeItem({ id: 'rice', name: 'Rice' }),
]
const riceBowl = dish('Rice bowl', [have('Rice', 'rice')])
const pancakes = dish('Milk soup', [have('Milk', 'milk')])
const quiche = dish('Spinach quiche', [have('Spinach', 'spinach'), buy('Nutmeg')])

describe('choosing the pick', () => {
  it('takes the recipe using the food that expires soonest', () => {
    expect(chefPick([riceBowl, pancakes, quiche], items)).toMatchObject({ recipe: { title: 'Spinach quiche' }, uses: { name: 'Spinach', daysLeft: 1 }, missing: 1 })
  })

  it('never for food past its date, or food no longer there', () => {
    expect(chefPick([dish('Ham pie', [have('Ham', 'ham')]), pancakes], items)?.recipe.title).toBe('Milk soup')
    expect(chefPick([quiche], items.filter((i) => i.id !== 'spinach'))).toBeNull()
  })

  it('only lunches and suppers; nothing expiring: the fewest things to buy', () => {
    const cake = dish('Spinach cake', [have('Spinach', 'spinach')], { mealType: 'dessert' })
    expect(chefPick([cake], items)).toBeNull()
    const more = dish('Rice pilaf', [have('Rice', 'rice'), buy('Almonds')])
    expect(chefPick([more, riceBowl], items)).toMatchObject({ recipe: { title: 'Rice bowl' }, uses: null, missing: 0 })
  })

  it('the day is Québec’s', () => {
    expect(quebecDay(new Date('2026-12-23T03:00:00Z'))).toBe('2026-12-22')
  })
})

describe('Home', () => {
  const setup = (kept: Recipe[] | null, o: Parameters<typeof createFakeServices>[0] = {}) => {
    const fake = createFakeServices({ signedIn: true, household: true, items, ...o })
    if (kept) fake.state.keptRecipes.set('suggest::supper:::en', kept)
    return fake
  }

  it('shows the pick without asking the AI, and opens its card', async () => {
    const { services, state } = setup([riceBowl, quiche])
    renderApp(services)
    const section = await screen.findByRole('region', { name: 'Chef Popote’s pick' })
    expect(section).toHaveTextContent('Spinach quiche')
    expect(section).toHaveTextContent('Uses up: Spinach (expires tomorrow)')
    fireEvent.click(within(section).getByRole('link'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Chef Popote’s pick' })).toBeInTheDocument()
    expect(screen.getByRole('article')).toHaveTextContent('Spinach quiche')
    expect(state.recipeCalls).toEqual([])
    expect(state.recipeAiCalls).toBe(0)
  })

  it('no ideas yet today: a link to them, still without asking the AI', async () => {
    const { services, state } = setup(null)
    renderApp(services)
    expect(await screen.findByRole('link', { name: 'See Chef Popote’s ideas' })).toHaveAttribute('href', '/recipes')
    expect(state.recipeCalls).toEqual([])
  })

  it('a hidden recipe is not picked; hiding the pick goes back to Home with the next one', async () => {
    const { services, state } = setup([riceBowl, quiche])
    renderApp(services, '/recipes/pick')
    const card = await screen.findByRole('article')
    openMore(card)
    fireEvent.click(within(card).getByRole('button', { name: /Don.t suggest again/ }))
    await waitFor(() => expect(state.hiddenRecipes.map((h) => h.title)).toEqual(['Spinach quiche']))
    const section = await screen.findByRole('region', { name: 'Chef Popote’s pick' })
    await waitFor(() => expect(section).toHaveTextContent('Rice bowl'))
  })

  it('offline: today’s pick kept on this phone still shows; an earlier day’s does not', async () => {
    const { services } = setup([quiche])
    renderApp(services)
    await screen.findByRole('region', { name: 'Chef Popote’s pick' })
    cleanup()
    services.recipes.keptToday = async () => {
      throw new ServiceError('network')
    }
    renderApp(services)
    expect(await screen.findByRole('region', { name: 'Chef Popote’s pick' })).toHaveTextContent('Spinach quiche')
    cleanup()
    const key = Object.keys(localStorage).find((k) => k.startsWith('cache:chefPick:'))!
    localStorage.setItem(key, JSON.stringify({ day: '2020-01-01', recipes: [quiche] }))
    renderApp(services)
    await screen.findByRole('heading', { level: 1, name: /Welcome/ })
    await act(async () => undefined)
    expect(screen.queryByText('Spinach quiche')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'See Chef Popote’s ideas' })).not.toBeInTheDocument()
  })

  it('a hidden pick does not come back from what this phone kept, even offline', async () => {
    const { services } = setup([riceBowl, quiche])
    renderApp(services, '/recipes/pick')
    const card = await screen.findByRole('article')
    services.recipes.keptToday = async () => {
      throw new ServiceError('network')
    }
    openMore(card)
    fireEvent.click(within(card).getByRole('button', { name: /Don.t suggest again/ }))
    const section = await screen.findByRole('region', { name: 'Chef Popote’s pick' })
    expect(section).toHaveTextContent('Rice bowl')
    expect(section).not.toHaveTextContent('Spinach quiche')
  })

  it('the pick page never says there is no pick while it is still loading', async () => {
    const { services } = setup(null)
    let answer: (list: Recipe[]) => void = () => undefined
    services.recipes.keptToday = () => new Promise((resolve) => (answer = resolve))
    renderApp(services, '/recipes/pick')
    await screen.findByRole('heading', { level: 1, name: 'Chef Popote’s pick' })
    await act(async () => undefined)
    expect(screen.queryByText(/^No pick for now/)).not.toBeInTheDocument()
    await act(async () => answer([]))
    expect(await screen.findByText(/^No pick for now/)).toBeInTheDocument()
  })

  it('picks again when the app comes back to the front, and after midnight', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-22T17:00:00Z'))
    try {
      const fresh = [fakeItem({ id: 'rice', name: 'Rice' })]
      const { services, state } = setup([riceBowl], { items: fresh })
      renderApp(services)
      const section = await screen.findByRole('region', { name: 'Chef Popote’s pick' })
      expect(section).toHaveTextContent('Rice bowl')
      state.keptRecipes.set('suggest::supper:::en', [dish('Rice pudding', [have('Rice', 'rice')])])
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await waitFor(() => expect(screen.getByRole('region', { name: 'Chef Popote’s pick' })).toHaveTextContent('Rice pudding'))
      // Past midnight in Québec: yesterday's ideas are gone.
      state.keptRecipes.clear()
      vi.setSystemTime(new Date('2026-12-23T06:00:00Z'))
      await act(() => vi.advanceTimersByTimeAsync(61_000))
      expect(await screen.findByRole('link', { name: 'See Chef Popote’s ideas' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('no food: nothing', async () => {
    const { services } = setup(null, { items: [] })
    renderApp(services)
    await screen.findByRole('heading', { level: 1, name: /Welcome/ })
    await act(async () => undefined)
    expect(screen.queryByRole('link', { name: 'See Chef Popote’s ideas' })).not.toBeInTheDocument()
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const { services, state } = setup(null)
    state.keptRecipes.set('suggest::supper:::fr-CA', [quiche])
    renderApp(services)
    const section = await screen.findByRole('region', { name: 'Le choix de Chef Popote' })
    expect(section).toHaveTextContent('À utiliser : Spinach (expire demain)')
  })
})

describe('From an expiry alert', () => {
  it('opens Choose ingredients with the food ticked, and asks the AI for it only on tap', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true, items })
    renderApp(services, '/recipes?use=spinach,gone')
    expect(await screen.findByRole('checkbox', { name: /Spinach/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Milk/ })).not.toBeChecked()
    await waitFor(() => expect(state.recipeCalls.length).toBeGreaterThan(0))
    expect(state.recipeCalls.every((c) => c.mode === 'suggest')).toBe(true)
  })
})
