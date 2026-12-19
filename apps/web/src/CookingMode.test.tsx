import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => {
  Reflect.deleteProperty(navigator, 'wakeLock')
})

const recipe = fakeRecipe({
  title: 'Chicken soup',
  servings: 2,
  ingredients: [
    { name: 'Chicken', quantity: '500 g', status: 'have', itemId: 'chicken' },
    { name: 'Leek', quantity: '1', status: 'missing', itemId: null },
    { name: 'Salt', quantity: 'to taste', status: 'staple', itemId: null },
  ],
  steps: ['Brown the chicken.', 'Add the leek and water.', 'Simmer 20 minutes.'],
})

function open(role?: 'owner' | 'recipes') {
  const fake = createFakeServices({
    signedIn: true,
    household: true,
    myRole: role,
    items: [{ id: 'chicken', name: 'Chicken', quantity: 1, unit: 'kg', location: 'fridge' }],
  })
  fake.state.recipeAnswers = [[recipe]]
  renderApp(fake.services, '/recipes')
  return fake
}

describe('servings', () => {
  it('more servings scale the amounts, the shopping list and I made it; Back to resets', async () => {
    const fake = open()
    const card = await screen.findByRole('article', { name: 'Chicken soup' })
    const servings = within(card).getByRole('group', { name: 'Servings' })
    expect(within(servings).getByText('2 servings')).toBeInTheDocument()
    fireEvent.click(within(servings).getByRole('button', { name: 'More servings' }))
    fireEvent.click(within(servings).getByRole('button', { name: 'More servings' }))
    expect(within(servings).getByText('4 servings')).toBeInTheDocument()
    expect(within(card).getByText('Chicken (1000 g)')).toBeInTheDocument()
    expect(within(card).getByText('Leek (2)')).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: /^Add 1 missing/ }))
    await waitFor(() => expect(fake.state.shoppingItems.map((i) => [i.name, i.quantity])).toEqual([['Leek', '2']]))

    fireEvent.click(within(card).getByRole('button', { name: 'I made it' }))
    const panel = within(card).getByRole('region', { name: 'What’s left after cooking?' })
    expect(within(panel).getByText('Had 1 kg · the recipe uses 1000 g')).toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancel' }))

    fireEvent.click(within(servings).getByRole('button', { name: 'Back to 2' }))
    expect(within(card).getByText('Chicken (500 g)')).toBeInTheDocument()
    expect(within(servings).getByRole('button', { name: 'Fewer servings' })).toBeEnabled()
    fireEvent.click(within(servings).getByRole('button', { name: 'Fewer servings' }))
    expect(within(servings).getByRole('button', { name: 'Fewer servings' })).toBeDisabled()
    expect(within(card).getByText('Chicken (250 g)')).toBeInTheDocument()
  })
})

describe('household usual portions', () => {
  it('is set in More → Food and recipes, by managers only', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/food')
    const select = await screen.findByRole('combobox', { name: 'Usual portions' })
    expect(select).toHaveValue('')
    fireEvent.change(select, { target: { value: '6' } })
    expect(await screen.findByRole('status')).toHaveTextContent('Saved')
    expect(fake.state.mine?.household.defaultServings).toBe(6)
    expect(select).toHaveValue('6')
  })

  it('a member sees it but can’t change it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, myRole: 'member' })
    renderApp(fake.services, '/more/food')
    expect(await screen.findByRole('combobox', { name: 'Usual portions' })).toBeDisabled()
  })

  it('recipe cards open at the household’s portions; Back to shows the recipe’s own', async () => {
    const fake = open()
    await fake.services.households.update('h1', { defaultServings: 6 })
    const card = await screen.findByRole('article', { name: 'Chicken soup' })
    const servings = within(card).getByRole('group', { name: 'Servings' })
    expect(within(servings).getByText('6 servings')).toBeInTheDocument()
    expect(within(card).getByText('Chicken (1500 g)')).toBeInTheDocument()
    fireEvent.click(within(servings).getByRole('button', { name: 'Back to 2' }))
    expect(within(card).getByText('Chicken (500 g)')).toBeInTheDocument()
  })
})

describe('cooking mode', () => {
  it('shows the ingredients, then one step at a time, keeps the screen on, and ends with I made it', async () => {
    const release = vi.fn(async () => {})
    const request = vi.fn(async () => ({ release }))
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    open()
    const card = await screen.findByRole('article', { name: 'Chicken soup' })
    fireEvent.click(within(card).getByRole('button', { name: 'More servings' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))

    const dialog = screen.getByRole('dialog', { name: 'Cooking mode: Chicken soup' })
    const page = screen.getByRole('main', { hidden: true }).closest('body > *')
    expect(page).toHaveAttribute('inert')
    expect(within(dialog).getByRole('heading', { name: 'Ingredients for 3 servings' })).toHaveFocus()
    expect(within(dialog).getByText('· 750 g')).toBeInTheDocument()
    expect(within(dialog).getByText('Not in your inventory')).toBeInTheDocument()
    expect(await within(dialog).findByText('The screen stays on while you cook.')).toBeInTheDocument()
    expect(request).toHaveBeenCalledWith('screen')
    expect(within(dialog).getByRole('button', { name: 'Previous' })).toBeDisabled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Start' }))
    expect(within(dialog).getByRole('heading', { name: 'Step 1 of 3' })).toBeInTheDocument()
    expect(within(dialog).getByText('Brown the chicken.')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Next step' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Next step' }))
    expect(within(dialog).getByText('Simmer 20 minutes.')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Next step' })).not.toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: 'I made it' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(page).not.toHaveAttribute('inert')
    await waitFor(() => expect(release).toHaveBeenCalled())
    const panel = within(card).getByRole('region', { name: 'What’s left after cooking?' })
    expect(within(panel).getByText('Had 1 kg · the recipe uses 750 g')).toBeInTheDocument()
  })

  it('Escape or Done closes it; without the right to change the inventory there is no I made it; French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    open('recipes')
    const card = await screen.findByRole('article', { name: 'Chicken soup' })
    const button = within(card).getByRole('button', { name: 'Mode cuisine' })
    fireEvent.click(button)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button).toHaveFocus()

    fireEvent.click(button)
    const dialog = screen.getByRole('dialog', { name: /^Mode cuisine\s:\sChicken soup$/ })
    expect(within(dialog).getByRole('heading', { name: 'Ingrédients pour 2 portions' })).toBeInTheDocument()
    expect(within(dialog).queryByText(/écran reste allumé/)).not.toBeInTheDocument() // no Wake Lock here
    fireEvent.click(within(dialog).getByRole('button', { name: 'Commencer' }))
    expect(within(dialog).getByRole('heading', { name: 'Étape 1 sur 3' })).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Étape suivante' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Étape suivante' }))
    expect(within(dialog).queryByRole('button', { name: 'J’ai fait cette recette' })).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Terminé' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

})
