import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { findLink } from './lib/recipes'
import { ServiceError } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const food = [{ id: 'chicken', name: 'Chicken', location: 'fridge' as const }]
const PAGE = 'https://www.ricardocuisine.com/recettes/5678-pate-chinois'

describe('recipe from a link: the link', () => {
  it('finds the https link in what a browser shares (same cases as the server)', () => {
    expect(findLink(`Pâté chinois | RICARDO ${PAGE}#comments`)).toBe(PAGE)
    expect(findLink('(see https://www.allrecipes.com/recipe/1/x/).')).toBe('https://www.allrecipes.com/recipe/1/x/')
    expect(findLink('«https://www.troisfoisparjour.com/fr/recettes/soupe/»')).toBe('https://www.troisfoisparjour.com/fr/recettes/soupe/')
    for (const bad of ['no link here', 'http://www.ricardocuisine.com/x', 'https://localhost/x', 'https://127.0.0.1/x', 'https://[::1]/x', 'https://intranet/x', 'https://user:pw@example.com/x', 'https://example.com:8443/x']) {
      expect(findLink(bad), bad).toBeNull()
    }
  })
})

describe('recipe from a link: the screen', () => {
  it('a page shared from the browser is read at once into a card with its site and link, ready to save and star', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, `/recipes/link?title=${encodeURIComponent('Pâté chinois | RICARDO')}&text=${encodeURIComponent(`Pâté chinois ${PAGE}`)}`)
    expect(await screen.findByRole('textbox', { name: 'Link to a recipe page' })).toHaveValue(PAGE)
    const card = await screen.findByRole('article', { name: 'Pate chinois' })
    // Only the link is sent, not the shared title around it.
    expect(fake.state.linkCalls).toEqual([PAGE])
    expect(within(card).getByRole('link', { name: 'Open the recipe on ricardocuisine.com' })).toHaveAttribute('href', PAGE)
    expect(screen.getByText('1 of 40 recipe requests used today by your household.')).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: 'Favorite' }))
    await waitFor(() => expect(fake.state.savedRecipes).toHaveLength(1))
    expect(fake.state.savedRecipes[0]).toMatchObject({ starred: true, recipe: { title: 'Pate chinois', source: { site: 'ricardocuisine.com', url: PAGE } } })
  })

  it('a pasted link is read when asked; text without a link is refused without a request', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/link')
    const box = await screen.findByRole('textbox', { name: 'Link to a recipe page' })
    expect(screen.getByRole('button', { name: 'Read the recipe' })).toBeDisabled()
    fireEvent.change(box, { target: { value: 'pate chinois ricardo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Read the recipe' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That isn’t a link to a recipe page. It must start with https://.')
    expect(fake.state.linkCalls).toEqual([])

    fireEvent.change(box, { target: { value: 'https://www.allrecipes.com/recipe/21151/simple-whole-roast-chicken/' } })
    fireEvent.click(screen.getByRole('button', { name: 'Read the recipe' }))
    expect(await screen.findByRole('article', { name: 'Simple whole roast chicken' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says why when the page gives no recipe, with a link to open it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.linkAnswers = [{ recipe: null, reason: 'paywall' }, { recipe: null, reason: 'not_recipe' }]
    renderApp(fake.services, `/recipes/link?url=${encodeURIComponent('https://www.coupdepouce.com/recettes/1')}`)
    expect(await screen.findByText('This page on coupdepouce.com is for subscribers only, so the app can’t read it.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the page on coupdepouce.com' })).toHaveAttribute('href', 'https://www.coupdepouce.com/recettes/1')
    fireEvent.click(screen.getByRole('button', { name: 'Read the recipe' }))
    expect(await screen.findByText('No recipe was found on this page on coupdepouce.com.')).toBeInTheDocument()
  })

  it('explains the day’s limit and offers a retry when the AI is busy', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.linkAnswers = [new ServiceError('ai_busy')]
    renderApp(fake.services, `/recipes/link?url=${encodeURIComponent(PAGE)}`)
    const alert = await screen.findByRole('alert')
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('article', { name: 'Pate chinois' })).toBeInTheDocument()
    expect(fake.state.linkCalls).toHaveLength(2)
  })

  it('opens from the Recipes tab and the saved list, in French too', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('link', { name: 'Add a recipe from a link' }))
    expect(await screen.findByRole('heading', { name: 'Recipe from a link' })).toBeInTheDocument()
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByRole('heading', { name: 'Recette à partir d’un lien' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lire la recette' })).toBeInTheDocument()
  })
})
