import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { anyFood, firstAnyFood, foodsOfKind } from './lib/anyFood'
import { withInventory } from './lib/recipes'
import { clearAllCaches } from './lib/cache'
import { createFakeServices, fakeItem, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(() => clearAllCaches())

const g = (name: string, quantity: string | null = null) => ({ name, quantity, status: 'missing' as const, itemId: null })

describe('an ingredient that is just "meat" (owner question 2026-12-23)', () => {
  it('knows the ones that name no food, in English and French', () => {
    for (const n of ['Meat', 'any ground meat of your choice', 'Viande', 'viande hachée au choix', 'Viande à ragoût']) expect(anyFood(n), n).toBe('meat')
    expect(anyFood('Volaille')).toBe('poultry')
    for (const n of ['Fish fillets', 'Poisson blanc', 'Seafood']) expect(anyFood(n), n).toBe('fish')
    for (const n of ['Protein of your choice', 'meat or fish']) expect(anyFood(n), n).toBe('protein')
    for (const [n, kind] of Object.entries({ 'Légumes au choix': 'vegetables', 'Grated cheese': 'cheese', 'Fromage râpé': 'cheese', Pâtes: 'pasta', 'Short pasta': 'pasta', 'Canned beans': 'beans', 'Légumineuses': 'beans', 'Fresh herbs': 'herbs', Bouillon: 'broth', 'Fruits de saison': 'fruit' })) expect(anyFood(n), n).toBe(kind)
    const named = ['Ground beef', 'Smoked meat', 'Fish sauce', 'Viande des Grisons', 'Meatballs', 'White beans', 'Green beans', 'Fromage blanc', 'Fromage frais', 'Cream cheese', 'Mixed vegetables', 'Pâte à pizza', 'Pâtés', 'Beef broth', 'Fruits de mer', 'Noix de coco', 'Fruit and nuts', '']
    for (const n of named) expect(anyFood(n), n).toBeNull()
  })

  it('any meat of the household counts, without saying which one', () => {
    const items = [
      fakeItem({ id: 'b', name: 'Ground beef', category: 'meat' }),
      fakeItem({ id: 'c', name: 'Cuisses de poulet', category: 'meat' }),
      fakeItem({ id: 's', name: 'Salmon', category: 'seafood' }),
      fakeItem({ id: 'm', name: 'Viande', category: 'meat' }),
    ]
    expect(foodsOfKind('meat', items).map((i) => i.id)).toEqual(['b', 'c'])
    expect(foodsOfKind('poultry', items).map((i) => i.id)).toEqual(['c'])
    expect(foodsOfKind('fish', items).map((i) => i.id)).toEqual(['s'])
    const pantry = [
      fakeItem({ id: 'ched', name: 'Cheddar', category: 'dairy' }),
      fakeItem({ id: 'milk', name: 'Lait', canonicalName: 'milk', category: 'dairy' }),
      fakeItem({ id: 'broc', name: 'Brocoli', category: 'produce' }),
      fakeItem({ id: 'ail', name: 'Ail', category: 'produce' }),
      fakeItem({ id: 'pen', name: 'Penne', canonicalName: 'pasta', category: 'grains' }),
      fakeItem({ id: 'len', name: 'Lentilles', category: 'canned' }),
      fakeItem({ id: 'hv', name: 'Haricots verts', canonicalName: 'green beans', category: 'produce' }),
    ]
    for (const [kind, ids] of [['cheese', ['ched']], ['vegetables', ['broc', 'hv']], ['pasta', ['pen']], ['beans', ['len']], ['nuts', []]] as const) expect(foodsOfKind(kind, pantry).map((i) => i.id), kind).toEqual(ids)
    // The AI already took the household's cheddar for "Cheese"; meat is asked before cheese.
    expect(firstAnyFood(fakeRecipe({ ingredients: [{ ...g('Cheese'), status: 'have', itemId: 'ched' }] }), pantry)).toBeNull()
    expect(firstAnyFood(fakeRecipe({ ingredients: [g('Cheese'), g('Meat')] }), pantry)?.kind).toBe('meat')
    const recipe = fakeRecipe({ ingredients: [g('Meat', '500 g')] })
    expect(withInventory(recipe, items.slice(0, 1)).ingredients[0]).toMatchObject({ status: 'have', itemId: null })
    expect(withInventory(recipe, items.slice(2, 3)).ingredients[0]).toMatchObject({ status: 'missing' })
  })

  it('asks which one on the card, adjusts the recipe for it, and goes back', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'b', name: 'Ground beef', category: 'meat', quantity: 450, unit: 'g' }, { id: 's', name: 'Salmon', category: 'seafood' }] })
    const tacos = fakeRecipe({ title: 'Tacos', servings: 4, ingredients: [g('Meat', '500 g'), g('Tortillas', '8')], steps: ['Cook the meat.'] })
    fake.state.savedRecipes = [{ id: 'sv', recipe: tacos, starred: false, createdAt: new Date().toISOString() }] as typeof fake.state.savedRecipes
    fake.state.editAnswers = [{
      recipe: { ...tacos, title: 'Beef tacos', ingredients: [{ ...g('Ground beef', '500 g'), status: 'have', itemId: 'b' }, g('Tortillas', '8')], steps: ['Brown the beef to 71 °C.'] },
      changes: ['Ground beef cooked to 71 °C.'],
    }]
    const { unmount } = renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Tacos/ }))
    const ask = await screen.findByRole('region', { name: 'Which meat will you use?' })
    expect(within(ask).queryByRole('button', { name: 'Salmon' })).not.toBeInTheDocument()
    fireEvent.click(within(ask).getByRole('button', { name: 'Ground beef' }))

    expect(await screen.findByText('Adjusted for this time: Ground beef')).toBeInTheDocument()
    expect(fake.state.editCalls).toHaveLength(1)
    expect(fake.state.editCalls[0].request).toContain('Use “Ground beef” as the “Meat”')
    expect(screen.getByText('Brown the beef to 71 °C.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Which meat will you use?' })).not.toBeInTheDocument()
    // The saved recipe still says meat, and folding the card doesn't ask again.
    expect(fake.state.savedRecipes[0].recipe.title).toBe('Tacos')
    fireEvent.click(screen.getByRole('button', { name: /^Tacos/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Tacos/ }))
    expect(await screen.findByText('Adjusted for this time: Ground beef')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Back to the original' }))
    expect(await screen.findByRole('region', { name: 'Which meat will you use?' })).toBeInTheDocument()
    expect(screen.getByText('Cook the meat.')).toBeInTheDocument()
    unmount()
  })

  it('keeps the page the recipe came from, asks for the servings shown, and follows an edit (2026-12-23)', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'b', name: 'Ground beef', category: 'meat' }] })
    const source = { url: 'https://www.ricardocuisine.com/recettes/1', site: 'Ricardo', title: 'Chili' }
    const chili = fakeRecipe({ title: 'Chili', servings: 4, source, ingredients: [g('Meat', '500 g')], steps: ['Cook the meat.', 'Serve.'] })
    fake.state.savedRecipes = [{ id: 'sv', recipe: chili, starred: false, createdAt: new Date().toISOString() }] as typeof fake.state.savedRecipes
    // The server never gives a source back.
    fake.state.editAnswers = [{ recipe: { ...chili, source: null, servings: 5, ingredients: [{ ...g('Ground beef', '625 g'), status: 'have', itemId: 'b' }], steps: ['Brown the beef to 71 °C.', 'Serve.'] }, changes: ['Ground beef, 625 g.'] }]
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Chili/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'More servings' }))
    fireEvent.click(within(await screen.findByRole('region', { name: 'Which meat will you use?' })).getByRole('button', { name: 'Ground beef' }))
    // The recipe is about to change: not the moment to start cooking.
    expect(screen.getByRole('button', { name: 'Cooking mode' })).toBeDisabled()
    expect(await screen.findByText('Adjusted for this time: Ground beef')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cooking mode' })).toBeEnabled()
    expect(screen.getByRole('link', { name: /Ricardo/ })).toBeInTheDocument()
    expect(fake.state.editCalls[0].recipe).toMatchObject({ servings: 5, ingredients: [{ quantity: '625 g' }] })
    expect(screen.getByText('Ground beef (625 g)')).toBeInTheDocument()
  })

  it('says so when a step stops the pork below Health Canada’s temperature, on the card and while cooking', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.savedRecipes = [{ id: 'sv', recipe: fakeRecipe({ title: 'Chops', ingredients: [g('Pork chops', '4')], steps: ['Cook to an internal temperature of 145 °F.', 'Rest.'] }), starred: false, createdAt: new Date().toISOString() }] as typeof fake.state.savedRecipes
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Chops/ }))
    expect(await screen.findByText(/^Pork: Health Canada recommends 71/)).toBeInTheDocument()
    expect(screen.getByText('Cook to an internal temperature of 63 °C.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cooking mode' }))
    expect(within(await screen.findByRole('dialog')).getAllByText(/^Pork: Health Canada recommends 71/)).toHaveLength(1)
  })

  it('"I made it" lets you add the one used when none was chosen', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'c', name: 'Cheddar', category: 'dairy', quantity: 400, unit: 'g' }] })
    fake.state.savedRecipes = [{ id: 'sv', recipe: fakeRecipe({ title: 'Toasts', ingredients: [g('Cheese', '100 g')], steps: ['Melt.'] }), starred: false, createdAt: new Date().toISOString() }] as typeof fake.state.savedRecipes
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Toasts/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'I made it' }))
    // Found by typing (owner request 2027-01-02), shown under its place.
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Also used something else?' }), { target: { value: 'ched' } })
    fireEvent.click(within(screen.getByRole('region', { name: 'Fridge' })).getByRole('button', { name: 'Add Cheddar' }))
    expect(screen.getByText('Fridge · Had 400 g')).toBeInTheDocument()
  })

  it('vegetables wait on one line, and several can be picked', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'b', name: 'Broccoli', category: 'produce' }, { id: 'c', name: 'Carrots', category: 'produce' }] })
    fake.state.savedRecipes = [{ id: 'sv', recipe: fakeRecipe({ title: 'Stir-fry', ingredients: [g('Vegetables')] }), starred: false, createdAt: new Date().toISOString() }] as typeof fake.state.savedRecipes
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Stir-fry/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Which vegetables will you use?' }))
    expect(screen.getByRole('button', { name: 'Use it' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Broccoli' }))
    fireEvent.click(screen.getByRole('button', { name: 'Carrots' }))
    fireEvent.change(screen.getByLabelText('Another one'), { target: { value: 'peas' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use it' }))
    expect(await screen.findByText('Adjusted for this time: Broccoli, Carrots, peas')).toBeInTheDocument()
    expect(fake.state.editCalls[0].request).not.toContain('temperature')
  })

  it('takes one that is typed, and says why when it can’t be done', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.savedRecipes = [{ id: 'sv', recipe: fakeRecipe({ title: 'Stew', ingredients: [g('Viande')] }), starred: false, createdAt: new Date().toISOString() }] as typeof fake.state.savedRecipes
    fake.state.editAnswers = [{ recipe: null, reason: 'Tuna falls apart in a long stew.' }]
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Stew/ }))
    fireEvent.change(await screen.findByLabelText('What you will use'), { target: { value: 'Tuna' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use it' }))
    expect(await screen.findByText('Tuna falls apart in a long stew.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Use it' })).toBeEnabled())
  })
})
