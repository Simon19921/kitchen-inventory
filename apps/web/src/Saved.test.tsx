import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { isSearchResult, madeAgo, missingCount, pinnedFavorites, savedMatches, withInventory } from './lib/recipes'
import { createFakeServices, fakeItem, fakeRecipe } from './test/fakeServices'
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
const saved = (title: string, starred: boolean, ingredients = fakeRecipe().ingredients, createdAt = '2026-12-01T00:00:00Z'): SavedRecipe => ({
  id: `s-${title}`,
  recipe: fakeRecipe({ title, ingredients }),
  starred,
  createdAt,
})

describe('saved recipes: helpers', () => {
  it('checks a kept recipe against the inventory as it is now', () => {
    const inventory = [fakeItem({ id: 'c2', name: 'Chicken thighs' }), fakeItem({ id: 'rice', name: 'Rice' })]
    const r = withInventory(
      fakeRecipe({
        ingredients: [
          { name: 'Chicken', quantity: '500 g', status: 'have', itemId: 'gone' },
          { name: 'Basmati rice', quantity: '1 cup', status: 'missing', itemId: null },
          { name: 'Leek', quantity: '1', status: 'have', itemId: 'leek' },
          { name: 'Salt', quantity: null, status: 'staple', itemId: null },
        ],
      }),
      inventory,
    )
    expect(r.ingredients.map((g) => [g.name, g.status, g.itemId])).toEqual([
      ['Chicken', 'have', 'c2'],
      ['Basmati rice', 'have', 'rice'],
      ['Leek', 'missing', null],
      ['Salt', 'staple', null],
    ])
    expect(missingCount(r)).toBe(1)
  })

  it('matches the same food only: a cut or another word for it, not a different product', () => {
    const status = (ingredient: string, item: string, lang = 'en') =>
      withInventory(fakeRecipe({ ingredients: [{ name: ingredient, quantity: null, status: 'missing', itemId: null }] }), [fakeItem({ id: 'i', name: item, canonicalName: lang === 'en' ? item : null })])
        .ingredients[0].status
    expect(status('Chicken', 'Frozen chicken breasts')).toBe('have')
    expect(status('Red onion', 'Onions')).toBe('have')
    expect(status('Poulet', 'Cuisses de poulet', 'fr')).toBe('have')
    expect(status('Butter', 'Peanut butter')).toBe('missing')
    expect(status('Peanut butter', 'Butter')).toBe('missing')
    expect(status('Chicken broth', 'Chicken')).toBe('missing')
    expect(status('Chicken', 'Chicken broth')).toBe('missing')
    expect(status('Coconut milk', 'Milk')).toBe('missing')
    expect(status('Beurre', 'Beurre d’arachide', 'fr')).toBe('missing')
    expect(status('Onion', 'Shallots')).toBe('missing')
  })

  it('a recipe found with Google Search cannot be kept; one from a shared page can', () => {
    expect(isSearchResult(fakeRecipe({ source: { site: 'ricardocuisine.com', url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/x' } }))).toBe(true)
    expect(isSearchResult(fakeRecipe({ source: { site: 'ricardocuisine.com', url: 'https://www.ricardocuisine.com/recettes/1' } }))).toBe(false)
    expect(isSearchResult(fakeRecipe())).toBe(false)
  })
})

describe('saved recipes: on the Recipes tab', () => {
  it('Save keeps a suggestion; the star makes it a favorite; the tab only links to them', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes')
    await waitFor(() => expect(screen.getAllByRole('article').length).toBeGreaterThan(1))
    const [first, second] = screen.getAllByRole('article')
    const firstTitle = first.getAttribute('aria-label')!
    fireEvent.click(within(first).getByRole('button', { name: 'Save recipe' }))
    expect(await within(first).findByText('Saved in your recipes.')).toBeInTheDocument()
    expect(fake.state.savedRecipes.map((s) => [s.recipe.title, s.starred])).toEqual([[firstTitle, false]])
    // Saved recipes are not shown on the tab (it would grow crowded): one row links to them.
    expect(await screen.findByRole('link', { name: 'Saved recipes (1)' })).toBeInTheDocument()

    const secondTitle = second.getAttribute('aria-label')!
    const star = within(second).getByRole('button', { name: 'Favorite' })
    expect(star).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(star)
    await waitFor(() => expect(star).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.queryByRole('region', { name: 'Your favorites' })).not.toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Saved recipes (2)' })).toBeInTheDocument()
    expect(fake.state.savedRecipes.find((s) => s.recipe.title === secondTitle)?.starred).toBe(true)

    // Unstarring keeps it saved.
    fireEvent.click(star)
    await waitFor(() => expect(star).toHaveAttribute('aria-pressed', 'false'))
    expect(fake.state.savedRecipes).toHaveLength(2)
  })

  it('a star the server refuses goes back off, with the reason', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes')
    await waitFor(() => expect(screen.getAllByRole('article').length).toBeGreaterThan(1))
    const first = screen.getAllByRole('article')[0]
    fireEvent.click(within(first).getByRole('button', { name: 'Save recipe' }))
    await within(first).findByText('Saved in your recipes.')
    fake.services.recipes.setStarred = async () => {
      throw new ServiceError('network')
    }
    const star = within(first).getByRole('button', { name: 'Favorite' })
    fireEvent.click(star)
    expect(await within(first).findByText(i18n.t('errors.network'))).toBeInTheDocument()
    expect(star).toHaveAttribute('aria-pressed', 'false')
    expect(fake.state.savedRecipes[0].starred).toBe(false)
  })

  it('the saved page lists the favorites you have everything for first, and opens one into its card', async () => {
    const have = [{ name: 'Chicken', quantity: '1', status: 'have' as const, itemId: 'chicken' }]
    const twoMissing = [...have, { name: 'Leek', quantity: '1', status: 'missing' as const, itemId: null }, { name: 'Lime', quantity: '1', status: 'missing' as const, itemId: null }]
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [
      saved('Leek pie', true, twoMissing),
      saved('Chicken bowl', true, have),
      saved('Rice salad', true, [{ name: 'Rice', quantity: '1 cup', status: 'have', itemId: 'rice' }]),
      saved('Fish tacos', true, [...twoMissing, { name: 'Cod', quantity: '1', status: 'missing' as const, itemId: null }]),
      saved('Plain toast', false, have),
    ]
    renderApp(fake.services, '/recipes')
    fireEvent.click(await screen.findByRole('link', { name: 'Saved recipes (5)' }))
    const favorites = await screen.findByRole('region', { name: 'Your favorites' })
    const rows = within(favorites).getAllByRole('button', { expanded: false })
    // The two you have everything for first (their order changes by the day), then the one missing 2, then 3.
    const texts = rows.map((r) => r.textContent ?? '')
    expect(texts).toHaveLength(4)
    expect(texts.slice(0, 2).sort()).toEqual([expect.stringMatching(/^Chicken bowl.*You have everything/), expect.stringMatching(/^Rice salad.*You have everything/)])
    expect(texts[2]).toMatch(/^Leek pie.*2 to buy/)
    expect(texts[3]).toMatch(/^Fish tacos.*3 to buy/)
    // Each row shows the dish's picture (decorative): tacos for Fish tacos, the main food for the bowl.
    expect(rows[3].querySelector('img')?.getAttribute('src')).toContain('taco')
    expect(rows.find((r) => r.textContent?.startsWith('Chicken bowl'))!.querySelector('img')?.getAttribute('alt')).toBe('')
    fireEvent.click(rows.find((r) => r.textContent?.startsWith('Chicken bowl'))!)
    const card = within(favorites).getByRole('article', { name: 'Chicken bowl' })
    // The row already shows the picture and the title: the card does not repeat them.
    expect(card.querySelector('img[src*="bowl"]')).toBeNull()
    expect(within(card).queryByRole('heading', { name: 'Chicken bowl' })).not.toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Favorite' })).toHaveAttribute('aria-pressed', 'true')
    openMore(card)
    expect(within(card).getByRole('button', { name: 'Remove from saved' })).toBeInTheDocument()
  })

  it('favorites made in the last two weeks step aside; equal ones change order each day', () => {
    const have = [{ name: 'Chicken', quantity: '1', status: 'have' as const, itemId: 'chicken' }]
    const items = [fakeItem({ id: 'chicken', name: 'Chicken' })]
    const now = Date.parse('2026-12-19T15:00:00Z')
    const days = (n: number) => new Date(now - n * 86_400_000).toISOString()
    const favs = ['A', 'B', 'C', 'D', 'E', 'F'].map((t) => saved(t, true, have))
    favs[0].lastCookedAt = days(2) // made lately
    favs[1].lastCookedAt = days(30) // a while ago: as good as never
    const today = pinnedFavorites(favs, items, 3, now).map((s) => s.recipe.title)
    expect(today).toHaveLength(3)
    expect(today).not.toContain('A')
    // Only A made lately: it comes last when all six are listed.
    expect(pinnedFavorites(favs, items, 6, now).at(-1)?.recipe.title).toBe('A')
    // The same all day; other days bring others.
    expect(pinnedFavorites(favs, items, 3, now + 3_600_000).map((s) => s.recipe.title)).toEqual(today)
    const week = new Set(Array.from({ length: 7 }, (_, i) => pinnedFavorites(favs, items, 3, now + i * 86_400_000).map((s) => s.recipe.title)).flat())
    expect(week.size).toBeGreaterThan(3)
  })

  it('says when a recipe was last made, in words', () => {
    const now = Date.parse('2026-12-19T15:00:00Z')
    const ago = (d: number) => new Date(now - d * 86_400_000).toISOString()
    expect(madeAgo(ago(0), 'en', now)).toBe('today')
    expect(madeAgo(ago(3), 'en', now)).toBe('3 days ago')
    expect(madeAgo(ago(15), 'en', now)).toBe('2 weeks ago')
    expect(madeAgo(ago(95), 'fr-CA', now)).toBe('il y a 3 mois')

    // Calendar days on the phone: last evening is yesterday, even less than 24 hours ago.
    const morning = new Date(2026, 11, 19, 9, 0).getTime()
    expect(madeAgo(new Date(2026, 11, 18, 19, 0).toISOString(), 'en', morning)).toBe('yesterday')
    expect(madeAgo(new Date(2026, 11, 19, 7, 0).toISOString(), 'fr-CA', morning)).toBe('aujourd’hui')
  })

  it('I made it on a saved recipe remembers the day; its row says so', async () => {
    const have = [{ name: 'Chicken', quantity: '1', status: 'have' as const, itemId: 'chicken' }]
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Chicken bowl', true, have)]
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Chicken bowl/ }))
    const card = screen.getByRole('article', { name: 'Chicken bowl' })
    fireEvent.click(within(card).getByRole('button', { name: 'I made it' }))
    fireEvent.click(await within(card).findByRole('button', { name: /^Update the inventory/ }))
    await waitFor(() => expect(fake.state.savedRecipes[0].lastCookedAt).toBeTruthy())
    expect(await screen.findByText('Last made today')).toBeInTheDocument()
  })

  it('a recipe found with Google Search offers no star and no Save', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.recipeAnswers = [[fakeRecipe({ title: 'Searched soup', source: { site: 'ricardocuisine.com', url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/x' } })]]
    renderApp(fake.services, '/recipes')
    const card = await screen.findByRole('article', { name: 'Searched soup' })
    expect(within(card).queryByRole('button', { name: 'Favorite' })).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Save recipe' })).not.toBeInTheDocument()
  })
})

describe('suggestions in sections, and substitutes (M7)', () => {
  it('with a favorite, the suggestions show “You might like these” and “Something new to explore”, in French too', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Chicken bowl', true)]
    renderApp(fake.services, '/recipes')
    const like = await screen.findByRole('heading', { name: 'You might like these' })
    expect(screen.getByRole('heading', { name: 'Something new to explore' })).toBeInTheDocument()
    expect(within(like.parentElement!).getAllByRole('article')).toHaveLength(2)
    expect(fake.state.recipeCalls).toEqual([expect.objectContaining({ mode: 'suggest' })])
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(await screen.findByRole('heading', { name: 'Vous pourriez aimer' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'À découvrir' })).toBeInTheDocument()
  })

  it('without favorites there are no sections', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true, items: food }).services, '/recipes')
    await waitFor(() => expect(screen.getAllByRole('article').length).toBeGreaterThan(1))
    expect(screen.queryByRole('heading', { name: 'You might like these' })).not.toBeInTheDocument()
  })

  it('shows a substitute under a missing ingredient, and says when you have it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.recipeAnswers = [[
      fakeRecipe({
        title: 'Leek soup',
        ingredients: [
          { name: 'Leek', quantity: '2', status: 'missing', itemId: null, substitute: { name: 'Onion', itemId: null } },
          { name: 'Chicken stock', quantity: '1 L', status: 'missing', itemId: null, substitute: { name: 'Chicken', itemId: 'chicken' } },
        ],
      }),
    ]]
    renderApp(fake.services, '/recipes')
    const card = await screen.findByRole('article', { name: 'Leek soup' })
    expect(within(card).getByText('Instead: Onion')).toBeInTheDocument()
    expect(within(card).getByText('Instead: Chicken (you have it)')).toBeInTheDocument()
  })

  it('a kept recipe’s substitute is checked against the inventory as it is now', () => {
    const r = withInventory(
      fakeRecipe({ ingredients: [{ name: 'Leek', quantity: '1', status: 'missing', itemId: null, substitute: { name: 'Shallot', itemId: 'gone' } }] }),
      [fakeItem({ id: 'sh', name: 'Shallots' })],
    )
    expect(r.ingredients[0].substitute).toEqual({ name: 'Shallot', itemId: 'sh' })
    expect(withInventory(r, []).ingredients[0].substitute).toEqual({ name: 'Shallot', itemId: null })
  })
})

