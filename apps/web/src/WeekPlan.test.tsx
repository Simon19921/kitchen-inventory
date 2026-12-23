import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { isHoliday } from './lib/occasions'
import { dayLabel, isWorkday, nextDays, quebecDay } from './lib/week'
import en from './i18n/locales/en.json'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'
import { RETRY_MS } from './lib/retry'
import { ServiceError, type SavedRecipe } from './services/types'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

// Week plan days always show the date (owner request 2026-12-20), never "Today" or "Tomorrow".
// Holidays are days off, whatever the day the tests run.
const atWork = (d: string) => isWorkday(d) && !isHoliday(d)
const [todayDay, tomorrowDay] = nextDays(2)
const TODAY = dayLabel(todayDay, 'en')
const TOMORROW = dayLabel(tomorrowDay, 'en')

/** Opens one of the week plan's folds ("Plan with the AI", "Add a meal"). */
const unfold = async (name: string) => {
  const button = await screen.findByRole('button', { name })
  if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button)
}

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

  it('always names the weekday and date, today and tomorrow too, in English and French', () => {
    expect(dayLabel('2026-12-19', 'en')).toBe('Saturday, Dec 19')
    expect(dayLabel('2026-12-21', 'en')).toBe('Monday, Dec 21')
    expect(dayLabel('2026-12-21', 'fr-CA')).toBe('lundi 21 déc.')
    expect(dayLabel('2026-12-21', 'en', true)).toBe('Mon, Dec 21')
    expect(dayLabel(todayDay, 'en')).not.toMatch(/today/i)
  })
})

describe('week plan: on a recipe card', () => {
  it('Plan it saves the suggestion and plans it for the day picked', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes')
    await waitFor(() => expect(screen.getAllByRole('article').length).toBeGreaterThan(1))
    const first = screen.getAllByRole('article')[0]
    const title = first.getAttribute('aria-label')!
    expect(screen.getByRole('link', { name: 'Week plan' })).toBeInTheDocument()

    fireEvent.click(within(first).getByRole('button', { name: 'Plan it' }))
    const days = within(first).getByRole('group', { name: 'Which day?' })
    expect(within(days).getAllByRole('button')).toHaveLength(8) // 7 days and Cancel
    fireEvent.click(within(days).getByRole('button', { name: dayLabel(tomorrowDay, 'en', true) }))

    expect(await within(first).findByText(`Planned: ${TOMORROW}.`)).toBeInTheDocument()
    expect(fake.state.savedRecipes.map((s) => [s.recipe.title, s.starred])).toEqual([[title, false]])
    expect(fake.state.mealPlan.map((p) => [p.day, p.savedId])).toEqual([[nextDays(2)[1], fake.state.savedRecipes[0].id]])
    expect(screen.getByRole('link', { name: 'Week plan (1)' })).toBeInTheDocument()
  })
})

