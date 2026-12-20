// Tell the app (owner request 2026-12-20): one line on Home for food eaten, thrown out or
// bought, and a recipe like a dish eaten out, found and saved when asked.
import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { createFakeServices, fakeRecipe, proposedChange } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const send = async (text: string) => {
  fireEvent.change(await screen.findByRole('textbox', { name: 'Tell the app what you ate, threw out or bought' }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
}

describe('tell the app from Home', () => {
  it('sends the sentence, which is read at once; eaten and thrown out are counted for the month', async () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'soup', name: 'Soup', category: 'leftovers' },
        { id: 'yog', name: 'Yogurt', category: 'dairy' },
      ],
    })
    fake.state.aiChanges = [
      proposedChange({ action: 'remove', itemId: 'soup', name: 'soup', removedAs: 'used' }),
      proposedChange({ action: 'remove', itemId: 'yog', name: 'yogurt', removedAs: 'thrown' }),
    ]
    renderApp(fake.services)
    expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument()
    await send('We ate the soup and threw out the yogurt, it was expired')

    expect(await screen.findByRole('heading', { level: 1, name: 'Tell the app' })).toBeInTheDocument()
    expect(fake.state.aiTextCalls).toEqual(['We ate the soup and threw out the yogurt, it was expired'])
    expect(await screen.findByText('Soup: eaten or used up')).toBeInTheDocument()
    expect(screen.getByText('Yogurt: thrown out')).toBeInTheDocument()
    const why = screen.getByRole('group', { name: 'What happened to Yogurt?' })
    expect(within(why).getByRole('button', { name: 'Thrown out' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Confirm 2 changes' }))
    await waitFor(() => expect(fake.state.items).toEqual([]))
    expect(fake.state.outcomes).toEqual({ used: 1, thrown: 1 })
    expect(await screen.findByRole('heading', { level: 1, name: 'Inventory' })).toBeInTheDocument()
  })

  it('the reason can be changed, or cleared so it is not counted', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'm', name: 'Milk' }, { id: 'b', name: 'Bread' }] })
    fake.state.aiChanges = [
      proposedChange({ action: 'remove', itemId: 'm', name: 'milk', removedAs: 'used' }),
      proposedChange({ action: 'remove', itemId: 'b', name: 'bread', removedAs: 'used' }),
    ]
    renderApp(fake.services)
    await send('no more milk or bread')
    const milk = await screen.findByRole('group', { name: 'What happened to Milk?' })
    fireEvent.click(within(milk).getByRole('button', { name: 'Thrown out' }))
    expect(screen.getByText('Milk: thrown out')).toBeInTheDocument()
    const bread = screen.getByRole('group', { name: 'What happened to Bread?' })
    fireEvent.click(within(bread).getByRole('button', { name: 'Eaten or used' }))
    expect(screen.getByText('Remove Bread (finished)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 2 changes' }))
    await waitFor(() => expect(fake.state.items).toEqual([]))
    expect(fake.state.outcomes).toEqual({ used: 0, thrown: 1 })
  })

  it('a dish eaten out: finds recipes like it and saves the first one when asked', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiRecipeWish = { dish: 'butter chicken', save: true }
    fake.state.recipeAnswers.push([fakeRecipe({ title: 'Butter chicken' }), fakeRecipe({ title: 'Chicken tikka' })])
    renderApp(fake.services)
    await send('We ate butter chicken at a restaurant, find a similar recipe and save it')

    expect(await screen.findByRole('heading', { name: 'A recipe like “butter chicken”' })).toBeInTheDocument()
    expect(await screen.findByText(/“Butter chicken” is saved in your recipes\./)).toBeInTheDocument()
    expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'chat', text: expect.stringContaining('butter chicken') })
    expect(fake.state.savedRecipes.map((s) => [s.recipe.title, s.starred])).toEqual([['Butter chicken', false]])
    expect(screen.getByRole('link', { name: 'See saved recipes' })).toHaveAttribute('href', '/recipes/saved')
    // The other ideas are folded under the closest one.
    expect(screen.getByText('1 other idea')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Chicken tikka', hidden: true })).toBeInTheDocument()
    // Nothing for the inventory: no empty "no change" message.
    expect(screen.queryByText('No inventory change found in that sentence.')).not.toBeInTheDocument()
  })

  it('a recipe not asked to be saved is only shown; the inventory changes stay on the page after Confirm', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'milk', name: 'Milk', quantity: 1, unit: 'L' }] })
    fake.state.aiRecipeWish = { dish: 'pâté chinois', save: false }
    fake.state.aiChanges = [proposedChange({ action: 'add', itemId: 'milk', name: 'milk', quantity: 2, unit: 'L' })]
    fake.state.recipeAnswers.push([fakeRecipe({ title: 'Pâté chinois' })])
    renderApp(fake.services)
    await send('We had pâté chinois at friends, find a recipe like it. We also bought 2 L of milk')
    expect(await screen.findByRole('heading', { name: 'Pâté chinois' })).toBeInTheDocument()
    expect(fake.state.savedRecipes).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 change' }))
    expect(await screen.findByText('Inventory updated.')).toBeInTheDocument()
    expect(fake.state.items.map((i) => i.quantity)).toEqual([3])
    expect(screen.getByRole('heading', { name: 'Pâté chinois' })).toBeInTheDocument()
  })

  it('is not on Home for a member who can only see recipes', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true, myRole: 'recipes' }).services)
    expect(await screen.findByRole('heading', { name: /^Welcome/ })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Tell the app what you ate, threw out or bought' })).not.toBeInTheDocument()
  })

  it('says when the day’s recipe requests are used up', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiRecipeWish = { dish: 'poutine', save: true }
    const { ServiceError } = await import('./services/types')
    fake.state.recipeAnswers.push(new ServiceError('household_limit'))
    renderApp(fake.services)
    await send('poutine at the restaurant, save a recipe like it')
    expect(await screen.findByRole('alert')).toHaveTextContent(/recipe/i)
    expect(fake.state.savedRecipes).toEqual([])
  })
})

describe('tell the app in French', () => {
  it('names the reason with Québec typography', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'y', name: 'Yogourt' }] })
    fake.state.aiChanges = [proposedChange({ action: 'remove', itemId: 'y', name: 'yogourt', removedAs: 'thrown' })]
    renderApp(fake.services)
    fireEvent.change(await screen.findByRole('textbox', { name: 'Dites à l’appli ce que vous avez mangé, jeté ou acheté' }), {
      target: { value: 'On a jeté le yogourt' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(await screen.findByText('Yogourt : jeté')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /^Qu’est-il arrivé à «\sYogourt\s»\s\?$/ })).toBeInTheDocument()
    await waitFor(() => expect(fake.state.aiTextCalls).toEqual(['On a jeté le yogourt']))
  })
})