describe('saved recipes: the list', () => {
  it('shows favorites, then the others; a recipe can be opened, unstarred and removed', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Old soup', false, undefined, '2026-11-01T00:00:00Z'), saved('Chicken bowl', true), saved('New soup', false, undefined, '2026-12-10T00:00:00Z')]
    renderApp(fake.services, '/recipes/saved')
    const favs = await screen.findByRole('region', { name: 'Your favorites' })
    const others = screen.getByRole('region', { name: 'Other saved recipes' })
    expect(within(favs).getAllByRole('button').map((b) => b.textContent)).toEqual([expect.stringMatching(/^Chicken bowl/)])
    expect(within(others).getAllByRole('button').map((b) => b.textContent)).toEqual([expect.stringMatching(/^New soup/), expect.stringMatching(/^Old soup/)])

    fireEvent.click(within(others).getByRole('button', { name: /^Old soup/ }))
    const card = within(others).getByRole('article', { name: 'Old soup' })
    openMore(card)
    expect(within(card).queryByRole('button', { name: 'Don’t suggest again' })).not.toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Remove from saved' }))
    // Asked first (2026-12-22).
    expect(fake.state.savedRecipes).toHaveLength(3)
    expect(within(card).getByRole('alertdialog')).toHaveTextContent('Remove this recipe from the saved recipes?')
    fireEvent.click(within(card).getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('“Old soup” was removed from your saved recipes.')).toBeInTheDocument()
    expect(fake.state.savedRecipes.map((s) => s.recipe.title)).toEqual(['Chicken bowl', 'New soup'])
  })

  it('a recipe removed on another phone: starring it says so and the list catches up', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Chicken bowl', true), saved('Old soup', false)]
    renderApp(fake.services, '/recipes/saved')
    const others = await screen.findByRole('region', { name: 'Other saved recipes' })
    fireEvent.click(within(others).getByRole('button', { name: /^Old soup/ }))
    const card = within(others).getByRole('article', { name: 'Old soup' })
    fake.state.savedRecipes = fake.state.savedRecipes.filter((s) => s.recipe.title !== 'Old soup')
    fireEvent.click(within(card).getByRole('button', { name: 'Favorite' }))
    expect(await screen.findByText("“Old soup” was removed from the saved recipes, maybe on another phone. The list is up to date now.")).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Other saved recipes' })).not.toBeInTheDocument())
    expect(screen.getByRole('region', { name: 'Your favorites' })).toBeInTheDocument()
  })

  it('from a kept recipe: add what is missing to the list, and after cooking, don’t suggest it again', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Old soup', false)]
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Old soup/ }))
    const card = screen.getByRole('article', { name: 'Old soup' })
    fireEvent.click(within(card).getByRole('button', { name: 'Add 1 to list: the missing item' }))
    await waitFor(() => expect(fake.state.shoppingItems.map((i) => [i.name, i.recipeTitle])).toEqual([['Leek', 'Old soup']]))

    fireEvent.click(within(card).getByRole('button', { name: 'I made it' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Update the inventory' }))
    fireEvent.click(await within(card).findByRole('button', { name: 'Don’t suggest again' }))
    expect(await screen.findByText(/won’t be suggested again/)).toBeInTheDocument()
    expect(fake.state.hiddenRecipes.map((h) => h.title)).toEqual(['Old soup'])
  })

  it('says how to save when the list is empty, in French too', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true, items: food }).services, '/recipes/saved')
    expect(await screen.findByText(/No saved recipes yet/)).toBeInTheDocument()
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByRole('heading', { name: 'Mes recettes' })).toBeInTheDocument()
    expect(screen.getByText(/Aucune recette enregistrée/)).toBeInTheDocument()
  })
})

