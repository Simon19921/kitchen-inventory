import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { boughtLines } from './lib/bought'
import { saveCity } from './lib/grocerypulse'
import { quotesFor, setManualPrice } from './lib/prices'
import type { ShoppingItem, Store } from './services/types'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const line = (name: string, quantity: string | null = null, checked = false): ShoppingItem => ({
  id: `${name}-${quantity}-${checked}`, name, quantity, recipeTitle: null, checked, createdAt: '2026-12-18T00:00:00Z',
})

describe('ticking off what was bought', () => {
  const ticked = (lines: string[], name: string, canonicalName?: string) => boughtLines(lines.map((n) => line(n)), [{ name, canonicalName }]).map((l) => l.name)

  it('never a different food that only shares a word', () => {
    expect(ticked(['Butter'], 'Peanut butter', 'peanut butter')).toEqual([])
    expect(ticked(['Milk'], 'Coconut milk', 'coconut milk')).toEqual([])
    expect(ticked(['Lait'], 'Lait de coco', 'coconut milk')).toEqual([])
    expect(ticked(['Beurre'], 'Beurre d’arachide')).toEqual([])
    expect(ticked(['Rice'], 'Rice vinegar')).toEqual([])
  })

  it('still the same food: more precise names, French and plurals', () => {
    expect(ticked(['Milk'], 'Milk 2%', 'milk')).toEqual(['Milk'])
    expect(ticked(['Lait', 'Milk'], 'Lait 2 %', 'milk')).toEqual(['Lait', 'Milk'])
    expect(ticked(['Tomatoes'], 'Fresh tomato')).toEqual(['Tomatoes'])
    // A cut of the meat, and foods the table splits only for their dates.
    expect(ticked(['Chicken'], 'Chicken breasts', 'chicken breast')).toEqual(['Chicken'])
    expect(ticked(['Poulet'], 'Poitrines de poulet', 'chicken breast')).toEqual(['Poulet'])
    expect(ticked(['Chicken'], 'Chicken broth')).toEqual([])
    expect(ticked(['Cheese', 'Tomatoes', 'Juice'], 'Shredded cheese')).toEqual(['Cheese'])
    expect(ticked(['Tomatoes'], 'Cherry tomatoes')).toEqual(['Tomatoes'])
    expect(ticked(['Tomatoes'], 'Tomato sauce')).toEqual([])
    expect(ticked(['Cream'], 'Sour cream')).toEqual([])
    expect(ticked(['Yogourt'], 'Yogourts à la vanille', 'vanilla yogurt')).toEqual(['Yogourt'])
    expect(ticked(['Butter'], 'Peanut butter and butter pack', 'butter')).toEqual(['Butter'])
  })
})

describe('a weak signal in the store', () => {
  it('an online source that never answers is given up before the store is: typed prices stay', async () => {
    saveCity('montreal')
    setManualPrice('h1', 's', 'Eggs', { price: 4, size: null, onSale: false })
    // Never answers; like a real fetch, it fails when aborted.
    const fetcher = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))))
    vi.stubGlobal('fetch', fetcher)
    vi.useFakeTimers()
    const store: Store = { id: 's', banner: 'maxi', name: 'Maxi', website: null }
    const asked = quotesFor('h1', [store], [line('Eggs'), line('Milk')])
    await vi.advanceTimersByTimeAsync(10_000)
    const got = (await asked).get('s')
    expect(fetcher).toHaveBeenCalledOnce()
    expect(got?.get('Eggs-null-false')?.price).toBe(4)
    expect(got?.get('Milk-null-false')).toBeNull()
  })
})

