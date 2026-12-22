import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { openMore } from './test/more'
import { renderApp } from './test/render'
import type { SavedRecipe } from './services/types'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const food = [
  { id: 'chicken', name: 'Chicken', location: 'fridge' as const },
  { id: 'rice', name: 'Rice', location: 'pantry' as const },
]
const saved = (title: string, p: Partial<SavedRecipe['recipe']> = {}): SavedRecipe => ({
  id: `s-${title}`,
  recipe: fakeRecipe({ title, ...p }),
  starred: false,
  createdAt: '2026-12-01T00:00:00Z',
})

async function openEditor(title: string) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${title}`) }))
  openMore(screen.getByRole('article', { name: title }))
  fireEvent.click(within(screen.getByRole('article', { name: title })).getByRole('link', { name: 'Edit the recipe' }))
  return screen.findByRole('heading', { name: 'Edit the recipe' })
}

describe('edit a saved recipe', () => {
  it('fixes the name, amounts, ingredients and steps, adds a note, and the card shows it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Old soup', { source: { site: 'ricardocuisine.com', url: 'https://www.ricardocuisine.com/recettes/1' } })]
    renderApp(fake.services, '/recipes/saved')
    await openEditor('Old soup')

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Leek and chicken soup' } })
    fireEvent.change(screen.getByLabelText('Time (minutes)'), { target: { value: '45' } })
    fireEvent.change(screen.getByLabelText('Amount for ingredient 2'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Ingredient 1'), { target: { value: 'Tofu' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add an ingredient' }))
    const added = screen.getByLabelText('Ingredient 4')
    await waitFor(() => expect(added).toHaveFocus())
    fireEvent.change(added, { target: { value: 'Rice' } })
    fireEvent.change(screen.getByLabelText('Amount for ingredient 4'), { target: { value: '1 cup' } })
    fireEvent.click(screen.getByRole('button', { name: 'Remove step 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add a step' }))
    fireEvent.change(screen.getByLabelText('Step 2'), { target: { value: 'Serve hot.' } })
    fireEvent.change(screen.getByLabelText('Your note'), { target: { value: 'Less salt.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))

    // Back on the saved list, with the edited card.
    fireEvent.click(await screen.findByRole('button', { name: /^Leek and chicken soup/ }))
    const card = screen.getByRole('article', { name: 'Leek and chicken soup' })
    expect(within(card).getByText('Your note:').parentElement).toHaveTextContent('Your note: Less salt.')
    // Rice is in the inventory: the new line counts as had (its cup shown in metric); Tofu is not.
    expect(within(card).getByText('Rice (250 mL)')).toBeInTheDocument()
    expect(within(card).getByText('Tofu (500 g)')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: /ricardocuisine\.com/ })).toBeInTheDocument()

    const [s] = fake.state.savedRecipes
    expect(s.recipe).toMatchObject({ title: 'Leek and chicken soup', minutes: 45, servings: 4, steps: ['Cook.', 'Serve hot.'], note: 'Less salt.', source: { site: 'ricardocuisine.com' } })
    expect(s.recipe.ingredients).toEqual([
      { name: 'Tofu', quantity: '500 g', status: 'missing', itemId: null },
      { name: 'Leek', quantity: '2', status: 'missing', itemId: null },
      { name: 'Salt', quantity: null, status: 'staple', itemId: null },
      { name: 'Rice', quantity: '1 cup', status: 'missing', itemId: null },
    ])
  })

  it('needs a name and refuses one another saved recipe has; empty lines are dropped and the note can be cleared', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Old soup', { note: 'Old note' }), saved('Chili')]
    renderApp(fake.services, '/recipes/saved')
    await openEditor('Old soup')
    const name = screen.getByLabelText('Name')
    fireEvent.change(name, { target: { value: '  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    expect(await screen.findByText('Give the recipe a name.')).toBeInTheDocument()
    expect(name).toHaveFocus()

    fireEvent.change(name, { target: { value: 'chili' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    expect(await screen.findByText('Another saved recipe already has this name.')).toBeInTheDocument()

    fireEvent.change(name, { target: { value: 'Soup' } })
    fireEvent.change(screen.getByLabelText('Time (minutes)'), { target: { value: '0' } })
    expect(screen.getByText('From 1 to 600 minutes.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save the changes' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Time (minutes)'), { target: { value: '20' } })
    fireEvent.change(screen.getByLabelText('Ingredient 2'), { target: { value: ' ' } })
    fireEvent.change(screen.getByLabelText('Step 1'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Your note'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    await screen.findByRole('heading', { name: 'Saved recipes and favorites' })
    const soup = fake.state.savedRecipes.find((s) => s.id === 's-Old soup')!.recipe
    expect(soup.title).toBe('Soup')
    expect(soup.ingredients.map((g) => g.name)).toEqual(['Chicken', 'Salt'])
    expect(soup.ingredients[0]).toMatchObject({ status: 'have', itemId: 'chicken' })
    expect(soup.steps).toEqual(['Serve.'])
    expect(soup).not.toHaveProperty('note')
  })

  it('a recipe removed on another phone says so, opened directly or when saving', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Old soup')]
    renderApp(fake.services, '/recipes/saved')
    await openEditor('Old soup')
    fake.state.savedRecipes = []
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    expect(await screen.findByText('This recipe is no longer saved. It may have been removed on another phone.')).toBeInTheDocument()
  })

  it('Cancel goes back without saving; the page reads in French', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Old soup')]
    renderApp(fake.services, '/recipes/saved')
    await openEditor('Old soup')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Changed' } })
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByRole('heading', { name: 'Modifier la recette' })).toBeInTheDocument()
    expect(screen.getByLabelText('Quantité de l’ingrédient 1')).toHaveValue('500 g')
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(await screen.findByRole('heading', { name: 'Recettes enregistrées et favoris' })).toBeInTheDocument()
    expect(fake.state.savedRecipes[0].recipe.title).toBe('Old soup')
  })
})