describe('week plan: the page', () => {
  it('a load that failed is tried again by itself, the saved recipes too', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const fake = createFakeServices({ signedIn: true, household: true })
      const { recipes } = fake.services
      const [plan, saved] = [recipes.plan, recipes.saved]
      const lost = vi.fn(async () => Promise.reject(new ServiceError('network')))
      recipes.plan = lost
      recipes.saved = lost
      renderApp(fake.services, '/recipes/week')
      await screen.findByRole('heading', { level: 1 })
      const before = lost.mock.calls.length
      await act(() => vi.advanceTimersByTimeAsync(RETRY_MS))
      expect(lost).toHaveBeenCalledTimes(before + 2)
      expect(screen.queryByText(/^Nothing planned from/)).not.toBeInTheDocument()
      recipes.plan = vi.fn(plan)
      recipes.saved = vi.fn(saved)
      await act(() => vi.advanceTimersByTimeAsync(RETRY_MS))
      expect(await screen.findByText(/^Nothing planned from/)).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(RETRY_MS * 3))
      expect(recipes.plan).toHaveBeenCalledTimes(1)
      expect(recipes.saved).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the 7 days, adds what the meals miss to the list once each, and takes a meal off', async () => {
    const [today, tomorrow] = nextDays(2)
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Leek pie', [have, leek, lime], true), saved('Lime chicken', [have, lime]), saved('Plain chicken', [have])]
    fake.state.mealPlan = [
      { id: 'p1', day: today, savedId: 's-Leek pie', meal: 'supper', leftovers: false },
      { id: 'p2', day: tomorrow, savedId: 's-Lime chicken', meal: 'supper', leftovers: false },
    ]
    renderApp(fake.services, '/recipes/week')

    const todaySection = await screen.findByRole('region', { name: TODAY })
    expect(within(todaySection).getByRole('button', { name: /^Supper Leek pie/ })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: TOMORROW })).getByRole('button', { name: /^Supper Lime chicken/ })).toBeInTheDocument()
    expect(screen.getAllByText('Nothing planned')).toHaveLength(5)

    // Lime is in both recipes: it goes to the list once.
    fireEvent.click(screen.getByRole('button', { name: 'Add 2 missing items' }))
    expect(await screen.findByText('Added to the shopping list.')).toBeInTheDocument()
    expect(fake.state.shoppingItems.map((i) => i.name).sort()).toEqual(['Leek', 'Lime'])

    fireEvent.click(within(todaySection).getByRole('button', { name: `Take Leek pie off the plan (${TODAY})` }))
    expect(await screen.findByText('Leek pie is off the plan.')).toBeInTheDocument()
    expect(fake.state.mealPlan.map((p) => p.id)).toEqual(['p2'])
    expect(within(todaySection).getByText('Nothing planned')).toBeInTheDocument()
  })

  it('says an empty week in one line, over two months too, in both languages', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T17:00:00Z') })
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/week')
    expect(await screen.findByText('Nothing planned from Dec 22 to 28')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: dayLabel('2026-12-22', 'en') })).not.toBeInTheDocument()
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByText('Rien de prévu du 22 au 28 déc.')).toBeInTheDocument()
    cleanup()

    vi.setSystemTime(new Date('2026-12-29T17:00:00Z'))
    renderApp(fake.services, '/recipes/week')
    expect(await screen.findByText('Rien de prévu du 29 déc. au 4 janv.')).toBeInTheDocument()
    await act(() => i18n.changeLanguage('en'))
    expect(screen.getByText('Nothing planned from Dec 29 to Jan 4')).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('after Plan, the message and the add-missing button sit above the Plan button', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Leek pie', [have, leek])]
    renderApp(fake.services, '/recipes/week')
    await unfold('Add a meal')
    const plan = await screen.findByRole('button', { name: 'Plan' })
    fireEvent.click(plan)
    const message = await screen.findByText(`Planned: ${TODAY}.`)
    const form = plan.closest('form')!
    const add = within(form).getByRole('button', { name: 'Add 1 missing item' })
    expect(message.compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(add.compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(scroll).toHaveBeenCalled()
    fireEvent.click(add)
    expect(await within(form).findByText('Added to the shopping list.')).toBeInTheDocument()
    expect(fake.state.shoppingItems.map((i) => i.name)).toEqual(['Leek'])
    delete (Element.prototype as Partial<Element>).scrollIntoView
  })

  it('a French date ends the message with one period', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T17:00:00Z') })
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/week')
    await unfold('Ajouter un repas')
    fireEvent.click(await screen.findByRole('button', { name: 'Planifier le repas au resto' }))
    expect(await screen.findByText('Prévue : mardi 22 déc.', { normalizer: (s) => s.replace(/\s+/g, ' ') })).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('plans a saved recipe from the form, favorites first in the list', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Plain chicken', [have]), saved('Leek pie', [have, leek], true)]
    renderApp(fake.services, '/recipes/week')
    await unfold('Add a meal')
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
    await unfold('Add a meal')
    expect(await screen.findByText('Save or star a recipe first (on its card), then plan it here.')).toBeInTheDocument()
    // Only a meal out can be planned then.
    expect(screen.queryByRole('combobox', { name: 'Recipe' })).not.toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: 'What to plan' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Plan the meal out' }))
    expect(await screen.findByText(`Planned: ${TODAY}.`)).toBeInTheDocument()
    expect(fake.state.mealPlan).toEqual([expect.objectContaining({ day: nextDays(1)[0], meal: 'supper', savedId: null, restaurant: true, name: null })])
    expect(within(screen.getByRole('region', { name: TODAY })).getByText('Restaurant or takeout')).toBeInTheDocument()
  })

  it('restaurant or takeout: a named meal out on any meal, nothing to buy for it, taken off like a recipe', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Leek pie', [have, leek])]
    renderApp(fake.services, '/recipes/week')
    await unfold('Add a meal')
    fireEvent.click(within(await screen.findByRole('radiogroup', { name: 'What to plan' })).getByRole('radio', { name: 'Eating out' }))
    expect(screen.queryByRole('combobox', { name: 'Recipe' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Name (optional)' }), { target: { value: '  Sushi place ' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Day' }), { target: { value: nextDays(2)[1] } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Which meal' }), { target: { value: 'lunch' } })
    fireEvent.click(screen.getByRole('button', { name: 'Plan the meal out' }))
    expect(await screen.findByText(`Planned: ${TOMORROW}.`)).toBeInTheDocument()
    expect(fake.state.mealPlan).toEqual([expect.objectContaining({ day: nextDays(2)[1], meal: 'lunch', restaurant: true, name: 'Sushi place' })])
    expect(screen.getByRole('textbox', { name: 'Name (optional)' })).toHaveValue('')
    const tomorrow = screen.getByRole('region', { name: TOMORROW })
    expect(within(tomorrow).getByText('Lunch · Restaurant')).toBeInTheDocument()
    expect(within(tomorrow).getByText('Sushi place')).toBeInTheDocument()
    // A meal out needs nothing from the list.
    expect(screen.getByText('You have everything for the planned meals.')).toBeInTheDocument()

    // A recipe on the same day's supper, from the same form: its missing food counts.
    fireEvent.click(screen.getByRole('radio', { name: 'A recipe' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Day' }), { target: { value: nextDays(2)[1] } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Which meal' }), { target: { value: 'supper' } })
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }))
    expect(await screen.findAllByRole('button', { name: 'Add 1 missing item' })).not.toHaveLength(0)
    expect(fake.state.mealPlan.map((p) => [p.meal, p.savedId])).toEqual([['lunch', null], ['supper', 's-Leek pie']])

    fireEvent.click(within(tomorrow).getByRole('button', { name: `Take Sushi place off the plan (${TOMORROW})` }))
    expect(await screen.findByText('Sushi place is off the plan.')).toBeInTheDocument()
    expect(fake.state.mealPlan.map((p) => p.savedId)).toEqual(['s-Leek pie'])
  })

  it('a name given to a meal out already planned replaces it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.mealPlan = [{ id: 'out1', day: nextDays(1)[0], savedId: null, meal: 'supper', leftovers: false, restaurant: true, name: null }]
    fake.state.savedRecipes = [saved('Leek pie', [leek])]
    renderApp(fake.services, '/recipes/week')
    await unfold('Add a meal')
    fireEvent.click(within(await screen.findByRole('radiogroup', { name: 'What to plan' })).getByRole('radio', { name: 'Eating out' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Day' }), { target: { value: nextDays(1)[0] } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Which meal' }), { target: { value: 'supper' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Name (optional)' }), { target: { value: 'Sushi place' } })
    fireEvent.click(screen.getByRole('button', { name: 'Plan the meal out' }))
    await screen.findByText(/^Planned: /)
    expect(fake.state.mealPlan.map((p) => p.name)).toEqual(['Sushi place'])
    const today = screen.getByRole('region', { name: TODAY })
    expect(within(today).getAllByRole('button', { name: /off the plan/ })).toHaveLength(1)
    expect(within(today).getByText('Sushi place')).toBeInTheDocument()
  })

  it('Undo never takes the place of the meal out the other phone planned meanwhile', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    const line = { day: nextDays(1)[0], savedId: null, meal: 'supper' as const, leftovers: false, restaurant: true }
    fake.state.mealPlan = [{ ...line, id: 'mine', name: 'Pizza' }]
    renderApp(fake.services, '/recipes/week')
    fireEvent.click(await screen.findByRole('button', { name: /^Take Pizza.*off the plan/ }))
    const undo = await screen.findByRole('button', { name: 'Undo' })
    fake.state.mealPlan = [{ ...line, id: 'theirs', name: 'Sushi' }]
    fireEvent.click(undo)
    expect(await screen.findByText('Sushi')).toBeInTheDocument()
    expect(fake.state.mealPlan.map((p) => p.id)).toEqual(['theirs'])
  })

  it('reads in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.savedRecipes = [saved('Tarte aux poireaux', [have, leek])]
    fake.state.mealPlan = [{ id: 'p1', day: nextDays(1)[0], savedId: 's-Tarte aux poireaux', meal: 'supper', leftovers: false }]
    renderApp(fake.services, '/recipes/week')
    expect(await screen.findByRole('heading', { name: 'Ma semaine' })).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: dayLabel(todayDay, 'fr-CA') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter 1 aliment manquant' })).toBeInTheDocument()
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
    const lunches = week.filter((_, i) => i < 6 && atWork(week[i + 1])).length + (atWork(nextDays(8)[7]) ? 1 : 0)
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
    const tomorrow = screen.getByRole('region', { name: TOMORROW })
    expect(within(tomorrow).getAllByText(/^Supper/).length).toBe(1)

    // The choice is remembered on this phone.
    fireEvent.click(within(meals).getByRole('button', { name: 'Breakfast' }))
    expect(JSON.parse(localStorage.getItem('plan:generator')!)).toMatchObject({ meals: ['supper', 'breakfast'], leftovers: true })
  })

  it('a meal out counts as planned: no recipe for it and no leftovers from it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    const week = nextDays(8)
    fake.state.mealPlan = [{ id: 'out1', day: week[1], savedId: null, meal: 'supper', leftovers: false, restaurant: true, name: 'Pizza' }]
    renderApp(fake.services, '/recipes/week')
    await unfold('Plan with the AI')
    const gen = await screen.findByRole('region', { name: 'Plan with the AI' })
    expect(within(gen).getByText(/^6 new recipes · 1 AI request/)).toBeInTheDocument()
    fireEvent.click(within(gen).getByRole('button', { name: 'Make the plan' }))
    await screen.findByText(/meals planned\./)
    expect(fake.state.recipeCalls).toEqual([expect.objectContaining({ mode: 'plan', mealType: 'supper', count: 6 })])
    // Only the meal out at that supper (a leftovers lunch from the day before can come that day).
    expect(fake.state.mealPlan.filter((p) => p.day === week[1] && p.meal === 'supper').map((p) => p.restaurant ?? false)).toEqual([true])
    // The day after the meal out has no leftovers lunch.
    expect(fake.state.mealPlan.filter((p) => p.day === week[2] && p.meal === 'lunch')).toEqual([])
  })

  it('workday lunches with no cooking: asked apart from weekend lunches; the choice is remembered', async () => {
    localStorage.setItem('plan:generator', JSON.stringify({ weekdays: [0, 1, 2, 3, 4, 5, 6], meals: ['lunch'], leftovers: true }))
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/week')
    const gen = await screen.findByRole('region', { name: 'Plan with the AI' })
    // Only for lunch; the leftovers choice is about suppers.
    expect(within(gen).queryByRole('checkbox', { name: 'Cook extra at supper for the next workday’s lunch' })).not.toBeInTheDocument()
    fireEvent.click(within(gen).getByRole('checkbox', { name: 'Workday lunches with no cooking (the microwave is fine)' }))
    expect(JSON.parse(localStorage.getItem('plan:generator')!)).toMatchObject({ noCookLunches: true })
    fireEvent.click(within(gen).getByRole('button', { name: 'Make the plan' }))
    await screen.findByText(/meals? planned\./)
    const week = nextDays()
    const workdays = week.filter(atWork).length
    expect(fake.state.recipeCalls.map((r) => [r.mealType, r.count, r.noCook ?? false])).toEqual([
      ['lunch', workdays, true],
      ['lunch', 7 - workdays, false],
    ])
  })

  it('lunch and supper: workday lunches come from leftovers, the others in their own request', async () => {
    localStorage.setItem('plan:generator', JSON.stringify({ weekdays: [0, 1, 2, 3, 4, 5, 6], meals: ['lunch', 'supper'], leftovers: true }))
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/week')
    const gen = await screen.findByRole('region', { name: 'Plan with the AI' })
    fireEvent.click(within(gen).getByRole('button', { name: 'Make the plan' }))
    await screen.findByText(/meals planned\./)
    const week = nextDays()
    const fed = new Set(week.slice(0, 6).map((_, i) => week[i + 1]).filter(atWork))
    const askedLunches = week.filter((d) => !fed.has(d)).length
    expect(fake.state.recipeCalls.map((r) => [r.mealType, r.count])).toEqual([['lunch', askedLunches], ['supper', 7]])
    // The supper request knows the lunches just planned, so the week doesn't repeat a recipe.
    expect(fake.state.recipeCalls[0].shownTitles).toBeUndefined()
    expect(fake.state.recipeCalls[1].shownTitles).toHaveLength(askedLunches)
    // Each day has one lunch: from the AI, or leftovers.
    for (const d of week) expect(fake.state.mealPlan.filter((p) => p.day === d && p.meal === 'lunch')).toHaveLength(1)
  })

  it('stopped partway, the suppers already planned keep their leftovers lunch', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    const real = fake.services.recipes.planMeal
    let suppers = 0
    fake.services.recipes.planMeal = async (h, savedId, day, meal, leftovers) => {
      if (meal === 'supper' && ++suppers === 7) throw new ServiceError('network')
      return real(h, savedId, day, meal, leftovers)
    }
    renderApp(fake.services, '/recipes/week')
    const gen = await screen.findByRole('region', { name: 'Plan with the AI' })
    fireEvent.click(within(gen).getByRole('button', { name: 'Make the plan' }))
    expect(await screen.findByText(en.errors.network)).toBeInTheDocument()
    const week = nextDays()
    const lunches = fake.state.mealPlan.filter((p) => p.leftovers).map((p) => p.day)
    expect(lunches).toEqual(week.slice(1, 7).filter(atWork))
  })

  it('a meal planned on the other phone since the page loaded is left as it is', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    const week = nextDays()
    fake.state.mealPlan = [{ id: 'out1', day: week[0], savedId: null, meal: 'supper', leftovers: false, restaurant: true, name: 'Pizza' }]
    renderApp(fake.services, '/recipes/week')
    await screen.findByText('Pizza')
    await unfold('Plan with the AI')
    const gen = await screen.findByRole('region', { name: 'Plan with the AI' })
    fake.state.savedRecipes = [saved('Their pie', [leek])]
    fake.state.mealPlan.push({ id: 'theirs', day: week[1], savedId: 's-Their pie', meal: 'supper', leftovers: false })
    fireEvent.click(within(gen).getByRole('button', { name: 'Make the plan' }))
    await screen.findByText(/meals planned\./)
    expect(fake.state.recipeCalls).toEqual([expect.objectContaining({ count: 5, shownTitles: ['Their pie'] })])
    expect(fake.state.mealPlan.filter((p) => p.day === week[1] && p.meal === 'supper').map((p) => p.id)).toEqual(['theirs'])
  })

  it('plans nothing when the plan can’t be read again', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/week')
    const gen = await screen.findByRole('region', { name: 'Plan with the AI' })
    vi.spyOn(fake.services.recipes, 'plan').mockRejectedValueOnce(new ServiceError('network'))
    fireEvent.click(within(gen).getByRole('button', { name: 'Make the plan' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(fake.state.recipeCalls).toEqual([])
    expect(within(gen).getByRole('button', { name: 'Make the plan' })).toBeEnabled()
  })

  it('everything planned on the other phone meanwhile: no request, the usual message', async () => {
    localStorage.setItem('plan:generator', JSON.stringify({ weekdays: [new Date(`${nextDays(1)[0]}T12:00:00Z`).getUTCDay()], meals: ['supper'], leftovers: false }))
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes/week')
    const gen = await screen.findByRole('region', { name: 'Plan with the AI' })
    fake.state.mealPlan = [{ id: 'theirs', day: nextDays(1)[0], savedId: null, meal: 'supper', leftovers: false, restaurant: true, name: null }]
    fireEvent.click(within(gen).getByRole('button', { name: 'Make the plan' }))
    expect(await screen.findByText(/^0 meals planned\./)).toBeInTheDocument()
    expect(fake.state.recipeCalls).toEqual([])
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
      'Lunch · Leftovers from the day before Plain chicken No leftovers kept from last night: see Leftovers to eat',
      'Supper Leek pie 1 to buy',
    ])
    fireEvent.click(links[1])
    expect(await screen.findByRole('heading', { name: 'Week plan' })).toBeInTheDocument()
    // The recipe tapped is open, and only that one.
    expect((await screen.findAllByRole('article')).map((a) => a.getAttribute('aria-label') ?? a.textContent)).toEqual([expect.stringContaining('Leek pie')])
  })

  it('a leftovers lunch says how many portions were kept from that supper', async () => {
    const kept = { id: 'pc', name: 'Restes : Plain chicken', canonicalName: 'leftovers', category: 'leftovers' as const, quantity: 2, unit: 'portion', location: 'fridge' as const }
    const fake = createFakeServices({ signedIn: true, household: true, items: [...food, kept] })
    fake.state.savedRecipes = [saved('Plain chicken', [have])]
    fake.state.mealPlan = [{ id: 'p2', day: nextDays(1)[0], savedId: 's-Plain chicken', meal: 'lunch', leftovers: true }]
    renderApp(fake.services, '/')
    const section = await screen.findByRole('region', { name: 'On the menu today' })
    expect(within(section).getByText('2 portions in the fridge')).toBeInTheDocument()
  })

  it('a meal out: We’re back asks for leftovers, named as typed, then the question is gone', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    const [today, tomorrow] = nextDays(2)
    fake.state.mealPlan = [
      { id: 'out1', day: today, savedId: null, meal: 'supper', leftovers: false, restaurant: true, name: 'Thai place' },
      // Nothing to take out of the freezer for a meal out tomorrow.
      { id: 'out2', day: tomorrow, savedId: null, meal: 'supper', leftovers: false, restaurant: true, name: null },
    ]
    const { unmount } = renderApp(fake.services, '/')
    const section = await screen.findByRole('region', { name: 'On the menu today' })
    expect(within(section).getByText('Supper · Restaurant')).toBeInTheDocument()
    expect(within(section).getByText('Thai place')).toBeInTheDocument()
    fireEvent.click(within(section).getByRole('button', { name: 'We’re back: any leftovers?' }))
    const ask = within(section).getByRole('region', { name: 'Did you bring leftovers home?' })
    const dish = within(ask).getByRole('textbox', { name: 'What is it?' })
    expect(dish).toHaveValue('Thai place')
    fireEvent.change(dish, { target: { value: 'Pad thai' } })
    expect(within(ask).getByRole('radio', { name: '1' })).toHaveAttribute('aria-checked', 'true')
    expect(within(ask).queryByRole('radio', { name: 'None' })).not.toBeInTheDocument()
    fireEvent.click(within(ask).getByRole('radio', { name: '2' }))
    fireEvent.click(within(ask).getByRole('button', { name: 'Add 2 portions of leftovers' }))
    // Named in the household's language (French in the fake household).
    expect(await within(section).findByText(/Restes : Pad thai/)).toBeInTheDocument()
    expect(fake.state.items.find((i) => i.name === 'Restes : Pad thai')).toMatchObject({ quantity: 2, unit: 'portion', location: 'fridge', category: 'leftovers' })
    unmount()

    // Answered on this phone: no question the next time.
    renderApp(fake.services, '/')
    const again = await screen.findByRole('region', { name: 'On the menu today' })
    expect(within(again).getByText('Thai place')).toBeInTheDocument()
    expect(within(again).queryByRole('button', { name: 'We’re back: any leftovers?' })).not.toBeInTheDocument()
  })

  it('a meal out with no name: No leftovers closes the question; blank leftovers are “Restaurant leftovers”', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.mealPlan = [{ id: 'out1', day: nextDays(1)[0], savedId: null, meal: 'lunch', leftovers: false, restaurant: true, name: null }]
    const { unmount } = renderApp(fake.services, '/')
    const section = await screen.findByRole('region', { name: 'On the menu today' })
    expect(within(section).getByText('Restaurant or takeout')).toBeInTheDocument()
    fireEvent.click(within(section).getByRole('button', { name: 'We’re back: any leftovers?' }))
    fireEvent.click(within(section).getByRole('button', { name: 'No leftovers' }))
    expect(within(section).queryByRole('region', { name: 'Did you bring leftovers home?' })).not.toBeInTheDocument()
    expect(within(section).queryByRole('button', { name: 'We’re back: any leftovers?' })).not.toBeInTheDocument()
    expect(fake.state.items).toHaveLength(1)
    unmount()

    // Another phone (nothing remembered): blank name, in French.
    localStorage.clear()
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(fake.services, '/')
    const fr = await screen.findByRole('region', { name: 'Au menu aujourd’hui' })
    fireEvent.click(within(fr).getByRole('button', { name: 'De retour\u00a0: des restes\u00a0?' }))
    fireEvent.change(within(fr).getByRole('textbox', { name: 'Qu’est-ce que c’est\u00a0?' }), { target: { value: ' ' } })
    fireEvent.click(within(fr).getByRole('button', { name: 'Ajouter 1 portion de restes' }))
    await waitFor(() => expect(fake.state.items.map((i) => i.name)).toContain('Restes du resto'))
  })

  it('no section when nothing is planned today', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/')
    await screen.findByRole('heading', { name: /Welcome/ })
    expect(screen.queryByRole('region', { name: 'On the menu today' })).not.toBeInTheDocument()
  })
})
