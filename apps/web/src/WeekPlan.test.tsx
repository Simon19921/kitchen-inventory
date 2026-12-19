import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { dayLabel, isWorkday, nextDays, quebecDay } from './lib/week'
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
      { id: 'p1', day: today, savedId: 's-Leek pie', meal: 'supper', leftovers: false },
      { id: 'p2', day: tomorrow, savedId: 's-Lime chicken', meal: 'supper', leftovers: false },
    ]
    renderApp(fake.services, '/recipes/week')

    const todaySection = await screen.findByRole('region', { name: 'Today' })
    expect(within(todaySection).getByRole('button', { name: /^Supper Leek pie/ })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Tomorrow' })).getByRole('button', { name: /^Supper Lime chicken/ })).toBeInTheDocument()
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
    fake.state.mealPlan = [{ id: 'p1', day: nextDays(1)[0], savedId: 's-Tarte aux poireaux', meal: 'supper', leftovers: false }]
    renderApp(fake.services, '/recipes/week')
    expect(await screen.findByRole('heading', { name: 'Plan de la semaine' })).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'Aujourd’hui' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter 1 aliment manquant pour la semaine' })).toBeInTheDocument()
  })
})

describe('week plan: made by the AI (owner request, 2026-12-19)', () => {
  it('starts with suppers for 7 days and workday leftovers: one request, saved for the week, then remembers the choice', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/week')
    const gen = await screen.findByRole('region', { name: 'Plan with the AI' })
    const days = within(gen).getByRole('group', { name: 'Days' })
    expect(within(days).getAllByRole('button', { pressed: true })).toHaveLength(7)
    const meals = within(gen).getByRole('group', { name: 'Meals' })
    expect(within(meals).getByRole('button', { name: 'Supper' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(meals).getByRole('button', { name: 'Lunch' })).toHaveAttribute('aria-pressed', 'false')
    const leftovers = within(gen).getByRole('checkbox', { name: 'Cook extra at supper for the next workday’s lunch' })
    expect(leftovers).toBeChecked()

    const week = nextDays()
    const lunches = week.filter((_, i) => i < 6 && isWorkday(week[i + 1])).length + (isWorkday(nextDays(8)[7]) ? 1 : 0)
    expect(within(gen).getByText(`7 new recipes · 1 AI request · ${lunches} ${lunches === 1 ? 'lunch' : 'lunches'} of leftovers`)).toBeInTheDocument()
    fireEvent.click(within(gen).getByRole('button', { name: 'Make the plan' }))
    expect(await screen.findByText(new RegExp(`^${7 + lunches} meals planned\\.`))).toBeInTheDocument()

    expect(fake.state.recipeCalls).toEqual([expect.objectContaining({ mode: 'plan', mealType: 'supper', count: 7, leftovers: true })])
    expect(fake.state.savedRecipes).toHaveLength(7)
    // Each recipe is kept until its last planned day (its leftovers' day when it has some).
    for (const s of fake.state.savedRecipes) {
      const lastDay = fake.state.mealPlan.filter((p) => p.savedId === s.id).map((p) => p.day).sort().pop()
      expect(s.plannedUntil).toBe(lastDay)
    }
    expect(fake.state.mealPlan.filter((p) => p.meal === 'supper')).toHaveLength(7)
    expect(fake.state.mealPlan.filter((p) => p.meal === 'lunch' && p.leftovers)).toHaveLength(lunches)
    // Everything chosen is planned now.
    expect(within(gen).getByText('Every chosen meal is planned already.')).toBeInTheDocument()

    // The day shows the meal; leftovers say so.
    const tomorrow = screen.getByRole('region', { name: 'Tomorrow' })
    expect(within(tomorrow).getAllByText(/^Supper/).length).toBe(1)

    // The choice is remembered on this phone.
    fireEvent.click(within(meals).getByRole('button', { name: 'Breakfast' }))
    expect(JSON.parse(localStorage.getItem('plan:generator')!)).toMatchObject({ meals: ['supper', 'breakfast'], leftovers: true })
  })

  it('lunch and supper: workday lunches come from leftovers, the others in their own request', async () => {
    localStorage.setItem('plan:generator', JSON.stringify({ weekdays: [0, 1, 2, 3, 4, 5, 6], meals: ['lunch', 'supper'], leftovers: true }))
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/week')
    const gen = await screen.findByRole('region', { name: 'Plan with the AI' })
    fireEvent.click(within(gen).getByRole('button', { name: 'Make the plan' }))
    await screen.findByText(/meals planned\./)
    const week = nextDays()
    const fed = new Set(week.slice(0, 6).map((_, i) => week[i + 1]).filter(isWorkday))
    const askedLunches = week.filter((d) => !fed.has(d)).length
    expect(fake.state.recipeCalls.map((r) => [r.mealType, r.count])).toEqual([['lunch', askedLunches], ['supper', 7]])
    // The supper request knows the lunches just planned, so the week doesn't repeat a recipe.
    expect(fake.state.recipeCalls[0].shownTitles).toBeUndefined()
    expect(fake.state.recipeCalls[1].shownTitles).toHaveLength(askedLunches)
    // Each day has one lunch: from the AI, or leftovers.
    for (const d of week) expect(fake.state.mealPlan.filter((p) => p.day === d && p.meal === 'lunch')).toHaveLength(1)
  })

  it('generated recipes are "For the week" in the saved list until starred; French', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [
      { ...saved('Leek pie', [leek]), plannedUntil: nextDays()[1] },
      saved('Lime chicken', [have, lime]),
    ]
    renderApp(fake.services, '/recipes/saved')
    const week = await screen.findByRole('region', { name: 'For the week' })
    expect(within(week).getByText('Leek pie')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Other saved recipes' })).getByText('Lime chicken')).toBeInTheDocument()
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByRole('region', { name: 'Pour la semaine' })).toBeInTheDocument()
  })
})

describe('home: on the menu today', () => {
  it('shows today’s planned meals in meal order, checked against the inventory; nothing when none', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    const [today, tomorrow] = nextDays(2)
    fake.state.savedRecipes = [saved('Leek pie', [have, leek]), saved('Plain chicken', [have]), saved('Lime chicken', [have, lime])]
    fake.state.mealPlan = [
      { id: 'p1', day: today, savedId: 's-Leek pie', meal: 'supper', leftovers: false },
      { id: 'p2', day: today, savedId: 's-Plain chicken', meal: 'lunch', leftovers: true },
      { id: 'p3', day: tomorrow, savedId: 's-Lime chicken', meal: 'supper', leftovers: false },
    ]
    renderApp(fake.services, '/')
    const section = await screen.findByRole('region', { name: 'On the menu today' })
    const links = within(section).getAllByRole('link').filter((l) => l.textContent !== 'Week plan')
    expect(links.map((l) => l.textContent)).toEqual([
      'Lunch · Leftovers from the day before Plain chicken You have everything',
      'Supper Leek pie 1 to buy',
    ])
    fireEvent.click(links[1])
    expect(await screen.findByRole('heading', { name: 'Week plan' })).toBeInTheDocument()
  })

  it('no section when nothing is planned today', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/')
    await screen.findByRole('heading', { name: /Welcome/ })
    expect(screen.queryByRole('region', { name: 'On the menu today' })).not.toBeInTheDocument()
  })
})
