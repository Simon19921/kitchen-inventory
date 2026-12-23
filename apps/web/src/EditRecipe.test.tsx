import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { openMore } from './test/more'
import { renderApp } from './test/render'
import { ServiceError, type SavedRecipe } from './services/types'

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
    await screen.findByRole('heading', { name: 'Saved recipes' })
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

  it('never writes over a change from another phone without saying so: Save again replaces it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Old soup')]
    renderApp(fake.services, '/recipes/saved')
    await openEditor('Old soup')
    const theirs = (note: string) => {
      fake.state.savedRecipes = [{ ...fake.state.savedRecipes[0], recipe: { ...fake.state.savedRecipes[0].recipe, note } }]
    }
    const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    const message = 'This recipe was changed on another phone while you were editing. Save again to replace it with your version.'
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'My soup' } })
    theirs('Their note.')
    save()
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('My soup')
    expect(fake.state.savedRecipes[0].recipe).toMatchObject({ title: 'Old soup', note: 'Their note.' })
    // Changed yet again: said again.
    theirs('Another note.')
    save()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save the changes' })).toBeEnabled())
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(fake.state.savedRecipes[0].recipe.title).toBe('Old soup')
    save()
    await screen.findByRole('heading', { name: 'Saved recipes' })
    expect(fake.state.savedRecipes[0].recipe.title).toBe('My soup')
    expect(fake.state.savedRecipes[0].recipe).not.toHaveProperty('note')
  })

  it('says so when the other phone only changed the meal; its own lost answer is no one else’s change', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Old soup')]
    renderApp(fake.services, '/recipes/saved')
    await openEditor('Old soup')
    const name = (value: string) => fireEvent.change(screen.getByLabelText('Name'), { target: { value } })
    const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    // Saved, but the answer is lost; then corrected again.
    const real = fake.services.recipes.updateSaved
    vi.spyOn(fake.services.recipes, 'updateSaved').mockImplementationOnce(async (...a) => {
      await real(...a)
      throw new ServiceError('network')
    })
    name('My soup')
    save()
    await screen.findByRole('alert')
    expect(fake.state.savedRecipes[0].recipe.title).toBe('My soup')
    name('My good soup')
    save()
    await screen.findByRole('heading', { name: 'Saved recipes' })
    expect(fake.state.savedRecipes[0].recipe.title).toBe('My good soup')

    await openEditor('My good soup')
    const r = fake.state.savedRecipes[0]
    fake.state.savedRecipes = [{ ...r, recipe: { ...r.recipe, mealType: r.recipe.mealType === 'lunch' ? 'supper' : 'lunch' } }]
    name('Soup')
    save()
    expect(await screen.findByText(/^This recipe was changed on another phone/)).toBeInTheDocument()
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
    expect(await screen.findByRole('heading', { name: 'Mes recettes' })).toBeInTheDocument()
    expect(fake.state.savedRecipes[0].recipe.title).toBe('Old soup')
  })
})

