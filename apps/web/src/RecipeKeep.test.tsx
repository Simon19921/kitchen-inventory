import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { openMore } from './test/more'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const food = [{ id: 'chicken', name: 'Chicken', location: 'fridge' as const }]
const PAGE = 'https://www.ricardocuisine.com/recettes/5678-pate-chinois'
const soup = fakeRecipe({ title: 'Asked soup' })
const stew = fakeRecipe({ title: 'Asked stew' })
const setup = () => createFakeServices({ signedIn: true, household: true, items: food })
/** Lets the answers that would come arrive. */
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 20)))

async function askChat(text: string) {
  fireEvent.change(await screen.findByRole('textbox', { name: /ask/i }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: i18n.t('recipes.ask') }))
}

describe('recipes kept while the app is open', () => {
  it('asked-for recipes are there on return, with no new request; hidden ones stay hidden', async () => {
    const fake = setup()
    const first = renderApp(fake.services, '/recipes')
    await screen.findByRole('button', { name: i18n.t('recipes.more') })
    fake.state.recipeAnswers = [[soup, stew]]
    await askChat('something warm')
    await screen.findByRole('article', { name: 'Asked soup' })
    first.unmount()
    // Hidden from another screen meanwhile.
    await fake.services.recipes.hide('h1', 'Asked stew')
    const calls = fake.state.recipeCalls.length

    renderApp(fake.services, '/recipes')
    expect(await screen.findByRole('article', { name: 'Asked soup' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: i18n.t('recipes.forChat', { text: 'something warm' }) })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Asked stew' })).not.toBeInTheDocument())
    await settle()
    expect(fake.state.recipeCalls).toHaveLength(calls)
    fireEvent.click(screen.getByRole('button', { name: i18n.t('recipes.more') }))
    await waitFor(() => expect(fake.state.recipeCalls.at(-1)?.shownTitles).toEqual(['Asked soup', 'Asked stew']))
  })

  it('"More suggestions" on the meal’s suggestions stay; a new ?use= asks again', async () => {
    const fake = setup()
    const first = renderApp(fake.services, '/recipes')
    fake.state.recipeAnswers = []
    fireEvent.click(await screen.findByRole('button', { name: i18n.t('recipes.more') }))
    fake.state.recipeAnswers = [[soup]]
    await waitFor(() => expect(fake.state.recipeCalls).toHaveLength(2))
    await settle()
    const titles = screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))
    first.unmount()

    const second = renderApp(fake.services, '/recipes')
    await screen.findByRole('article', { name: titles.at(-1)! })
    await settle()
    expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(titles)
    expect(fake.state.recipeCalls).toHaveLength(2)
    second.unmount()

    renderApp(fake.services, '/recipes?use=chicken')
    await waitFor(() => expect(fake.state.recipeCalls).toHaveLength(3))
  })

  it('a recipe read from a link is there on return; a newly shared link wins', async () => {
    const fake = setup()
    const first = renderApp(fake.services, `/recipes/link?url=${encodeURIComponent(PAGE)}`)
    await screen.findByRole('article', { name: 'Pate chinois' })
    first.unmount()
    for (const path of [`/recipes/link?url=${encodeURIComponent(PAGE)}`, '/recipes/link']) {
      const again = renderApp(fake.services, path)
      await screen.findByRole('article', { name: 'Pate chinois' })
      expect(screen.getByRole('textbox', { name: 'Link to a recipe page' })).toHaveValue(PAGE)
      await settle()
      again.unmount()
    }
    expect(fake.state.linkCalls).toEqual([PAGE])

    const other = 'https://www.allrecipes.com/recipe/1/roast-chicken/'
    renderApp(fake.services, `/recipes/link?url=${encodeURIComponent(other)}`)
    await screen.findByRole('article', { name: 'Roast chicken' })
    expect(fake.state.linkCalls).toEqual([PAGE, other])
  })

  it('the chef’s answer stays after cooking mode, on the card and when reopened', async () => {
    const fake = setup()
    fake.state.savedRecipes = [{ id: 's1', recipe: fakeRecipe({ title: 'Pancakes' }), starred: false, createdAt: '2026-12-01T00:00:00Z' }]
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Pancakes/ }))
    const card = screen.getByRole('article', { name: 'Pancakes' })
    const answer = 'About Pancakes: yes, use what you have.'
    fireEvent.click(within(card).getByRole('button', { name: i18n.t('cooking.open') }))
    let dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ask Chef Popote' }))
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Your question' }), { target: { value: 'Too thick?' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ask' }))
    await within(dialog).findByText(answer)
    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('cooking.close') }))
    openMore(card)
    expect(within(card).getByText(answer)).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: i18n.t('cooking.open') }))
    dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(answer)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(within(dialog).queryByText(answer)).not.toBeInTheDocument()
  })
})