describe('saved recipes: filters', () => {
  const have = [{ name: 'Chicken', quantity: '1', status: 'have' as const, itemId: 'chicken' }]
  const leek = [...have, { name: 'Poireau', quantity: '1', status: 'missing' as const, itemId: null }]
  const items = [fakeItem({ id: 'chicken', name: 'Chicken' })]

  it('finds every word typed in the name or an ingredient, without minding accents', () => {
    const s = saved('Pâté chinois', false, leek)
    const f = { show: 'all' as const, meal: 'any' as const }
    expect(savedMatches(s, items, { ...f, query: 'pate' })).toBe(true)
    expect(savedMatches(s, items, { ...f, query: 'CHIN poireau' })).toBe(true)
    expect(savedMatches(s, items, { ...f, query: 'chicken' })).toBe(true)
    expect(savedMatches(s, items, { ...f, query: 'hinois' })).toBe(false)
    // œ is two letters on most keyboards (owner report 2026-12-22), typed either way.
    expect(savedMatches(saved('Bœuf bourguignon', false, leek), items, { ...f, query: 'boeuf' })).toBe(true)
    expect(savedMatches(saved('Boeuf bourguignon', false, leek), items, { ...f, query: 'Bœuf' })).toBe(true)
    expect(savedMatches(s, items, { ...f, query: 'pate tofu' })).toBe(false)
    expect(savedMatches(s, items, { ...f, show: 'haveAll', query: '' })).toBe(false)
    expect(savedMatches(saved('Bowl', false, have), items, { ...f, show: 'haveAll', query: '' })).toBe(true)
  })

  it('shows favorites, what you have everything for, meals without a recipe or one meal, remembered for next time', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [
      saved('Chicken bowl', true, have),
      saved('Leek pie', false, leek),
      { ...saved('Raclette', true, leek), recipe: fakeRecipe({ title: 'Raclette', kind: 'meal', ingredients: leek, steps: [] }) },
      { ...saved('Pancakes', false, have), recipe: fakeRecipe({ title: 'Pancakes', mealType: 'breakfast', ingredients: have }) },
    ]
    const titles = () => screen.getAllByRole('button', { expanded: false }).map((b) => b.textContent?.split(/(?=\d+ min|Meal without)/)[0])
    const { unmount } = renderApp(fake.services, '/recipes/saved')
    await screen.findByRole('region', { name: 'Your favorites' })
    const show = screen.getByRole('radiogroup', { name: 'Show' })

    fireEvent.click(within(show).getByRole('radio', { name: 'Favorites' }))
    expect(titles().sort()).toEqual(['Chicken bowl', 'Raclette'])
    expect(screen.getByRole('status')).toHaveTextContent('2 of 4 shown')
    fireEvent.click(within(show).getByRole('radio', { name: 'You have everything' }))
    expect(titles().sort()).toEqual(['Chicken bowl', 'Pancakes'])
    fireEvent.click(within(show).getByRole('radio', { name: 'Without a recipe' }))
    expect(titles()).toEqual(['Raclette'])
    fireEvent.click(within(show).getByRole('radio', { name: 'All' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Meal' }), { target: { value: 'breakfast' } })
    expect(titles()).toEqual(['Pancakes'])
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search by name or ingredient' }), { target: { value: 'poireau' } })
    expect(screen.getByText('No saved recipe matches these filters.')).toBeInTheDocument()

    // The choices come back next time; the search starts empty.
    unmount()
    renderApp(fake.services, '/recipes/saved')
    const meal = await screen.findByRole('combobox', { name: 'Meal' })
    expect(meal).toHaveValue('breakfast')
    expect(screen.getByRole('searchbox', { name: 'Search by name or ingredient' })).toHaveValue('')
    expect(titles()).toEqual(['Pancakes'])
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0])
    expect(titles()).toHaveLength(4)
  })
})