describe('change a saved recipe by asking', () => {
  const ask = (text: string) => {
    fireEvent.change(screen.getByLabelText('Ask Chef Popote to change it'), { target: { value: text } })
    fireEvent.click(screen.getByRole('button', { name: 'Make the change' }))
  }
  const veggie = fakeRecipe({
    title: 'Leek and tofu soup', minutes: 25, difficulty: 'medium', servings: 6, tip: 'Press the tofu.',
    ingredients: [
      { name: 'Tofu', quantity: '600 g', status: 'missing', itemId: null },
      { name: 'Rice', quantity: '300 g', status: 'have', itemId: 'rice' },
    ],
    steps: ['Fry the tofu.', 'Add the rice.'],
  })
  const setup = async (p: Partial<SavedRecipe['recipe']> = {}) => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Old soup', { source: { site: 'ricardocuisine.com', url: 'https://www.ricardocuisine.com/recettes/1' }, note: 'Less salt.', tip: 'Old tip', ...p })]
    renderApp(fake.services, '/recipes/saved')
    await openEditor('Old soup')
    return fake
  }

  it('fills in the whole form, says what changed, and saves only with Save', async () => {
    const fake = await setup()
    fake.state.editAnswers = [{ recipe: veggie, changes: ['Chicken replaced by 600 g of tofu.', 'For 6 people.'] }]
    // What is already changed by hand goes with the request.
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'My soup' } })
    expect(screen.getByRole('button', { name: 'Make the change' })).toBeDisabled()
    ask('Make it vegetarian, for 6')
    expect(screen.getByRole('button', { name: 'Save the changes' })).toBeDisabled()
    const done = await screen.findByRole('group', { name: 'Changed below, not saved yet:' })
    expect(done).toHaveTextContent('Chicken replaced by 600 g of tofu.')
    await waitFor(() => expect(done).toHaveFocus())
    expect(fake.state.editCalls[0]).toMatchObject({ request: 'Make it vegetarian, for 6', language: 'en', recipe: { title: 'My soup', note: 'Less salt.' } })
    expect(screen.getByLabelText('Name')).toHaveValue('Leek and tofu soup')
    expect(screen.getByLabelText('Servings')).toHaveValue('6')
    expect(screen.getByLabelText('Time (minutes)')).toHaveValue('25')
    expect(screen.getByLabelText('Ingredient 1')).toHaveValue('Tofu')
    expect(screen.queryByLabelText('Ingredient 3')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Step 2')).toHaveValue('Add the rice.')
    expect(fake.state.savedRecipes[0].recipe.title).toBe('Old soup')

    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    await waitFor(() => expect(fake.state.savedRecipes[0].recipe.title).toBe('Leek and tofu soup'))
    expect(fake.state.savedRecipes[0].recipe).toMatchObject({
      servings: 6, difficulty: 'medium', tip: 'Press the tofu.', note: 'Less salt.', source: { site: 'ricardocuisine.com' }, ingredients: veggie.ingredients,
    })
  })

  it('Undo goes back one change at a time, to what was typed before', async () => {
    const fake = await setup()
    fake.state.editAnswers = [{ recipe: veggie, changes: ['First.'] }]
    fireEvent.change(screen.getByLabelText('Servings'), { target: { value: '3' } })
    ask('Make it vegetarian')
    await screen.findByText('First.')
    ask('for 8')
    await screen.findByText('Now for 8 people.')
    expect(screen.getByLabelText('Servings')).toHaveValue('8')
    fireEvent.click(screen.getByRole('button', { name: 'Undo this change' }))
    expect(screen.getByLabelText('Servings')).toHaveValue('6')
    expect(screen.getByText('First.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo this change' }))
    expect(screen.getByLabelText('Servings')).toHaveValue('3')
    expect(screen.getByLabelText('Name')).toHaveValue('Old soup')
    expect(screen.getByLabelText('Ingredient 1')).toHaveValue('Chicken')
    expect(screen.queryByRole('group', { name: /^Changed below/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    await waitFor(() => expect(fake.state.savedRecipes[0].recipe).toMatchObject({ servings: 3, tip: 'Old tip' }))
  })

  it('shows why a change was not made, a used-up day and a busy AI, and leaves the form alone', async () => {
    const fake = await setup()
    fake.state.editAnswers = [{ recipe: null, changes: [], reason: 'I can only change this recipe.' }, new ServiceError('household_limit'), new ServiceError('ai_busy')]
    ask('Write a poem')
    expect(await screen.findByRole('alert')).toHaveTextContent('I can only change this recipe.')
    // What was typed stays, to say it another way.
    expect(screen.getByLabelText('Ask Chef Popote to change it')).toHaveValue('Write a poem')
    ask('for 6')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(i18n.t('recipes.limit')))
    ask('for 6')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(i18n.t('errors.ai_busy')))
    expect(screen.getByLabelText('Name')).toHaveValue('Old soup')
    expect(screen.getByRole('button', { name: 'Save the changes' })).toBeEnabled()
  })

  it('a new meal has nothing to change yet', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/recipes/saved/new')
    await screen.findByRole('heading', { name: 'New meal' })
    expect(screen.queryByLabelText('Ask Chef Popote to change it')).not.toBeInTheDocument()
  })
})
