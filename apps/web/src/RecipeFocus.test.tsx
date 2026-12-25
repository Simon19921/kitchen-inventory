import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { clearMemory } from './lib/memory'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

const food = [{ id: 'chicken', name: 'Chicken', location: 'fridge' as const }]

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  clearMemory()
  await act(() => i18n.changeLanguage('en'))
})

async function openRecipes(opts: Parameters<typeof createFakeServices>[0] = {}, path = '/recipes') {
  const fake = createFakeServices({ signedIn: true, household: true, items: food, ...opts })
  renderApp(fake.services, path)
  return fake
}
const firstCard = async () => (await screen.findAllByRole('article'))[0]
const focus = () => screen.queryByRole('dialog', { name: /.+/ })

async function openFull(card: HTMLElement) {
  fireEvent.click(within(card).getByRole('button', { name: 'See the whole recipe' }))
  return screen.findByRole('dialog')
}

describe('a recipe card full screen', () => {
  it('opens with a tap on the card, all the steps shown, and Back closes it', async () => {
    await openRecipes()
    const card = await firstCard()
    fireEvent.click(within(card).getByRole('heading', { level: 3 }))
    const full = await screen.findByRole('dialog')
    expect(within(full).getByText('Steps').closest('details')).toBeNull()
    expect(within(full).getByText('Cook.')).toBeVisible()
    act(() => window.history.back())
    await waitFor(() => expect(focus()).toBeNull())
    expect(screen.getAllByRole('article')[0]).toBe(card)
  })

  it('does not open from a button on the card, and keeps the servings when closed', async () => {
    await openRecipes()
    const card = await firstCard()
    fireEvent.click(within(card).getByRole('button', { name: /more servings|add a serving/i }))
    expect(focus()).toBeNull()
    const full = await openFull(card)
    const servings = within(full).getByRole('status', { name: '' }).textContent
    fireEvent.click(within(full).getByRole('button', { name: 'Close the recipe' }))
    await waitFor(() => expect(focus()).toBeNull())
    expect(within(card).getByRole('group', { name: /servings/i }).textContent).toContain(servings)
  })

  it('Escape in cooking mode closes cooking mode only', async () => {
    await openRecipes()
    const full = await openFull(await firstCard())
    fireEvent.click(within(full).getByRole('button', { name: 'Cooking mode' }))
    const cooking = await screen.findByRole('dialog', { name: /^Cooking mode:/ })
    fireEvent.keyDown(within(cooking).getByRole('button', { name: 'Close cooking mode' }), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /^Cooking mode:/ })).toBeNull())
    expect(focus()).not.toBeNull()
  })

  it('edits a suggestion not saved yet: it is saved, and the card shows the change', async () => {
    const fake = await openRecipes()
    const card = await firstCard()
    const full = await openFull(card)
    fireEvent.click(within(full).getByRole('button', { name: 'Edit the recipe' }))
    const step = await within(full).findByRole('textbox', { name: 'Step 1' })
    fireEvent.change(step, { target: { value: 'Simmer slowly.' } })
    fireEvent.click(within(full).getByRole('button', { name: 'Save the changes' }))
    await waitFor(() => expect(within(full).queryByRole('textbox', { name: 'Step 1' })).toBeNull())
    expect(within(full).getByText('Simmer slowly.')).toBeVisible()
    const saved = await fake.services.recipes.saved('h1')
    expect(saved).toHaveLength(1)
    expect(saved[0].starred).toBe(false)
    expect(saved[0].recipe.steps[0]).toBe('Simmer slowly.')
  })

  it('Cancel leaves the form without keeping what was typed', async () => {
    const fake = await openRecipes()
    const full = await openFull(await firstCard())
    const edit = () => fireEvent.click(within(full).getByRole('button', { name: 'Edit the recipe' }))
    edit()
    fireEvent.change(await within(full).findByRole('textbox', { name: 'Step 1' }), { target: { value: 'Nope.' } })
    fireEvent.click(within(full).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(within(full).queryByRole('textbox', { name: 'Step 1' })).toBeNull())
    edit()
    expect(await within(full).findByRole('textbox', { name: 'Step 1' })).toHaveValue('Cook.')
    expect(await fake.services.recipes.saved('h1')).toHaveLength(0)
  })

  it('edits a saved recipe from the saved list without leaving it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    await fake.services.recipes.save('h1', fakeRecipe({ title: 'Soup' }), true)
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /Soup/, expanded: false }))
    const full = await openFull(await firstCard())
    fireEvent.click(within(full).getByRole('button', { name: 'Edit the recipe' }))
    fireEvent.change(await within(full).findByRole('textbox', { name: 'Name' }), { target: { value: 'Leek soup' } })
    fireEvent.click(within(full).getByRole('button', { name: 'Save the changes' }))
    await waitFor(() => expect(screen.getByRole('article', { name: 'Leek soup' })).toBeVisible())
    expect((await fake.services.recipes.saved('h1')).map((s) => s.recipe.title)).toEqual(['Leek soup'])
  })
})
