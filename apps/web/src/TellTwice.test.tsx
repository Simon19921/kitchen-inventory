import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom'
import i18n from './i18n'
import { notBought, planText, type ReviewChange } from './lib/proposals'
import { todayIso } from './lib/inventory'
import { Root } from './Root'
import { ServiceError, type Recipe } from './services/types'
import { createFakeServices, fakeItem, fakeRecipe, proposedChange } from './test/fakeServices'
import { renderApp } from './test/render'

// "Tell the app": what is said again or saved in two tries (bug hunt 2026-12-23).

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const day = (n: number) => {
  const d = new Date()
  return todayIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))
}
const signedIn = { signedIn: true, household: true }
const review = (c: Parameters<typeof proposedChange>[0]): ReviewChange => ({ ...proposedChange(c), key: 'c0', include: true })
async function send(text: string) {
  fireEvent.change(await screen.findByRole('textbox', { name: 'Tell the app what you ate, threw out or bought' }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
}
const soup = () =>
  fakeRecipe({ title: 'Onion soup', servings: 4, ingredients: [{ name: 'onions', quantity: '2', status: 'have', itemId: 'on' }] as Recipe['ingredients'] })

/** A kitchen with 6 onions, where "I made onion soup" was understood; and a way to change page. */
function kitchen() {
  let navigate: NavigateFunction
  function Nav() {
    navigate = useNavigate()
    return null
  }
  const fake = createFakeServices({ ...signedIn, items: [{ id: 'on', name: 'Onions', quantity: 6 }] })
  fake.state.aiCooked = ['onion soup']
  fake.state.recipeAnswers.push([soup()], [soup()])
  const { unmount } = render(
    <MemoryRouter initialEntries={['/']}>
      <Root services={fake.services} />
      <Nav />
    </MemoryRouter>,
  )
  return { fake, unmount, go: (to: string | number) => navigate(to as string) }
}

describe('food opened already, said to be opened again', () => {
  const cream = fakeItem({ id: 'cream', name: 'Cream', quantity: 1, unit: null, openedOn: day(-10), expiresOn: day(-3) })
  const opened = (openedDaysAgo: number, quantity: number | null = null) => planText([review({ action: 'update', itemId: 'cream', name: 'cream', quantity, openedDaysAgo })], [cream])

  it('gets no later date, and the review says so', async () => {
    expect(opened(0).ops).toEqual([])
    expect(opened(0).problems.get('c0')).toBe('opened')
    // The amount said with it is saved.
    expect(opened(0, 0.5).ops).toMatchObject([{ patch: { quantity: 0.5 } }])
    expect(opened(0, 0.5).ops[0]).not.toHaveProperty('patch.openedOn')
    // An earlier day, or the same one (a second try), is.
    expect(opened(12).ops).toMatchObject([{ patch: { openedOn: day(-12) } }])
    expect(opened(10).ops).toMatchObject([{ patch: { openedOn: day(-10) } }])

    const fake = createFakeServices({ ...signedIn, items: [cream] })
    fake.state.aiChanges = [proposedChange({ action: 'update', itemId: 'cream', name: 'cream', openedDaysAgo: 0, quantity: null })]
    renderApp(fake.services)
    await send('I opened the cream')
    expect(await screen.findByText(/already marked as opened/)).toBeInTheDocument()
  })
})

describe('a choice between two foods that read the same', () => {
  it('tells them apart by their dates', async () => {
    const can = { name: 'Tomato sauce', quantity: 1, unit: 'can', location: 'fridge' as const }
    const fake = createFakeServices({ ...signedIn, items: [{ ...can, id: 'closed', expiresOn: day(200) }, { ...can, id: 'open', openedOn: day(-3), expiresOn: day(2) }, { ...can, id: 'other', name: 'Tomato paste' }] })
    fake.state.aiChanges = [proposedChange({ action: 'remove', name: 'tomato', candidateIds: ['closed', 'open', 'other'], question: 'Which one?' })]
    renderApp(fake.services)
    await send('we finished the tomato sauce')
    expect(await screen.findByRole('radio', { name: /Tomato sauce · Fridge · 1 can.*Not opened · Expires/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Tomato sauce · Fridge · 1 can.*Opened on .* · Expires/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Tomato paste · Fridge · 1 can' })).toBeInTheDocument()
  })
})

describe('a cooked dish and the rest of the sentence', () => {
  it('saved in two tries: the dish leaves alone what the first one saved', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'on', name: 'Onions', quantity: 4 }, { id: 'milk', name: 'Milk', quantity: 2, unit: 'L' }] })
    fake.state.aiChanges = [proposedChange({ action: 'update', itemId: 'on', name: 'onions', quantity: 2 }), proposedChange({ action: 'update', itemId: 'milk', name: 'milk', quantity: 1 })]
    fake.state.aiCooked = ['onion soup']
    fake.state.recipeAnswers.push([soup()])
    const real = fake.services.inventory.update
    let fails = true
    fake.services.inventory.update = async (id, p) => {
      if (id === 'milk' && fails) {
        fails = false
        throw new ServiceError('network')
      }
      return real(id, p)
    }
    renderApp(fake.services)
    await send('I made onion soup, 2 onions left, 1 L of milk left')
    await screen.findByRole('radio', { name: /Onion soup/ })
    fireEvent.click(screen.getByRole('button', { name: /Confirm 2 changes/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Confirm 1 change/ }))
    await screen.findByText('Inventory updated.')
    fireEvent.click(screen.getByRole('radio', { name: /Onion soup/ }))
    await screen.findByLabelText('Portions made', { exact: false })
    expect(screen.queryByText(/^Had 2/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Update the inventory' })).not.toBeInTheDocument()
    expect(fake.state.items.find((i) => i.id === 'on')).toMatchObject({ quantity: 2 })
  })

  it('one of several cans opened, saved in two tries: not taken off again', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'on', name: 'Tomatoes', quantity: 3, unit: 'can' }] })
    fake.state.aiChanges = [proposedChange({ action: 'update', itemId: 'on', name: 'tomatoes', quantity: null, openedDaysAgo: 0 })]
    fake.state.aiCooked = ['onion soup']
    fake.state.recipeAnswers.push([soup()])
    const real = fake.services.inventory.add
    let fails = true
    fake.services.inventory.add = async (...args) => {
      if (fails) {
        fails = false
        throw new ServiceError('unknown')
      }
      return real(...args)
    }
    renderApp(fake.services)
    await send('I opened a can of tomatoes and made onion soup')
    await screen.findByRole('radio', { name: /Onion soup/ })
    fireEvent.click(screen.getByRole('button', { name: /Confirm 1 change/ }))
    await screen.findByRole('alert')
    fireEvent.click(await screen.findByRole('button', { name: /Confirm 1 change/ }))
    await screen.findByText('Inventory updated.')
    fireEvent.click(screen.getByRole('radio', { name: /Onion soup/ }))
    await screen.findByLabelText('Portions made', { exact: false })
    expect(screen.queryByRole('checkbox', { name: /Tomatoes/ })).not.toBeInTheDocument()
  })

  it('food the sentence already covers gives the dish no share from another container', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'on', name: 'Onions', quantity: 3 }, { id: 'bag', name: 'Onions', quantity: 6 }] })
    fake.state.aiChanges = [proposedChange({ action: 'update', itemId: 'on', name: 'onions', quantity: 1 })]
    fake.state.aiCooked = ['onion soup']
    fake.state.recipeAnswers.push([soup()])
    renderApp(fake.services)
    await send('I made onion soup, 1 onion left')
    fireEvent.click(await screen.findByRole('button', { name: /Confirm 1 change/ }))
    await screen.findByText('Inventory updated.')
    fireEvent.click(screen.getByRole('radio', { name: /Onion soup/ }))
    await screen.findByLabelText('Portions made', { exact: false })
    expect(screen.queryByRole('checkbox', { name: /Onions/ })).not.toBeInTheDocument()
  })

  it('a change that can’t be saved leaves its food to the dish', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'on', name: 'Onions', quantity: 6, openedOn: day(-3) }] })
    fake.state.aiChanges = [proposedChange({ action: 'update', itemId: 'on', name: 'onions', quantity: null, openedDaysAgo: 0 })]
    fake.state.aiCooked = ['onion soup']
    fake.state.recipeAnswers.push([soup()])
    renderApp(fake.services)
    await send('I opened the onions and made onion soup')
    fireEvent.click(await screen.findByRole('radio', { name: /Onion soup/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Update the inventory' }))
    await waitFor(() => expect(fake.state.items[0].quantity).toBe(4))
  })

  it('a dish half saved: another dish still takes its share of the same food', async () => {
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'on', name: 'Onions', quantity: 10 }, { id: 'milk', name: 'Milk', quantity: 5 }] })
    const uses = (title: string, list: [string, string, string][]) => fakeRecipe({ title, servings: 4, ingredients: list.map(([name, quantity, itemId]) => ({ name, quantity, status: 'have', itemId })) as Recipe['ingredients'] })
    fake.state.aiCooked = ['onion soup', 'quiche']
    const both = [uses('Onion soup', [['onions', '2', 'on'], ['milk', '1', 'milk']]), uses('Quiche', [['onions', '3', 'on']])]
    fake.state.savedRecipes = both.map((recipe, i) => ({ id: `r${i}`, recipe, starred: false, createdAt: '2026-12-20T00:00:00Z' }))
    const real = fake.services.inventory.update
    let fails = true
    fake.services.inventory.update = async (id, p) => {
      if (id === 'milk' && fails) {
        fails = false
        throw new ServiceError('unknown')
      }
      return real(id, p)
    }
    renderApp(fake.services)
    await send('I made onion soup and a quiche')
    fireEvent.click(await screen.findByRole('radio', { name: /Onion soup/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Update the inventory' }))
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Update the inventory' }))
    await waitFor(() => expect(fake.state.items.find((i) => i.id === 'milk')).toMatchObject({ quantity: 4 }))
    fireEvent.click(screen.getByRole('radio', { name: /Quiche/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Update the inventory' }))
    await waitFor(() => expect(fake.state.items.find((i) => i.id === 'on')).toMatchObject({ quantity: 5 }))
  })

  it('a dish saved without an answer, the page left and back: not taken off twice; not saved: still offered', async () => {
    for (const lost of [true, false]) {
      const { fake, go, unmount } = kitchen()
      await send('I made onion soup')
      fireEvent.click(await screen.findByRole('radio', { name: /Onion soup/ }))
      const update = await screen.findByRole('button', { name: 'Update the inventory' })
      fake.state.noReads = true
      if (lost) fake.state.lostAnswers = 1
      else fake.state.writesBeforeFailure = 0
      fireEvent.click(update)
      await screen.findByRole('alert')
      fake.state.noReads = false
      act(() => fake.remoteChange({ type: 'upsert', item: fake.state.items[0] }))
      await act(async () => go('/inventory'))
      await act(async () => go(-1))
      fireEvent.click(await screen.findByRole('radio', { name: /Onion soup/ }))
      await screen.findByLabelText('Portions made', { exact: false })
      expect(screen.queryAllByRole('checkbox', { name: /Onions/ })).toHaveLength(lost ? 0 : 1)
      unmount()
    }
  })

  it('left while the dish is being taken off: Back does not offer it again', async () => {
    const { fake, go } = kitchen()
    const real = fake.services.inventory.update
    let answer = () => {}
    fake.services.inventory.update = async (...args) => {
      await new Promise<void>((r) => (answer = r))
      return real(...args)
    }
    await send('I made onion soup')
    fireEvent.click(await screen.findByRole('radio', { name: /Onion soup/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Update the inventory' }))
    await act(async () => go('/inventory'))
    await act(async () => answer())
    await waitFor(() => expect(fake.state.items[0].quantity).toBe(4))
    await act(async () => go(-1))
    await screen.findByRole('heading', { level: 1, name: 'Tell the app' })
    expect(screen.queryByRole('heading', { name: /onion soup/i })).not.toBeInTheDocument()
  })

  it('taken off once: Back shows it done, and asks for no other recipe', async () => {
    const { fake, go } = kitchen()
    await send('I made onion soup')
    fireEvent.click(await screen.findByRole('radio', { name: /Onion soup/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Update the inventory' }))
    await waitFor(() => expect(fake.state.items[0].quantity).toBe(4))
    const calls = fake.state.recipeCalls.length
    await act(async () => go('/inventory'))
    await screen.findByRole('heading', { level: 1, name: 'Inventory' })
    await act(async () => go(-1))
    await screen.findByRole('heading', { name: /onion soup/i })
    expect(screen.queryByRole('radio', { name: /Onion soup/ })).not.toBeInTheDocument()
    expect(fake.state.recipeCalls).toHaveLength(calls)
  })
})

describe('food added without being bought', () => {
  it('keeps its line on the shopping list: a part frozen, leftovers; food bought does not', async () => {
    const line = (name: string) => ({ id: name, name, quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-20T00:00:00Z' })
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'ch', name: 'Chicken breasts', canonicalName: 'chicken breast', quantity: 4, location: 'fridge' }] })
    fake.state.shoppingItems = [line('Chicken breasts'), line('Chili'), line('Butter')]
    fake.state.aiChanges = [
      proposedChange({ action: 'update', itemId: 'ch', name: 'chicken breasts', canonicalName: 'chicken breast', quantity: 2 }),
      proposedChange({ action: 'add', name: 'Chicken breasts', canonicalName: 'chicken breast', category: 'meat', quantity: 2, location: 'freezer' }),
      proposedChange({ action: 'add', name: 'Leftovers: Chili', canonicalName: 'leftovers', category: 'leftovers', quantity: null, location: 'fridge' }),
      proposedChange({ action: 'add', name: 'Butter', canonicalName: 'butter', category: 'dairy', quantity: 1, location: 'fridge' }),
    ]
    renderApp(fake.services)
    await send('I froze 2 of the 4 chicken breasts, there is chili left, I bought butter')
    fireEvent.click(await screen.findByRole('button', { name: /Confirm 4 changes/ }))
    await waitFor(() => expect(fake.state.shoppingItems.find((l) => l.name === 'Butter')).toMatchObject({ checked: true }))
    expect(fake.state.shoppingItems.filter((l) => !l.checked).map((l) => l.name)).toEqual(['Chicken breasts', 'Chili'])
  })

  it('a part put elsewhere is what left the first place; more than that was bought', () => {
    const chicken = fakeItem({ id: 'ch', name: 'Chicken breasts', canonicalName: 'chicken breast', quantity: 4, location: 'freezer' })
    const left = (quantity: number | null, openedDaysAgo: number | null = null) => proposedChange({ action: 'update', itemId: 'ch', name: 'chicken breasts', canonicalName: 'chicken breast', quantity, openedDaysAgo })
    const added = (quantity: number | null) => proposedChange({ action: 'add', name: 'Chicken breasts', canonicalName: 'chicken breast', category: 'meat', quantity, location: 'fridge' })
    expect(notBought(added(2), [left(2)], [chicken])).toBe(true)
    expect(notBought(added(6), [left(3)], [chicken])).toBe(false)
    expect(notBought(added(1), [left(null, 0)], [chicken])).toBe(false)
    // 2 packs next to 500 g left of 800 g: can't be compared, so bought.
    const grams = { ...chicken, quantity: 800, unit: 'g' }
    expect(notBought({ ...added(2), unit: 'pack' }, [{ ...left(500), unit: 'g' }], [grams])).toBe(false)
    expect(notBought({ ...added(300), unit: 'g' }, [{ ...left(500), unit: 'g' }], [grams])).toBe(true)
  })
})
