// Recipes arriving one at a time (the Recipes tab while the AI is still writing).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { ServiceError } from './services/types'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { openMore } from './test/more'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const food = [{ id: 'chicken', name: 'Chicken', location: 'fridge' as const }]
const titles = () => screen.queryAllByRole('article').map((c) => c.getAttribute('aria-label'))
const coming = () => screen.queryByText('More recipes are coming…')
const results = () => screen.getByRole('region', { name: /ideas|recipes/i })

async function openHeld(recipes = ['One', 'Two', 'Three'].map((title) => fakeRecipe({ title }))) {
  const fake = createFakeServices({ signedIn: true, household: true, items: food })
  fake.state.holdRecipes = true
  fake.state.recipeAnswers.push(recipes)
  renderApp(fake.services, '/recipes')
  await waitFor(() => expect(fake.state.recipeStreams).toHaveLength(1))
  const stream = fake.state.recipeStreams[0]
  const next = () => act(async () => stream.next())
  const end = (partial?: boolean) => act(async () => stream.end(partial))
  return { fake, stream, next, end }
}

describe('recipes arriving one at a time', () => {
  it('shows each card as it comes, without remounting, then More suggestions and the usage', async () => {
    const { next, end } = await openHeld()
    expect(screen.getByRole('status')).toHaveTextContent('Finding recipes…')
    expect(results()).toHaveAttribute('aria-busy', 'true')
    await next()
    expect(titles()).toEqual(['One'])
    expect(screen.queryByText('Finding recipes…')).not.toBeInTheDocument()
    expect(coming()).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('button', { name: 'More suggestions' })).not.toBeInTheDocument()
    expect(screen.queryByText(/of 40/)).not.toBeInTheDocument()
    const line = coming()
    const first = screen.getByRole('article', { name: 'One' })
    await next()
    expect(titles()).toEqual(['One', 'Two'])
    expect(coming()).toBe(line)
    await next()
    await end()
    expect(titles()).toEqual(['One', 'Two', 'Three'])
    expect(screen.getByRole('article', { name: 'One' })).toBe(first)
    expect(coming()).not.toBeInTheDocument()
    expect(results()).toHaveAttribute('aria-busy', 'false')
    expect(screen.getByRole('button', { name: 'More suggestions' })).toBeInTheDocument()
    expect(screen.getByText(/of 40/)).toBeInTheDocument()
  })

  it('a card can be hidden while the rest arrive, and stays hidden', async () => {
    const { next, end } = await openHeld()
    await next()
    const card = screen.getByRole('article', { name: 'One' })
    openMore(card)
    fireEvent.click(within(card).getByRole('button', { name: 'Don’t suggest again' }))
    await waitFor(() => expect(titles()).toEqual([]))
    // Not "nothing matches" while more are on the way.
    expect(screen.queryByText(/No recipe matches/)).not.toBeInTheDocument()
    await next()
    await next()
    await end()
    expect(titles()).toEqual(['Two', 'Three'])
  })

  it('a filter narrows what arrives, and the new request with the filters waits for the end', async () => {
    const { fake, next, end } = await openHeld([fakeRecipe({ title: 'Quick', minutes: 10 }), fakeRecipe({ title: 'Slow', minutes: 90 })])
    await next()
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('radio', { name: /20/ }))
    await next()
    expect(titles()).toEqual(['Quick'])
    expect(fake.state.recipeCalls).toHaveLength(1)
    await end()
    await waitFor(() => expect(fake.state.recipeCalls).toHaveLength(2))
    expect(fake.state.recipeCalls[1]).toMatchObject({ maxMinutes: 20 })
  })

  it('a new request drops the rest of the old one', async () => {
    const { fake, next, end } = await openHeld()
    await next()
    fake.state.recipeAnswers.push([fakeRecipe({ title: 'Lunch wrap', mealType: 'lunch' })])
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }))
    await waitFor(() => expect(fake.state.recipeStreams).toHaveLength(2))
    // The spinner takes the old cards' place, as before.
    expect(titles()).toEqual([])
    await next()
    await end()
    expect(titles()).toEqual([])
    expect(screen.getByRole('status')).toHaveTextContent('Finding recipes…')
    await act(async () => fake.state.recipeStreams[1].next())
    await act(async () => fake.state.recipeStreams[1].end())
    expect(titles()).toEqual(['Lunch wrap'])
  })

  it('an answer cut short keeps the cards, with no error', async () => {
    const { next, end } = await openHeld()
    await next()
    await end(true)
    expect(titles()).toEqual(['One'])
    expect(coming()).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More suggestions' })).toBeInTheDocument()
  })

  it('a failure before any recipe shows the error', async () => {
    const { stream } = await openHeld()
    await act(async () => stream.fail(new ServiceError('network')))
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('More suggestions are added as they arrive', async () => {
    const { fake, next, end } = await openHeld([fakeRecipe({ title: 'One' })])
    await next()
    await end()
    fake.state.recipeAnswers.push([fakeRecipe({ title: 'Four' }), fakeRecipe({ title: 'Five' })])
    fireEvent.click(screen.getByRole('button', { name: 'More suggestions' }))
    await waitFor(() => expect(fake.state.recipeStreams).toHaveLength(2))
    const more = fake.state.recipeStreams[1]
    await act(async () => more.next())
    expect(titles()).toEqual(['One', 'Four'])
    await act(async () => more.next())
    await act(async () => more.end())
    expect(titles()).toEqual(['One', 'Four', 'Five'])
    expect(screen.queryByText(/No other ideas/)).not.toBeInTheDocument()
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const { next } = await openHeld()
    await next()
    expect(screen.getByText('D’autres recettes arrivent…')).toHaveAttribute('role', 'status')
  })

  it('leaving the tab before the last recipe and coming back joins the same request', async () => {
    const { fake, next, end } = await openHeld()
    await next()
    fireEvent.click(screen.getByRole('link', { name: 'List' }))
    await screen.findByRole('heading', { name: 'Shopping List' })
    await next()
    fireEvent.click(screen.getByRole('link', { name: 'Recipes' }))
    await waitFor(() => expect(titles()).toEqual(['One', 'Two']))
    await next()
    await end()
    expect(titles()).toEqual(['One', 'Two', 'Three'])
    expect(fake.state.recipeAiCalls).toBe(1)
  })

  it('a filter whose request fails is asked once, not again and again; another filter asks again', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.recipeAnswers.push([fakeRecipe({ title: 'Slow', minutes: 90 })])
    renderApp(fake.services, '/recipes')
    await screen.findByRole('article', { name: 'Slow' })
    const suggest = vi.spyOn(fake.services.recipes, 'suggest').mockImplementation(async () => {
      throw new ServiceError('household_limit')
    })
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('radio', { name: /20/ }))
    await screen.findByRole('alert')
    await act(() => new Promise((r) => setTimeout(r, 100)))
    expect(suggest).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /45/ }))
    await waitFor(() => expect(suggest).toHaveBeenCalledTimes(2))
  })
})
