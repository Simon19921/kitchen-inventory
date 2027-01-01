import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { findLink } from './lib/recipes'
import { ServiceError } from './services/types'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

vi.mock('./lib/photos', async (orig) => ({
  ...(await orig<typeof import('./lib/photos')>()),
  preparePhoto: async (_file: Blob, location: string) => ({ jpegBase64: 'AAAA', location }),
}))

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
    fireEvent.click(await screen.findByRole('link', { name: 'Add a recipe: link, text or photo' }))
    expect(await screen.findByRole('heading', { name: 'Add a recipe' })).toBeInTheDocument()
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByRole('heading', { name: 'Ajouter une recette' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lire la recette' })).toBeInTheDocument()
  })
})

describe('a recipe without a link (owner request, 2026-12-19)', () => {
  const TEXT = 'Chicken and rice\nIngredients: 500 g chicken, 1 cup rice.\nBrown the chicken, add the rice, simmer 20 min.'

  it('pasted text is read into a card with no site; too short says what to paste', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/link')
    const box = await screen.findByRole('textbox', { name: 'Paste the recipe’s text' })
    fireEvent.change(box, { target: { value: 'chicken' } })
    fireEvent.click(screen.getByRole('button', { name: 'Read this recipe' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Paste the whole recipe: its ingredients and steps.')
    expect(fake.state.copiedCalls).toEqual([])

    fireEvent.change(box, { target: { value: TEXT } })
    fireEvent.click(screen.getByRole('button', { name: 'Read this recipe' }))
    const card = await screen.findByRole('article', { name: 'Chicken and rice' })
    expect(fake.state.copiedCalls).toEqual([TEXT])
    expect(fake.state.linkCalls).toEqual([])
    expect(within(card).queryByRole('link', { name: /Open the recipe/ })).not.toBeInTheDocument()
    expect(within(card).getByText('Read by the AI from the recipe you pasted')).toBeInTheDocument()
    expect(screen.getByText('1 of 40 recipe requests used today by your household.')).toBeInTheDocument()
  })

  it('text selected in the browser and shared to the app is read as the recipe, not its link', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, `/recipes/link?text=${encodeURIComponent(`"${TEXT} Serve hot with a green salad on the side."\n${PAGE}#:~:text=Chicken`)}`)
    await screen.findByRole('article', { name: 'Chicken and rice' })
    expect(fake.state.linkCalls).toEqual([])
    expect(fake.state.copiedCalls).toHaveLength(1)
    expect(fake.state.copiedCalls[0]).not.toContain('https://')
    expect(screen.getByRole('textbox', { name: 'Link to a recipe page' })).toHaveValue('')
    // The page it was copied from is the card's source (without Chrome's #:~:text= part).
    expect(screen.getByRole('link', { name: 'Open the recipe on ricardocuisine.com' })).toHaveAttribute('href', PAGE)
  })

  it('Use this recipe in the Android app: the page’s text comes after #text=, its page is the source', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    const long = `${TEXT} Serve hot with a green salad on the side. ${'Rest the rice ten minutes. '.repeat(40)}`
    renderApp(fake.services, `/recipes/link?url=${encodeURIComponent(PAGE)}#text=${encodeURIComponent(long)}`)
    const card = await screen.findByRole('article', { name: 'Chicken and rice' })
    expect(fake.state.linkCalls).toEqual([])
    expect(fake.state.copiedCalls).toEqual([long.trim()])
    expect(within(card).getByRole('link', { name: 'Open the recipe on ricardocuisine.com' })).toHaveAttribute('href', PAGE)
  })

  it('text shared with the link of a page saved already opens the saved recipe without an AI request', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes.push({ id: 's1', starred: false, createdAt: '2026-12-18T12:00:00Z', recipe: fakeRecipe({ title: 'Pâté chinois', source: { site: 'ricardocuisine.com', url: PAGE } }) })
    renderApp(fake.services, `/recipes/link?url=${encodeURIComponent(PAGE)}&text=${encodeURIComponent(`${TEXT} Serve hot with a green salad on the side.`)}`)
    expect(await screen.findByRole('article', { name: 'Pâté chinois' })).toBeInTheDocument()
    expect(screen.getByText(/You saved this recipe already/)).toBeInTheDocument()
    expect(fake.state.copiedCalls).toEqual([])
  })

  it('a photo of a recipe is read and counts as a photo; a page that can’t be read suggests copying it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.linkAnswers.push({ recipe: null, reason: 'unreadable' })
    renderApp(fake.services, `/recipes/link?url=${encodeURIComponent(PAGE)}`)
    expect(await screen.findByText(/You can still copy the recipe from the page/)).toBeInTheDocument()

    fireEvent.change(screen.getByTestId('recipe-photo-input'), { target: { files: [new File(['x'], 'book.jpg', { type: 'image/jpeg' })] } })
    const photoCard = await screen.findByRole('article', { name: 'Recipe from the photo' })
    expect(within(photoCard).getByText('Read by the AI from your photo')).toBeInTheDocument()
    expect(fake.state.copiedCalls).toEqual(['photo'])
    expect(screen.getByText('1 of 100 photos used today by your household.')).toBeInTheDocument()
  })

  it('the "recipes and list" level can paste a link or text, and is not offered photos it may not send', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food, myRole: 'recipes', otherMembers: [{ userId: 'u2', displayName: 'Alex', role: 'owner' }] })
    renderApp(fake.services, '/recipes/link')
    expect(await screen.findByRole('button', { name: 'Read this recipe' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Take a photo of a recipe' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('recipe-photo-input')).not.toBeInTheDocument()
  })

  it('a recipe on two pages: several photos are read together, the first 3 at most, each counting (2026-12-19)', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/link')
    const input = await screen.findByTestId('recipe-photo-input')
    expect(input).toHaveAttribute('multiple')
    expect(screen.getByText(/up to 3 photos, read once and never kept/)).toBeInTheDocument()
    const page = (n: number) => new File(['x'], `page${n}.jpg`, { type: 'image/jpeg' })
    fireEvent.change(input, { target: { files: [page(1), page(2)] } })
    await screen.findByRole('article', { name: 'Recipe from the photo' })
    expect(fake.state.copiedCalls).toEqual(['2 photos'])
    expect(screen.getByText('2 of 100 photos used today by your household.')).toBeInTheDocument()
    expect(screen.queryByText('Only the first 3 photos are read.')).not.toBeInTheDocument()

    fireEvent.change(input, { target: { files: [page(1), page(2), page(3), page(4)] } })
    expect(await screen.findByText('Only the first 3 photos are read.')).toBeInTheDocument()
    await waitFor(() => expect(fake.state.copiedCalls).toEqual(['2 photos', '3 photos']))
  })

  it('no recipe in it says so; French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.linkAnswers.push({ recipe: null, reason: 'not_recipe' })
    renderApp(fake.services, '/recipes/link')
    fireEvent.change(await screen.findByRole('textbox', { name: 'Collez le texte de la recette' }), { target: { value: TEXT } })
    fireEvent.click(screen.getByRole('button', { name: 'Lire cette recette' }))
    expect(await screen.findByText(/Aucune recette trouvée\. Vérifiez/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Photographier une recette' })).toBeInTheDocument()
  })
})

