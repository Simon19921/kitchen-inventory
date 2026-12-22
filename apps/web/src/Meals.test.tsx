import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { openMore } from './test/more'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const food = [{ id: 'potatoes', name: 'Potatoes', location: 'pantry' as const }]

async function openNewMeal() {
  fireEvent.click(await screen.findByRole('link', { name: /^New meal without a recipe/ }))
  return screen.findByRole('heading', { name: 'New meal' })
}

describe('a meal without a recipe (fondue, raclette)', () => {
  it('is made from a name and its items, saved as a favorite, and checked against the inventory', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/saved')
    await openNewMeal()
    // Supper unless chosen otherwise; no time or steps to give.
    expect(within(screen.getByRole('radiogroup', { name: 'Meal' })).getByRole('radio', { name: 'Supper' })).toBeChecked()
    expect(screen.queryByLabelText('Time (minutes)')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add a step' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save the meal' }))
    expect(await screen.findByText('Give the meal a name.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Raclette' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the meal' }))
    expect(await screen.findByText('Add at least one item.')).toBeInTheDocument()
    const first = screen.getByLabelText('Item 1')
    await waitFor(() => expect(first).toHaveFocus())
    fireEvent.change(first, { target: { value: 'Raclette cheese' } })
    fireEvent.change(screen.getByLabelText('Amount for item 1'), { target: { value: '800 g' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add an item' }))
    fireEvent.change(screen.getByLabelText('Item 2'), { target: { value: 'Potatoes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the meal' }))

    // Back on the saved list, among the favorites: the potatoes are there, the cheese is not.
    const row = await screen.findByRole('button', { name: /^Raclette/ })
    expect(row).toHaveTextContent('Meal without a recipe · 1 to buy')
    expect(within(screen.getByRole('region', { name: 'Your favorites' })).getByRole('button', { name: /^Raclette/ })).toBeInTheDocument()
    fireEvent.click(row)
    const card = screen.getByRole('article', { name: 'Raclette' })
    expect(within(card).getByText('Meal without a recipe')).toBeInTheDocument()
    expect(within(card).queryByText('Steps')).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Cooking mode' })).not.toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Add 1 to list: the missing item' })).toBeInTheDocument()

    const [s] = fake.state.savedRecipes
    expect(s.starred).toBe(true)
    expect(s.recipe).toMatchObject({ title: 'Raclette', kind: 'meal', minutes: 0, steps: [], source: null })
    expect(s.recipe.ingredients.map((g) => [g.name, g.quantity])).toEqual([
      ['Raclette cheese', '800 g'],
      ['Potatoes', null],
    ])
  })

  it('never replaces a saved recipe of the same name; it can be left out of the favorites, and edited without time or steps', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.savedRecipes = [{ id: 's-1', recipe: fakeRecipe({ title: 'Fondue' }), starred: false, createdAt: '2026-12-01T00:00:00Z' }]
    renderApp(fake.services, '/recipes/saved')
    await openNewMeal()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'fondue' } })
    fireEvent.change(screen.getByLabelText('Item 1', { exact: true }), { target: { value: 'Broth' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the meal' }))
    expect(await screen.findByText(/already/i)).toBeInTheDocument()
    expect(fake.state.savedRecipes).toHaveLength(1)

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Chinese fondue' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Favorite: suggest it from time to time' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save the meal' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Chinese fondue/ }))
    const meal = fake.state.savedRecipes.find((s) => s.recipe.title === 'Chinese fondue')
    expect(meal?.starred).toBe(false)

    openMore(screen.getByRole('article', { name: 'Chinese fondue' }))
    fireEvent.click(within(screen.getByRole('article', { name: 'Chinese fondue' })).getByRole('link', { name: 'Edit the meal' }))
    expect(await screen.findByRole('heading', { name: 'Edit the meal' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Time (minutes)')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add a step' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Amount for item 1'), { target: { value: '2 L' } })
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Meal' })).getByRole('radio', { name: 'Lunch' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    await waitFor(() => expect(fake.state.savedRecipes.find((s) => s.id === meal?.id)?.recipe.ingredients[0].quantity).toBe('2 L'))
    expect(fake.state.savedRecipes.find((s) => s.id === meal?.id)?.recipe.mealType).toBe('lunch')
  })

  it('reads in French and starts at the household’s usual portions', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.mine!.household.defaultServings = 6
    renderApp(fake.services, '/recipes/saved/new')
    expect(await screen.findByRole('heading', { name: 'Nouveau repas' })).toBeInTheDocument()
    expect(screen.getByLabelText('Portions')).toHaveValue('6')
    expect(screen.getByRole('button', { name: 'Enregistrer le repas' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Favori\u00a0: le suggérer de temps en temps' })).toBeChecked()
  })
})