describe('adding a recipe’s missing items', () => {
  const recipe = (title: string, missing: [string, string | null][]) => ({
    id: title, starred: false, createdAt: '2026-12-10T00:00:00Z', lastCookedAt: null, plannedUntil: null,
    recipe: fakeRecipe({ title, ingredients: missing.map(([name, quantity]) => ({ name, quantity, status: 'missing' as const, itemId: null })) }),
  })

  it('skips a line already to buy in the same amount; another amount or a ticked line does not count', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = [line('leeks', '1'), line('Cream', null, true)]
    fake.state.savedRecipes = [
      recipe('Leek soup', [['Leek', '1'], ['Cream', null], ['Potatoes', '2']]),
      recipe('Mash', [['potato', '2'], ['Leek', '3']]),
    ]
    renderApp(fake.services, '/recipes/saved')
    const add = async (title: string) => {
      fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${title}`) }))
      const card = screen.getByRole('article', { name: title })
      fireEvent.click(within(card).getByRole('button', { name: /^Add \d to list/ }))
      await within(card).findByText('Added to the shopping list.')
    }
    const listed = () => fake.state.shoppingItems.map((i) => [i.name, i.quantity])

    await add('Leek soup')
    expect(listed()).toEqual([['leeks', '1'], ['Cream', null], ['Cream', null], ['Potatoes', '2']])
    await add('Mash')
    expect(listed()).toEqual([['leeks', '1'], ['Cream', null], ['Cream', null], ['Potatoes', '2'], ['Leek', '3']])
  })
})

describe('a tick that fails', () => {
  it('says so in the bar at the bottom of the screen, once, and unticks the line', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = [line('Milk')]
    renderApp(fake.services, '/list')
    const box = await screen.findByRole('checkbox', { name: 'Milk' })

    fake.state.offline = true
    fireEvent.click(box)
    const alert = await screen.findByRole('alert')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(alert.parentElement).toHaveClass('sticky')
    expect(screen.getByRole('checkbox', { name: 'Milk' })).not.toBeChecked()

    fake.state.offline = false
    fireEvent.click(screen.getByRole('checkbox', { name: 'Milk' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})

describe('one tap to take a line off (owner request 2026-12-23)', () => {
  it('removes lines to buy at once, and Undo brings them back one by one', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    await fake.services.shopping.add('h1', [{ name: 'Milk', quantity: '2 L' }, { name: 'Bread' }, { name: 'Eggs' }], ['a', 'b', 'c'])
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Milk' }))
    expect(await screen.findByText('Removed: Milk.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Bread' }))
    expect(await screen.findByText('Removed: Bread.')).toBeInTheDocument()
    expect(fake.state.shoppingItems.map((l) => l.name)).toEqual(['Eggs'])
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Removed: Milk.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.shoppingItems.map((l) => [l.name, l.quantity])).toContainEqual(['Milk', '2 L']))
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Eggs' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }))
    expect(screen.queryByText('Removed: Eggs.')).not.toBeInTheDocument()
  })
})

describe('“Remove checked” tapped twice on a slow connection', () => {
  it('removes once, with one Undo', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = [line('Milk', null, true), line('Bread', null, true)]
    const real = fake.services.shopping.remove
    let answer = () => {}
    const slow = new Promise<void>((r) => (answer = r))
    const remove = vi.fn((ids: string[]) => slow.then(() => real(ids)))
    fake.services.shopping.remove = remove
    renderApp(fake.services, '/list')
    const button = await screen.findByRole('button', { name: /^Remove \d+ checked/ })
    fireEvent.click(button)
    fireEvent.click(button)
    await act(async () => answer())
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.shoppingItems).toHaveLength(2))
    expect(remove).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  })
})

describe('Undo of ticked lines on a weak signal', () => {
  async function cleared() {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = [line('Milk', null, true), line('Bread', null, true)]
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('button', { name: /^Remove \d+ checked/ }))
    await screen.findByRole('button', { name: 'Undo' })
    return fake
  }
  const lines = (fake: ReturnType<typeof createFakeServices>) => fake.state.shoppingItems.map((i) => [i.name, i.checked])
  const bothTicked = [['Milk', true], ['Bread', true]]

  it('an answer lost: the second Undo ticks the lines that came back', async () => {
    const fake = await cleared()
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    // The live feed is back: the lines were saved, unticked.
    fake.state.noReads = false
    act(() => [...fake.state.shoppingItems].forEach((item) => fake.remoteShoppingChange({ type: 'upsert', item })))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(lines(fake)).toEqual(expect.arrayContaining(bothTicked)))
    expect(lines(fake)).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  })

  it('a tick that fails after the lines are added: the second Undo finishes, adding nothing twice', async () => {
    const fake = await cleared()
    fake.state.writesBeforeFailure = 1
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(lines(fake)).toEqual(expect.arrayContaining(bothTicked)))
    expect(lines(fake)).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  })
})