describe('a link the household saved already', () => {
  it('opens the saved recipe without an AI request', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes.push({ id: 's1', starred: false, createdAt: '2026-12-18T12:00:00Z', recipe: fakeRecipe({ title: 'Pâté chinois', source: { site: 'ricardocuisine.com', url: PAGE } }) })
    renderApp(fake.services, '/recipes/link')
    await waitFor(() => expect(fake.state.savedRecipes).toHaveLength(1))
    const box = await screen.findByRole('textbox', { name: 'Link to a recipe page' })
    await new Promise((r) => setTimeout(r, 0)) // the saved list has loaded
    fireEvent.change(box, { target: { value: `${PAGE}/#comments` } })
    fireEvent.click(screen.getByRole('button', { name: 'Read the recipe' }))
    expect(await screen.findByRole('article', { name: 'Pâté chinois' })).toBeInTheDocument()
    expect(screen.getByText(/You saved this recipe already/)).toBeInTheDocument()
    expect(fake.state.linkCalls).toEqual([])
  })

  it('a link saved already after another card: its own card, nothing carried over from the last one (review of 2026-12-30)', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes.push({ id: 's1', starred: false, createdAt: '2026-12-18T12:00:00Z', recipe: fakeRecipe({ title: 'Pâté chinois', source: { site: 'ricardocuisine.com', url: PAGE } }) })
    renderApp(fake.services, '/recipes/link')
    const box = await screen.findByRole('textbox', { name: 'Link to a recipe page' })
    await new Promise((r) => setTimeout(r, 0)) // the saved list has loaded
    fireEvent.change(box, { target: { value: 'https://www.allrecipes.com/recipe/21151/simple-whole-roast-chicken/' } })
    fireEvent.click(screen.getByRole('button', { name: 'Read the recipe' }))
    const first = await screen.findByRole('article', { name: 'Simple whole roast chicken' })
    const add = within(first).queryByRole('button', { name: /^Add \d+ to list/ })
    if (add) {
      fireEvent.click(add)
      expect(await within(first).findByText('Added to the shopping list.')).toBeInTheDocument()
    }
    fireEvent.change(box, { target: { value: PAGE } })
    fireEvent.click(screen.getByRole('button', { name: 'Read the recipe' }))
    const second = await screen.findByRole('article', { name: 'Pâté chinois' })
    expect(within(second).queryByText('Added to the shopping list.')).not.toBeInTheDocument()
    expect(within(second).getByRole('button', { name: /^Add \d+ to list/ })).toBeInTheDocument()
  })
})

