import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { dayLabel, nextDays, quebecDay } from './lib/week'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'
import type { SavedRecipe } from './services/types'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const food = [{ id: 'chicken', name: 'Chicken', location: 'fridge' as const }]
const have = { name: 'Chicken', quantity: '500 g', status: 'have' as const, itemId: 'chicken' }
const leek = { name: 'Leek', quantity: '1', status: 'missing' as const, itemId: null }
const lime = { name: 'Lime', quantity: '2', status: 'missing' as const, itemId: null }
const saved = (title: string, ingredients: SavedRecipe['recipe']['ingredients'], starred = false): SavedRecipe => ({
  id: `s-${title}`,
  recipe: fakeRecipe({ title, ingredients }),
  starred,
  createdAt: '2026-12-01T00:00:00Z',
})

describe('week plan: days', () => {
  it('counts days in Québec time and keeps the date across the clock change', () => {
    // 02:00 UTC on Nov 2 is still Nov 1 in Montréal.
    expect(quebecDay(new Date('2026-11-02T02:00:00Z'))).toBe('2026-11-01')
    expect(nextDays(3, new Date('2026-10-31T20:00:00Z'))).toEqual(['2026-10-31', '2026-11-01', '2026-11-02'])
    expect(nextDays(2, new Date('2026-12-31T15:00:00Z'))).toEqual(['2026-12-31', '2027-01-01'])
  })

  it('names today, tomorrow, then the weekday, in English and French', () => {
    const now = new Date('2026-12-19T15:00:00Z') // a Saturday
    const words = { today: 'Today', tomorrow: 'Tomorrow' }
    expect(dayLabel('2026-12-19', 'en', words, now)).toBe('Today')
    expect(dayLabel('2026-12-20', 'en', words, now)).toBe('Tomorrow')
    expect(dayLabel('2026-12-21', 'en', words, now)).toBe('Monday, Dec 21')
    expect(dayLabel('2026-12-21', 'fr-CA', words, now)).toBe('lundi 21 déc.')
  })
})

describe('week plan: on a recipe card', () => {
  it('Plan it saves the suggestion and plans it for the day picked', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes')
    await waitFor(() => expect(screen.getAllByRole('article').length).toBeGreaterThan(1))
    const first = screen.getAllByRole('article')[0]
    const title = first.getAttribute('aria-label')!
    expect(screen.getByRole('link', { name: 'Plan the week' })).toBeInTheDocument()

    fireEvent.click(within(first).getByRole('button', { name: 'Plan it' }))
    const days = within(first).getByRole('group', { name: 'Which day?' })
    expect(within(days).getAllByRole('button')).toHaveLength(8) // 7 days and Cancel
    fireEvent.click(within(days).getByRole('button', { name: 'Tomorrow' }))

    expect(await within(first).findByText('Planned: Tomorrow.')).toBeInTheDocument()
    expect(fake.state.savedRecipes.map((s) => [s.recipe.title, s.starred])).toEqual([[title, false]])
    expect(fake.state.mealPlan.map((p) => [p.day, p.savedId])).toEqual([[nextDays(2)[1], fake.state.savedRecipes[0].id]])
    expect(screen.getByRole('link', { name: 'Week plan: 1 meal planned' })).toBeInTheDocument()
  })
})

describe('week plan: the page', () => {
  it('shows the 7 days, adds what the meals miss to the list once each, and takes a meal off', async () => {
    const [today, tomorrow] = nextDays(2)
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Leek pie', [have, leek, lime], true), saved('Lime chicken', [have, lime]), saved('Plain chicken', [have])]
    fake.state.mealPlan = [
      { id: 'p1', day: today, savedId: 's-Leek pie' },
      { id: 'p2', day: tomorrow, savedId: 's-Lime chicken' },
    ]
    renderApp(fake.services, '/recipes/week')

    const todaySection = await screen.findByRole('region', { name: 'Today' })
    expect(within(todaySection).getByRole('button', { name: /^Leek pie/ })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Tomorrow' })).getByRole('button', { name: /^Lime chicken/ })).toBeInTheDocument()
    expect(screen.getAllByText('Nothing planned.')).toHaveLength(5)

    // Lime is in both recipes: it goes to the list once.
    fireEvent.click(screen.getByRole('button', { name: 'Add 2 missing items for the week' }))
    expect(await screen.findByText('Added to the shopping list.')).toBeInTheDocument()
    expect(fake.state.shoppingItems.map((i) => i.name).sort()).toEqual(['Leek', 'Lime'])

    fireEvent.click(within(todaySection).getByRole('button', { name: 'Take Leek pie off the plan (Today)' }))
    expect(await screen.findByText('Leek pie is off the plan.')).toBeInTheDocument()
    expect(fake.state.mealPlan.map((p) => p.id)).toEqual(['p2'])
    expect(within(todaySection).getByText('Nothing planned.')).toBeInTheDocument()
  })

  it('plans a saved recipe from the form, favorites first in the list', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Plain chicken', [have]), saved('Leek pie', [have, leek], true)]
    renderApp(fake.services, '/recipes/week')
    const recipe = await screen.findByRole('combobox', { name: 'Recipe' })
    expect(within(recipe).getAllByRole('option').map((o) => o.textContent)).toEqual(['★ Leek pie', 'Plain chicken'])
    fireEvent.change(recipe, { target: { value: 's-Plain chicken' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Day' }), { target: { value: nextDays(3)[2] } })
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }))
    expect(await screen.findByText(/^Planned: /)).toBeInTheDocument()
    expect(fake.state.mealPlan.map((p) => [p.day, p.savedId])).toEqual([[nextDays(3)[2], 's-Plain chicken']])
    expect(screen.getByText('You have everything for the planned meals.')).toBeInTheDocument()
  })

  it('says to save a recipe first when none is saved', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/week')
    expect(await screen.findByText('Save or star a recipe first (on its card), then plan it here.')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('reads in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Tarte aux poireaux', [have, leek])]
    fake.state.mealPlan = [{ id: 'p1', day: nextDays(1)[0], savedId: 's-Tarte aux poireaux' }]
    renderApp(fake.services, '/recipes/week')
    expect(await screen.findByRole('heading', { name: 'Plan de la semaine' })).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'Aujourd’hui' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter 1 aliment manquant pour la semaine' })).toBeInTheDocument()
  })
})
