import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom'
import i18n from './i18n'
import { planText, type ReviewChange } from './lib/proposals'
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

  it('taken off once: Back shows it done, and asks for no other recipe', async () => {
    let go: NavigateFunction
    function Nav() {
      go = useNavigate()
      return null
    }
    const fake = createFakeServices({ ...signedIn, items: [{ id: 'on', name: 'Onions', quantity: 6 }] })
    fake.state.aiCooked = ['onion soup']
    fake.state.recipeAnswers.push([soup()], [soup()])
    render(
      <MemoryRouter initialEntries={['/']}>
        <Root services={fake.services} />
        <Nav />
      </MemoryRouter>,
    )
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
})
