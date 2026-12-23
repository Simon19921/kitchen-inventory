import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { todayIso } from './lib/inventory'
import { browserSearchLink, cleanDomain, filterRecipes, missingForList, titleKey } from './lib/recipes'
import { ServiceError } from './services/types'
import { clearMemory } from './lib/memory'
import { newDisliked } from './lib/dislikes'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { openMore } from './test/more'
import { renderApp } from './test/render'

const isoIn = (days: number) => {
  const d = new Date()
  return todayIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days))
}
const food = [
  { id: 'chicken', name: 'Chicken', location: 'fridge' as const, expiresOn: isoIn(1) },
  { id: 'rice', name: 'Rice', location: 'pantry' as const },
  { id: 'broccoli', name: 'Broccoli', location: 'fridge' as const, expiresOn: isoIn(3) },
]

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value })
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}

/** Today at hh:mm, phone time. */
function at(hh: number, mm = 0) {
  const d = new Date()
  d.setHours(hh, mm, 0, 0)
  return d
}

beforeEach(async () => {
  localStorage.clear()
  setOnline(true)
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  vi.useRealTimers()
  setOnline(true)
})

const cards = () => screen.queryAllByRole('article')
const titles = () => cards().map((c) => c.getAttribute('aria-label'))
const minutesOf = (card: HTMLElement) => Number(within(card).getByText(/^\d+ min$/).textContent!.split(' ')[0])

function openRecipes(opts: Parameters<typeof createFakeServices>[0] = {}) {
  const fake = createFakeServices({ signedIn: true, household: true, items: food, ...opts })
  renderApp(fake.services, '/recipes')
  return fake
}

describe('recipe helpers', () => {
  it('missing ingredients become list lines marked with the recipe; staples and what you have stay off', () => {
    expect(missingForList(fakeRecipe({ title: 'Soup' }))).toEqual([{ name: 'Leek', quantity: '1', recipeTitle: 'Soup' }])
  })

  it('makes a browser search in the user’s language, with the site when chosen', () => {
    const q = (url: string) => new URL(url).searchParams.get('q')
    expect(q(browserSearchLink(['Poulet', 'Riz'], 'fr-CA', 'supper'))).toBe('poulet riz recette souper')
    expect(q(browserSearchLink(['Chicken'], 'en', 'supper'))).toBe('chicken recipe dinner')
    expect(q(browserSearchLink(['Poulet'], 'fr-CA', 'lunch', 'ricardocuisine.com'))).toBe('site:ricardocuisine.com poulet dîner')
    expect(browserSearchLink(['x'], 'en', null).startsWith('https://www.google.com/search?q=')).toBe(true)
  })

  it('filters by time, difficulty and hidden titles', () => {
    const list = [
      fakeRecipe({ title: 'A', minutes: 15, difficulty: 'easy' }),
      fakeRecipe({ title: 'B', minutes: 40, difficulty: 'hard' }),
      fakeRecipe({ title: 'Pâté chinois', minutes: 20, difficulty: 'medium' }),
    ]
    expect(filterRecipes(list, { time: 20, difficulties: [] }).map((r) => r.title)).toEqual(['A', 'Pâté chinois'])
    expect(filterRecipes(list, { time: 'any', difficulties: ['hard'] }).map((r) => r.title)).toEqual(['B'])
    expect(filterRecipes(list, { time: 'any', difficulties: [] }, new Set([titleKey('PATE CHINOIS!')])).map((r) => r.title)).toEqual(['A', 'B'])
    // At most 1 thing to buy (2026-12-21).
    const two = { ...list[0], title: 'Two to buy', ingredients: [{ name: 'a', quantity: null, status: 'missing' as const, itemId: null }, { name: 'b', quantity: null, status: 'missing' as const, itemId: null }] }
    const one = { ...list[0], title: 'One to buy', ingredients: [{ name: 'a', quantity: null, status: 'missing' as const, itemId: null }, { name: 's', quantity: null, status: 'staple' as const, itemId: null }] }
    expect(filterRecipes([two, one], { time: 'any', difficulties: [], oneToBuy: true }).map((r) => r.title)).toEqual(['One to buy'])
    expect(filterRecipes([two, one], { time: 'any', difficulties: [] })).toHaveLength(2)
  })

  it('cleans a typed site address', () => {
    expect(cleanDomain('https://www.Ricardocuisine.com/fr/recettes')).toBe('ricardocuisine.com')
    expect(cleanDomain(' coupdepouce.com ')).toBe('coupdepouce.com')
    expect(cleanDomain('ricardo')).toBeNull()
    expect(cleanDomain('')).toBeNull()
    expect(cleanDomain('javascript:alert(1)')).toBeNull()
  })
})

describe('Recipes tab', () => {
  it('shows supper suggestions without typing, whatever the time (owner request)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(at(8))
    const fake = openRecipes()
    expect(await screen.findByRole('heading', { name: 'Supper ideas' })).toBeInTheDocument()
    await waitFor(() => expect(cards()).toHaveLength(4))
    expect(fake.state.recipeCalls[0]).toMatchObject({ mode: 'suggest', mealType: 'supper' })
    // Closest to expiry first; each card shows time, difficulty, servings and its source.
    expect(titles()[0]).toBe('Skillet with Chicken')
    const first = cards()[0]
    expect(first).toHaveTextContent('15 min')
    expect(first).toHaveTextContent('Easy')
    expect(first).toHaveTextContent('4 servings')
    expect(first).toHaveTextContent('Suggested by the AI')
    expect(within(first).getByText('Onion (1)')).toBeInTheDocument()
    // The folded filters say what is chosen.
    expect(screen.getByRole('button', { name: /^Filters/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: /^Filters/ })).toHaveTextContent(/^Filters Supper$/)
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    expect(screen.getByRole('radio', { name: 'Supper' })).toHaveAttribute('aria-checked', 'true')
  })

  it('a suggestion is checked against the inventory as it is now: food the AI listed as missing but the household has counts', async () => {
    // Owner report 2026-12-19: "Riz" missing although 10 kg of Riz were in the pantry.
    const fake = createFakeServices({ signedIn: true, household: true, items: [...food, { id: 'riz', name: 'Riz', location: 'pantry' as const }] })
    fake.state.recipeAnswers.push([
      fakeRecipe({
        title: 'Rice bowl',
        ingredients: [
          { name: 'Chicken', quantity: '500 g', status: 'have', itemId: 'chicken' },
          { name: 'Riz', quantity: '250 g', status: 'missing', itemId: null, substitute: { name: 'Riz blanc', itemId: 'riz' } },
          { name: 'Leek', quantity: '1', status: 'missing', itemId: null },
        ],
      }),
    ])
    renderApp(fake.services, '/recipes')
    const card = await screen.findByRole('article', { name: 'Rice bowl' })
    expect(within(card).getByText('Riz (250 g)')).toBeInTheDocument()
    expect(within(card).queryByText(/Riz blanc/)).not.toBeInTheDocument()
    expect(within(card).getByRole('button', { name: /Add 1 to list/ })).toBeInTheDocument()
  })

  it("shows Chef Popote's tip with the chef's picture when the recipe has one (2026-12-21)", async () => {
    openRecipes()
    const tip = await screen.findByText('Cook the onion slowly for more flavour.')
    const row = tip.closest('div')!
    expect(within(row).getByText('Chef Popote’s tip:')).toBeInTheDocument()
    expect(row.querySelector('img')).toHaveAttribute('alt', '')
    expect(screen.getAllByText('Chef Popote’s tip:')).toHaveLength(1)
  })

  it('opens on supper late at night too', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(at(23))
    const late = openRecipes()
    await screen.findByRole('heading', { name: 'Supper ideas' })
    await waitFor(() => expect(late.state.recipeCalls[0]?.mealType).toBe('supper'))
  })

  it('reopening the tab for the same meal uses no new AI request; New ideas does', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/recipes')
    await waitFor(() => expect(cards()).toHaveLength(4))
    expect(fake.state.recipeAiCalls).toBe(1)
    const before = titles()
    cleanup()

    renderApp(fake.services, '/recipes')
    await waitFor(() => expect(cards()).toHaveLength(4))
    expect(fake.state.recipeAiCalls).toBe(1)
    expect(titles()).toEqual(before)
    expect(screen.getByText('Kept from earlier today: no new AI request.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'New ideas' }))
    await waitFor(() => expect(fake.state.recipeAiCalls).toBe(2))
    expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'suggest', refresh: true })
    await waitFor(() => expect(titles()).not.toEqual(before))
  })

  it('pulling down at the top of the page asks for new ideas', async () => {
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    const page = screen.getByRole('heading', { name: 'Recipes' }).closest('div.flex-col')!
    fireEvent.touchStart(page, { touches: [{ clientY: 100 }] })
    fireEvent.touchEnd(page, { changedTouches: [{ clientY: 260 }] })
    await waitFor(() => expect(fake.state.recipeAiCalls).toBe(2))
    expect(fake.state.recipeCalls.at(-1)?.refresh).toBe(true)
  })

  it('one panel open at a time; Choose ingredients keeps its ticks; the other kinds are under More filters', async () => {
    openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    const filters = screen.getByRole('button', { name: /^Filters/ })
    const choose = screen.getByRole('button', { name: 'Choose ingredients' })
    fireEvent.click(choose)
    fireEvent.click(screen.getByRole('checkbox', { name: /Rice/ }))
    fireEvent.click(filters)
    expect(choose).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('checkbox', { name: /Rice/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Cuisine' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'More filters' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Cuisine' })).getByRole('button', { name: 'Thai' }))
    expect(screen.getByRole('button', { name: 'More filters (1)' })).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(choose)
    expect(filters).toHaveAttribute('aria-expanded', 'false')
    expect(filters).toHaveTextContent('Supper · +1')
    expect(screen.getByRole('checkbox', { name: /Rice/ })).toBeChecked()
    // A filter left on: More filters is open when the panel comes back after a restart.
    cleanup()
    openRecipes()
    fireEvent.click(await screen.findByRole('button', { name: /^Filters/ }))
    expect(screen.getByRole('group', { name: 'Cuisine' })).toBeInTheDocument()
  })

  it('the buttons name the chosen idea and ingredients; Clear empties the choice (owner request 2026-12-22)', async () => {
    openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    const ideas = screen.getByRole('button', { name: /^Quick ideas/ })
    const choose = screen.getByRole('button', { name: 'Choose ingredients' })
    expect(ideas).toHaveTextContent(/^Quick ideas$/)
    fireEvent.click(ideas)
    fireEvent.click(screen.getByRole('button', { name: 'Something from the freezer' }))
    expect(await screen.findByRole('button', { name: 'Quick ideas Something from the freezer' })).toBe(ideas)
    fireEvent.click(choose)
    fireEvent.click(screen.getByRole('checkbox', { name: /Rice/ }))
    expect(choose).toHaveTextContent(/^Ingredients Rice$/)
    fireEvent.click(screen.getAllByRole('checkbox', { checked: false })[0])
    expect(choose).toHaveTextContent(/^Ingredients Rice\+1$/)
    fireEvent.click(screen.getByRole('button', { name: 'Clear the chosen items' }))
    expect(choose).toHaveAccessibleName('Choose ingredients')
    expect(screen.queryAllByRole('checkbox', { checked: true })).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Clear the chosen items' })).not.toBeInTheDocument()
  })

  it('a card has one filled button, two under it, and the rest under More', async () => {
    openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    const card = within(cards()[0])
    const filled = card.getAllByRole('button').filter((b) => b.className.split(' ').includes('bg-accent'))
    expect(filled.map((b) => b.textContent)).toEqual(['Cooking mode'])
    expect(card.getByRole('button', { name: 'I made it' })).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Add 1 to list: the missing item' })).toHaveTextContent('Add 1 to list')
    expect(card.queryByRole('button', { name: 'Ask Chef Popote' })).not.toBeInTheDocument()
    expect(card.queryByRole('button', { name: 'Don’t suggest again' })).not.toBeInTheDocument()
    const more = card.getByRole('button', { name: 'More' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'true')
    expect(card.getByRole('button', { name: 'Ask Chef Popote' })).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Don’t suggest again' })).toBeInTheDocument()
  })

  it('a meal type asks for that meal', async () => {
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Dessert' }))
    await screen.findByRole('heading', { name: 'Dessert ideas' })
    expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'suggest', mealType: 'dessert' })
  })

  it('the time filter narrows what is shown, then asks again with the filter when too few are left', async () => {
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Under 45 min' }))
    // 15, 30, 40, 40 minutes: all under 45, no new request.
    expect(cards()).toHaveLength(4)
    fireEvent.click(screen.getByRole('radio', { name: 'Under 20 min' }))
    // Only one left: ask again with at most 20 minutes.
    await waitFor(() => expect(fake.state.recipeCalls.at(-1)).toMatchObject({ maxMinutes: 20 }))
    await waitFor(() => expect(cards().length).toBeGreaterThanOrEqual(2))
    for (const c of cards()) expect(minutesOf(c)).toBeLessThanOrEqual(20)
  })

  it('the difficulty filter only shows matching recipes', async () => {
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Hard' }))
    expect(screen.getByRole('button', { name: 'Hard' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(fake.state.recipeCalls.at(-1)).toMatchObject({ difficulties: ['hard'] }))
    await waitFor(() => expect(cards().length).toBeGreaterThanOrEqual(2))
    for (const c of cards()) expect(c).toHaveTextContent('Hard')
  })

  it('cuisine, main ingredient, kind of dish, equipment and meatless filters narrow, then ask with them (2026-12-21)', async () => {
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    // Each card says its cuisine.
    expect(cards()[0]).toHaveTextContent('Italian')
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('button', { name: 'More filters' }))
    const cuisine = screen.getByRole('group', { name: 'Cuisine' })
    expect(within(cuisine).queryByRole('button', { name: 'Other' })).toBeNull()
    fireEvent.click(within(cuisine).getByRole('button', { name: 'Thai' }))
    // One Thai card is shown: too few, so it asks again with the cuisine.
    await waitFor(() => expect(fake.state.recipeCalls.at(-1)).toMatchObject({ cuisines: ['thai'] }))
    await waitFor(() => expect(cards()).toHaveLength(4))
    for (const c of cards()) expect(c).toHaveTextContent('Thai')
    fireEvent.click(within(screen.getByRole('group', { name: 'Kind of dish' })).getByRole('button', { name: 'Soups' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Cooked in' })).getByRole('button', { name: 'Slow cooker' }))
    fireEvent.click(screen.getByRole('button', { name: 'Meatless' }))
    await waitFor(() => expect(fake.state.recipeCalls.at(-1)).toMatchObject({ cuisines: ['thai'], dishes: ['soup'], methods: ['slow_cooker'], meatless: true }))
    expect(screen.getByRole('button', { name: /^Filters/ })).toHaveAccessibleName('Filters Supper · +4')
    expect(JSON.parse(localStorage.getItem('recipeFilters')!).kinds).toEqual({ cuisines: ['thai'], mains: [], dishes: ['soup'], methods: ['slow_cooker'], meatless: true })
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(within(screen.getByRole('group', { name: 'Cuisine' })).getByRole('button', { name: 'Thai' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Meatless' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('an idea, an occasion or Just suggestions closes the panel: focus on its button, results brought into view', async () => {
    openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    const button = screen.getByRole('button', { name: /^Quick ideas/ })
    const scroll = vi.fn()
    for (const name of [/^Something from the freezer$/, /^Christmas & Réveillon/, /^Just suggestions$/]) {
      fireEvent.click(button)
      // The results heading is above the screen.
      const heading = screen.getAllByRole('heading', { level: 2 })[0]
      heading.getBoundingClientRect = () => ({ top: -300, bottom: -270 }) as DOMRect
      heading.scrollIntoView = scroll
      scroll.mockClear()
      fireEvent.click(screen.getByRole('button', { name }))
      expect(button).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('region', { name: 'Seasons and holidays' })).not.toBeInTheDocument()
      expect(button).toHaveFocus()
      expect(scroll).toHaveBeenCalled()
      await waitFor(() => expect(cards().length).toBeGreaterThan(0))
    }
  })

  it('each kind of filter folds: closed unless something is chosen, its count in the header', async () => {
    openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('button', { name: 'More filters' }))
    const group = (name: string) => screen.getByText(name, { selector: 'summary span' }).closest('details')!
    for (const name of ['Cuisine', 'Main ingredient', 'Kind of dish', 'Cooked in']) expect(group(name).open).toBe(false)
    fireEvent.click(within(group('Cuisine')).getByText('Cuisine'))
    fireEvent.click(screen.getByRole('button', { name: 'Thai' }))
    expect(group('Cuisine (1)').open).toBe(true)
    // Unchoosing it doesn't close the group under the finger.
    fireEvent.click(screen.getByRole('button', { name: 'Thai' }))
    expect(group('Cuisine').open).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Thai' }))
    cleanup()

    openRecipes()
    fireEvent.click(await screen.findByRole('button', { name: /^Filters/ }))
    expect(group('Cuisine (1)').open).toBe(true)
    expect(group('Cooked in').open).toBe(false)
  })

  it('occasions out of season fold under one row, open when one of them is chosen', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 12) })
    openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    const button = screen.getByRole('button', { name: /^Quick ideas/ })
    fireEvent.click(button)
    const others = () => screen.getByText('Other occasions').closest('details')!
    expect(others().open).toBe(false)
    expect(screen.getByRole('button', { name: /^Christmas/ })).toBeVisible()
    expect(within(others()).getByRole('button', { name: 'Halloween', hidden: true })).not.toBeVisible()
    expect(within(others()).queryByRole('button', { name: /in season/, hidden: true })).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Other occasions'))
    fireEvent.click(screen.getByRole('button', { name: 'Halloween' }))
    await screen.findByRole('heading', { name: 'Halloween' })
    fireEvent.click(button)
    expect(others().open).toBe(true)
  })

  it('seasons and holidays: the season first, every holiday offered, kept for the day', async () => {
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    const ideas = () => fireEvent.click(screen.getByRole('button', { name: /^Quick ideas/ }))
    /** A choice closes the panel: opened again, the row is a new one. */
    const pick = (name: RegExp) => {
      if (!screen.queryByRole('region', { name: 'Seasons and holidays' })) ideas()
      fireEvent.click(within(screen.getByRole('region', { name: 'Seasons and holidays' })).getByRole('button', { name }))
    }
    ideas()
    let row = screen.getByRole('region', { name: 'Seasons and holidays' })
    const chips = within(row).getAllByRole('button')
    expect(chips).toHaveLength(10)
    // The season first, marked "in season" (a dot, not a highlight); nothing chosen yet.
    expect(chips[0]).toHaveAccessibleName(/^(Winter|Spring|Summer|Fall) dishes \(in season\)$/)
    for (const c of chips) expect(c).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Just suggestions' })).toHaveAttribute('aria-pressed', 'true')
    pick(/^Christmas & Réveillon/)
    await screen.findByRole('heading', { name: 'Christmas & Réveillon' })
    expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'occasion', occasion: 'christmas', mealType: expect.any(String) })
    await waitFor(() => expect(cards()).toHaveLength(4))
    const calls = fake.state.recipeAiCalls
    pick(/^Barbecue/)
    await screen.findByRole('heading', { name: 'Barbecue' })
    await waitFor(() => expect(cards()).toHaveLength(4))
    pick(/^Christmas & Réveillon/)
    await screen.findByRole('heading', { name: 'Christmas & Réveillon' })
    await screen.findByText(/kept from earlier today/i)
    expect(fake.state.recipeAiCalls).toBe(calls + 1)
    // The chosen one shows as chosen; Just suggestions goes back to the plain ones.
    ideas()
    row = screen.getByRole('region', { name: 'Seasons and holidays' })
    expect(within(row).getByRole('button', { name: /^Christmas & Réveillon/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Just suggestions' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Just suggestions' }))
    await waitFor(() => expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'suggest' }))
    ideas()
    row = screen.getByRole('region', { name: 'Seasons and holidays' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Just suggestions' })).toHaveAttribute('aria-pressed', 'true'))
    expect(within(row).getByRole('button', { name: /^Christmas & Réveillon/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('More suggestions adds different ones under the list; the day’s kept ones stay', async () => {
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    const first = cards().map((c) => c.getAttribute('aria-label') ?? c.textContent)
    fireEvent.click(screen.getByRole('button', { name: 'More suggestions' }))
    await waitFor(() => expect(cards()).toHaveLength(8))
    const asked = fake.state.recipeCalls.at(-1)
    expect(asked).toMatchObject({ mode: 'suggest' })
    expect(asked?.shownTitles).toHaveLength(4)
    expect(cards().slice(0, 4).map((c) => c.getAttribute('aria-label') ?? c.textContent)).toEqual(first)
  })

  it('Clear filters shows only once a filter is set, and puts them back', async () => {
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hard' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('button', { name: 'Hard' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    expect(fake.state.recipeCalls.length).toBeGreaterThan(0)
  })

  it('the filters come back as they were left; Clear filters goes back to supper', async () => {
    openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Dessert' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hard' }))
    await screen.findByRole('heading', { name: 'Dessert ideas' })
    cleanup()

    const again = openRecipes()
    await waitFor(() => expect(again.state.recipeCalls[0]).toMatchObject({ mode: 'suggest', mealType: 'dessert' }))
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    expect(screen.getByRole('radio', { name: 'Dessert' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Hard' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    cleanup()

    const cleared = openRecipes()
    await waitFor(() => expect(cleared.state.recipeCalls[0]).toMatchObject({ mode: 'suggest', mealType: 'supper' }))
  })

  it('No cooking (2026-12-20): asks again with it, shows the leftovers to reheat first, and is remembered', async () => {
    const leftovers = { id: 'chili', name: 'Leftovers: Chili', canonicalName: 'leftovers', category: 'leftovers' as const, quantity: 2, unit: 'portion', location: 'fridge' as const, expiresOn: isoIn(2) }
    const fake = openRecipes({ items: [...food, leftovers] })
    await waitFor(() => expect(cards()).toHaveLength(4))
    expect(screen.queryByRole('region', { name: 'Leftovers to reheat' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('button', { name: 'No cooking' }))
    await waitFor(() => expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'suggest', noCook: true }))
    expect(screen.getByRole('button', { name: /^Filters/ })).toHaveAccessibleName('Filters Supper · +1')
    const reheat = screen.getByRole('region', { name: 'Leftovers to reheat' })
    fireEvent.click(within(reheat).getByRole('button', { expanded: false }))
    expect(within(within(reheat).getByRole('listitem')).getByText('Leftovers: Chili')).toBeInTheDocument()
    expect(within(reheat).getByText(/^Reheat 2 to 3 minutes in the microwave/)).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('recipeFilters')!)).toMatchObject({ noCook: true })
    // The ready-made prompts carry it too.
    fireEvent.click(screen.getByRole('button', { name: /^Quick ideas, seasons and holidays/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Use what expires soon' }))
    await waitFor(() => expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'prompt', promptKey: 'expiring', noCook: true }))
    // The answer has come: it would be shown again without asking (kept while the app is open).
    await waitFor(() => expect(screen.getByRole('button', { name: 'More suggestions' })).toBeEnabled())
    cleanup()
    clearMemory() // The app closed and opened again.

    const again = openRecipes({ items: [...food, leftovers] })
    await waitFor(() => expect(again.state.recipeCalls[0]).toMatchObject({ mode: 'suggest', noCook: true }))
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(again.state.recipeCalls.at(-1)).toMatchObject({ mode: 'suggest', mealType: 'supper' }))
    expect(again.state.recipeCalls.at(-1)!.noCook).toBeUndefined()
    expect(screen.queryByRole('region', { name: 'Leftovers to reheat' })).not.toBeInTheDocument()
  })

  it('the no-cooking idea shows the leftovers to reheat, in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const leftovers = { id: 'soupe', name: 'Restes : Soupe', canonicalName: 'leftovers', category: 'leftovers' as const, quantity: 1, unit: 'portion', location: 'fridge' as const, expiresOn: isoIn(1) }
    openRecipes({ items: [...food, leftovers] })
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: /^Idées rapides/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Repas sans cuisson' }))
    const reheat = await screen.findByRole('region', { name: 'Restes à réchauffer' })
    expect(within(reheat).getByRole('button', { expanded: false })).toHaveTextContent('Restes à réchaufferRestes : Soupe')
    fireEvent.click(within(reheat).getByRole('button', { expanded: false }))
    expect(within(within(reheat).getByRole('listitem')).getByText('Restes : Soupe')).toBeInTheDocument()
    expect(within(reheat).getByText(/^Réchauffez 2 à 3 minutes au micro-ondes/)).toBeInTheDocument()
  })

  it('saved filters that make no sense are ignored', async () => {
    localStorage.setItem('recipeFilters', JSON.stringify({ meal: 'brunch', time: 7, difficulties: ['hard', 'nope'] }))
    const fake = openRecipes()
    await waitFor(() => expect(fake.state.recipeCalls[0]).toMatchObject({ mealType: 'supper' }))
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    expect(screen.getByRole('button', { name: 'Hard' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('each ready-made prompt asks the AI with its key', async () => {
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    for (const [label, key] of [
      ['Use what expires soon', 'expiring'],
      ['Quick meal under 30 min', 'quick'],
      ['Something from the freezer', 'freezer'],
      ['A meal with the leftovers', 'leftovers'],
      ['Meal with no cooking', 'nocook'],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name: /^Quick ideas/ }))
      fireEvent.click(screen.getByRole('button', { name: label }))
      await screen.findByRole('heading', { name: label })
      expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'prompt', promptKey: key })
      await waitFor(() => expect(cards().length).toBeGreaterThan(0))
      if (key === 'quick') for (const c of cards()) expect(minutesOf(c)).toBeLessThanOrEqual(30)
    }
  })

  it('the chat asks for what was typed', async () => {
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.change(screen.getByLabelText('Ask for a recipe'), { target: { value: 'Something with fish' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    await screen.findByRole('heading', { name: 'For “Something with fish”' })
    expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'chat', text: 'Something with fish' })
    await waitFor(() => expect(cards()).toHaveLength(3))
    expect(within(cards()[0]).getByText('Cod fillet (400 g)')).toBeInTheDocument()
  })

  it('“from Ricardo” shows a real source and Google’s search suggestions, and no New ideas', async () => {
    openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.change(screen.getByLabelText('Ask for a recipe'), { target: { value: 'A lunch recipe from Ricardo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    await waitFor(() => expect(cards()).toHaveLength(1))
    const link = within(cards()[0]).getByRole('link', { name: 'Open the recipe on ricardocuisine.com' })
    expect(link).toHaveAttribute('href', expect.stringMatching(/^https:\/\/vertexaisearch\.cloud\.google\.com\//))
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText('Found with Google Search. Shown only to you, and not kept.')).toBeInTheDocument()
    const frame = screen.getByTitle('Google Search suggestions')
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox')
    expect(frame).toHaveAttribute('src', '/search-suggestions/')
    expect(screen.queryByRole('button', { name: 'New ideas' })).not.toBeInTheDocument()
  })

  it('“from Ricardo” with no searches left opens the browser search instead of inventing a recipe', async () => {
    const fake = openRecipes()
    fake.state.webSearchesLeft = 0
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.change(screen.getByLabelText('Ask for a recipe'), { target: { value: 'A lunch recipe from Ricardo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    const open = await screen.findByRole('link', { name: 'Search Ricardo in the browser' })
    expect(open.getAttribute('href')).toContain('https://www.google.com/search?q=site%3Aricardocuisine.com')
    expect(screen.getByText(/web searches for today are used up/)).toBeInTheDocument()
    expect(cards()).toHaveLength(0)
  })

  it('without in-app search (the free tier has none), “from Ricardo” opens the browser search at once', async () => {
    const fake = openRecipes()
    fake.state.canSearch = false
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.change(screen.getByLabelText('Ask for a recipe'), { target: { value: 'A lunch recipe from Ricardo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    expect(await screen.findByText('Recipes from Ricardo open in your browser: the search is ready below.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Search Ricardo in the browser' })).toHaveAttribute('target', '_blank')
    expect(fake.state.webSearchesLeft).toBe(5)
  })

  it('after a search in the browser, the recipe found there comes back by its link', async () => {
    const fake = openRecipes()
    fake.state.canSearch = false
    await waitFor(() => expect(cards()).toHaveLength(4))
    expect(screen.queryByText(/Found one\?/)).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Ask for a recipe'), { target: { value: 'A lunch recipe from Ricardo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    fireEvent.click(await screen.findByRole('link', { name: 'Search Ricardo in the browser' }))
    const found = screen.getByRole('region', { name: /^Found one\? In the browser, tap ⋮ → Share → Kitchen/ })
    const read = within(found).getByRole('button', { name: 'Read the recipe' })
    expect(read).toBeDisabled()
    fireEvent.change(within(found).getByLabelText('Link to the recipe page'), { target: { value: 'https://www.ricardocuisine.com/recettes/1234-pate-chinois' } })
    fireEvent.click(read)
    await screen.findByRole('heading', { name: 'Add a recipe' })
    await waitFor(() => expect(fake.state.linkCalls).toEqual(['https://www.ricardocuisine.com/recettes/1234-pate-chinois']))
  })

  it('Paste the copied link reads the link copied in the browser in one tap', async () => {
    let copied = 'Pâté chinois https://www.ricardocuisine.com/recettes/1234-pate-chinois'
    const readText = vi.fn(async () => copied)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText } })
    try {
      const fake = openRecipes()
      await waitFor(() => expect(cards()).toHaveLength(4))
      fireEvent.click(screen.getByRole('button', { name: 'Choose ingredients' }))
      fireEvent.click(screen.getByRole('checkbox', { name: /Chicken/ }))
      fireEvent.click(screen.getByRole('link', { name: 'Search the web' }))
      const found = screen.getByRole('region', { name: /Found one\?/ })
      copied = 'nothing useful'
      fireEvent.click(within(found).getByRole('button', { name: 'Paste the copied link' }))
      expect(await within(found).findByRole('alert')).toHaveTextContent('No link was copied.')
      copied = 'Pâté chinois https://www.ricardocuisine.com/recettes/1234-pate-chinois'
      fireEvent.click(within(found).getByRole('button', { name: 'Paste the copied link' }))
      await screen.findByRole('heading', { name: 'Add a recipe' })
      await waitFor(() => expect(fake.state.linkCalls).toEqual(['https://www.ricardocuisine.com/recettes/1234-pate-chinois']))
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('Paste the copied link says so when the phone refuses, and is hidden where it can’t work', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => Promise.reject(new Error('denied')) } })
    try {
      renderApp(createFakeServices({ signedIn: true, household: true }).services, '/recipes/link')
      fireEvent.click(await screen.findByRole('button', { name: 'Paste the copied link' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('wasn’t allowed')
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
    cleanup()
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/recipes/link')
    await screen.findByRole('heading', { name: 'Add a recipe' })
    expect(screen.queryByRole('button', { name: 'Paste the copied link' })).not.toBeInTheDocument()
  })

  it('in the Android app, Paste the copied link asks the app for the clipboard with its key', async () => {
    const readClipboard = vi.fn((key: string) => (key === 'k1' ? 'https://www.ricardocuisine.com/recettes/1234-pate-chinois' : ''))
    const app = window as { KitchenAndroid?: unknown; KitchenAndroidKey?: string }
    app.KitchenAndroid = { readClipboard }
    app.KitchenAndroidKey = 'k1'
    try {
      const fake = createFakeServices({ signedIn: true, household: true })
      renderApp(fake.services, '/recipes/link')
      fireEvent.click(await screen.findByRole('button', { name: 'Paste the copied link' }))
      await waitFor(() => expect(fake.state.linkCalls).toEqual(['https://www.ricardocuisine.com/recettes/1234-pate-chinois']))
      expect(readClipboard).toHaveBeenCalledWith('k1')
    } finally {
      delete app.KitchenAndroid
      delete app.KitchenAndroidKey
    }
  })

  it('the offer to bring a recipe back also follows Search the web, and closes', async () => {
    openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: 'Choose ingredients' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Chicken/ }))
    fireEvent.click(screen.getByRole('link', { name: 'Search the web' }))
    const found = screen.getByRole('region', { name: /Found one\?/ })
    fireEvent.click(within(found).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('region', { name: /Found one\?/ })).not.toBeInTheDocument()
  })

  it('a hidden recipe disappears, can be undone, and is not suggested again', async () => {
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    openMore(cards()[1])
    fireEvent.click(within(cards()[1]).getByRole('button', { name: 'Don’t suggest again' }))
    expect(await screen.findByText('“Soup with Broccoli” won’t be suggested again.')).toBeInTheDocument()
    expect(titles()).not.toContain('Soup with Broccoli')
    expect(fake.state.hiddenRecipes.map((h) => h.title)).toEqual(['Soup with Broccoli'])

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(titles()).toContain('Soup with Broccoli'))
    expect(fake.state.hiddenRecipes).toHaveLength(0)

    openMore(cards()[1])
    fireEvent.click(within(cards()[1]).getByRole('button', { name: 'Don’t suggest again' }))
    await screen.findByText('“Soup with Broccoli” won’t be suggested again.')
    fireEvent.click(screen.getByRole('button', { name: 'New ideas' }))
    await waitFor(() => expect(fake.state.recipeAiCalls).toBe(2))
    await waitFor(() => expect(cards().length).toBeGreaterThan(0))
    expect(titles().map((x) => titleKey(x!))).not.toContain('soup with broccoli')
  })

  it('adds the missing ingredients to the shopping list', async () => {
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(within(cards()[0]).getByRole('button', { name: 'Add 1 to list: the missing item' }))
    expect(await within(cards()[0]).findByText('Added to the shopping list.')).toBeInTheDocument()
    expect(fake.state.shoppingItems).toMatchObject([{ name: 'Onion', quantity: '1', recipeTitle: 'Skillet with Chicken', checked: false }])
  })

  it('Choose ingredients opens a browser search with those items and the site, or asks the AI', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(at(18))
    const fake = openRecipes()
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: 'Choose ingredients' }))
    const items = screen.getByRole('group', { name: 'Food, expiring soon first' })
    // Closest to expiry first.
    expect(within(items).getAllByRole('checkbox').map((c) => c.closest('label')?.textContent)).toEqual([
      expect.stringContaining('Chicken'),
      expect.stringContaining('Broccoli'),
      expect.stringContaining('Rice'),
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Search the web' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Tick at least one item.')

    fireEvent.click(within(items).getByRole('checkbox', { name: /Chicken/ }))
    fireEvent.click(within(items).getByRole('checkbox', { name: /Broccoli/ }))
    expect(screen.getByText('2 items chosen')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Site (optional)'), { target: { value: 'ricardocuisine.com' } })
    const search = screen.getByRole('link', { name: 'Search the web' })
    expect(new URL(search.getAttribute('href')!).searchParams.get('q')).toBe('site:ricardocuisine.com chicken broccoli dinner')
    expect(search).toHaveAttribute('target', '_blank')

    fireEvent.change(screen.getByLabelText('Site (optional)'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Suggest with the AI' }))
    await screen.findByRole('heading', { name: 'With the ingredients you chose' })
    expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'ingredients', itemIds: ['chicken', 'broccoli'], mealType: 'supper' })
    await waitFor(() => expect(cards()).toHaveLength(3))
    expect(within(cards()[0]).getByText('Chicken (1)')).toBeInTheDocument()
    expect(within(cards()[0]).getByText('Broccoli (1)')).toBeInTheDocument()
  })

  it('Choose ingredients has a search box for a long inventory; picked food stays picked while searching', async () => {
    const many = [...food, ...['Pâté chinois', 'Carrots', 'Pears', 'Potatoes', 'Pasta', 'Peas', 'Pickles', 'Pesto'].map((name, i) => ({ id: `x${i}`, name, location: 'pantry' as const }))]
    openRecipes({ items: many })
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: 'Choose ingredients' }))
    const items = screen.getByRole('group', { name: 'Food, expiring soon first' })
    expect(within(items).getAllByRole('checkbox')).toHaveLength(8)
    const search = screen.getByRole('searchbox', { name: 'Find a food' })
    fireEvent.change(search, { target: { value: 'pate' } })
    expect(within(items).getAllByRole('checkbox').map((c) => c.closest('label')?.textContent)).toEqual([expect.stringContaining('Pâté chinois')])
    fireEvent.click(within(items).getByRole('checkbox', { name: /Pâté chinois/ }))
    fireEvent.change(search, { target: { value: 'zzz' } })
    expect(screen.getByText('No food matches. Picked ones stay picked.')).toBeInTheDocument()
    expect(screen.getByText('1 item chosen')).toBeInTheDocument()
    fireEvent.change(search, { target: { value: '' } })
    expect(within(items).getAllByRole('checkbox')).toHaveLength(8)
  })

  it('says when the recipe limit is reached and offers to try again', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    fake.state.recipeAnswers.push(new ServiceError('household_limit'))
    renderApp(fake.services, '/recipes')
    expect(await screen.findByRole('alert')).toHaveTextContent('used today’s recipe requests')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(cards()).toHaveLength(4))
  })

  it('an empty inventory points to the inventory and asks nothing', async () => {
    const fake = openRecipes({ items: [] })
    expect(await screen.findByText(/Add some food to your inventory first/)).toBeInTheDocument()
    expect(fake.state.recipeCalls).toHaveLength(0)
  })

  it('works in Québec French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(at(12))
    const fake = openRecipes()
    expect(await screen.findByRole('heading', { name: 'Idées de souper' })).toBeInTheDocument()
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: /^Filtres/ }))
    expect(screen.getByRole('radio', { name: 'Souper' })).toBeInTheDocument()
    expect(within(cards()[0]).getByRole('button', { name: 'Ajouter 1 à la liste\u00a0: l’ingrédient manquant' })).toBeInTheDocument()
    expect(fake.state.recipeCalls[0]).toMatchObject({ mode: 'suggest', mealType: 'supper' })
  })
})

describe('Shopping list', () => {
  it('adds, ticks and removes items, and shows changes from the other phone', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/list')
    expect(await screen.findByText('Your shopping list is empty.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Add an item'), { target: { value: 'Milk' } })
    fireEvent.change(screen.getAllByLabelText('Amount')[0], { target: { value: '2 L' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    const list = await screen.findByRole('list', { name: 'Dairy and eggs' })
    expect(within(list).getByText('Milk')).toBeInTheDocument()
    expect(screen.getByText('1 item to buy')).toBeInTheDocument()
    expect(fake.state.shoppingItems).toMatchObject([{ name: 'Milk', quantity: '2 L' }])

    act(() =>
      fake.remoteShoppingChange({
        type: 'upsert',
        item: { id: 'r1', name: 'Eggs', quantity: null, recipeTitle: 'Omelette', checked: false, createdAt: new Date().toISOString() },
      }),
    )
    expect(await within(list).findByText('Eggs')).toBeInTheDocument()
    expect(within(list).getByText('For Omelette')).toBeInTheDocument()
    expect(screen.getByText('2 items to buy')).toBeInTheDocument()

    fireEvent.click(within(list).getByRole('checkbox', { name: /Milk/ }))
    await waitFor(() => expect(fake.state.shoppingItems.find((i) => i.name === 'Milk')?.checked).toBe(true))
    expect(screen.getByText('1 item to buy')).toBeInTheDocument()
    // Ticked: it leaves its aisle for the cart, closed while something is left to buy.
    expect(within(list).queryByText('Milk')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'In the cart (1)' }))
    expect(screen.getByRole('checkbox', { name: /Milk/ })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Remove 1 checked item' }))
    await waitFor(() => expect(screen.queryByText('Milk')).not.toBeInTheDocument())

    fireEvent.click(within(list).getByRole('button', { name: 'Change Eggs on the list' }))
    fireEvent.click(within(list).getByRole('button', { name: 'Remove Eggs' }))
    expect(await screen.findByText('Your shopping list is empty.')).toBeInTheDocument()
    expect(fake.state.shoppingItems).toHaveLength(0)
  })

  it('Undo brings back all the checked items removed at once, still checked (2026-12-22)', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const line = (id: string, name: string, quantity: string | null, checked: boolean) => ({ id, name, quantity, recipeTitle: null, checked, createdAt: `2026-12-18T10:00:0${id}Z` })
    fake.state.shoppingItems = [line('1', 'Milk', '2 L', true), line('2', 'Eggs', null, true), line('3', 'Leek', null, false)]
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('button', { name: 'In the cart (2)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove 2 checked items' }))
    expect(await screen.findByText('2 items removed.')).toBeInTheDocument()
    expect(fake.state.shoppingItems.map((i) => i.name)).toEqual(['Leek'])
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() =>
      expect(fake.state.shoppingItems.map((i) => [i.name, i.quantity, i.checked]).sort()).toEqual([['Eggs', null, true], ['Leek', null, false], ['Milk', '2 L', true]]),
    )
  })

  it('says a food is already on the list instead of adding it twice; another amount is another line', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = [{ id: '1', name: 'Milk', quantity: '2 L', recipeTitle: null, checked: false, createdAt: '2026-12-18T10:00:00Z' }]
    renderApp(fake.services, '/list')
    await screen.findByRole('list', { name: 'Dairy and eggs' })
    const add = (name: string, amount: string) => {
      fireEvent.change(screen.getByLabelText('Add an item'), { target: { value: name } })
      fireEvent.change(screen.getAllByLabelText('Amount')[0], { target: { value: amount } })
      fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    }
    add('milk', '')
    expect(await screen.findByText('Already on the list: Milk (2 L).')).toBeInTheDocument()
    expect(screen.getByLabelText('Add an item')).toHaveValue('')
    expect(fake.state.shoppingItems).toHaveLength(1)
    add('Milk', '4 L')
    await waitFor(() => expect(fake.state.shoppingItems).toHaveLength(2))
    expect(screen.queryByText(/^Already on the list/)).toBeNull()
  })

  it('groups the list by store aisle, what is left to buy first, in French too', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const at = (n: number) => new Date(Date.UTC(2026, 11, 18, 10, n)).toISOString()
    const line = (id: string, name: string, n: number, checked = false) => ({ id, name, quantity: null, recipeTitle: null, checked, createdAt: at(n) })
    fake.state.shoppingItems = [line('a', 'Lait 2 %', 1, true), line('b', 'Frozen peas', 2), line('c', 'Carrots', 3), line('d', 'Cheddar', 4), line('e', 'Mystery box', 5)]
    renderApp(fake.services, '/list')
    await screen.findByRole('heading', { name: 'Dairy and eggs' })
    expect([...document.querySelectorAll('main h2[id^="aisle-"]')].map((h) => h.textContent)).toEqual(['Fruits and vegetables', 'Dairy and eggs', 'Frozen', 'Other'])
    const dairy = screen.getByRole('list', { name: 'Dairy and eggs' })
    expect(within(dairy).getAllByRole('checkbox').map((c) => c.closest('label')!.textContent)).toEqual(['Cheddar'])
    // What is ticked waits in the cart, below the aisles.
    fireEvent.click(screen.getByRole('button', { name: 'In the cart (1)' }))
    expect(within(screen.getByRole('list', { name: 'In the cart' })).getByRole('checkbox', { name: /Lait 2 %/ })).toBeChecked()
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByRole('heading', { name: 'Produits laitiers et œufs' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Surgelés' })).toBeInTheDocument()
    await act(() => i18n.changeLanguage('en'))
  })

  it('an item removed on the other phone while it is ticked here goes away, without an error', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = [{ id: 'm', name: 'Milk', quantity: null, recipeTitle: null, checked: false, createdAt: new Date().toISOString() }]
    renderApp(fake.services, '/list')
    const box = await screen.findByRole('checkbox', { name: /Milk/ })
    fake.state.shoppingItems = [] // removed on the other phone; its live change hasn't arrived yet
    fireEvent.click(box)
    expect(await screen.findByText('Your shopping list is empty.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('a tick the server refuses is undone, with the reason', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = [{ id: 'm', name: 'Milk', quantity: null, recipeTitle: null, checked: false, createdAt: new Date().toISOString() }]
    fake.services.shopping.update = async () => {
      throw new ServiceError('network')
    }
    renderApp(fake.services, '/list')
    const box = await screen.findByRole('checkbox', { name: /Milk/ })
    fireEvent.click(box)
    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('errors.network'))
    expect(screen.getByRole('checkbox', { name: /Milk/ })).not.toBeChecked()
    expect(screen.getByText('1 item to buy')).toBeInTheDocument()
  })

  it('is read-only offline, from what was last loaded', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = [{ id: 'a', name: 'Bread', quantity: null, recipeTitle: null, checked: false, createdAt: new Date().toISOString() }]
    renderApp(fake.services, '/list')
    await screen.findByText('Bread')
    setOnline(false)
    expect(await screen.findByText('No connection: the list can’t be changed right now.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Bread/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Change Bread on the list' })).toBeDisabled()
    expect(screen.getByLabelText('Add an item')).toBeDisabled()
  })
})

describe('More: recipe sites and hidden recipes', () => {
  it('lists, adds and removes the household’s recipe sites', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/food')
    const sites = await screen.findByRole('list', { name: 'Recipe sites' })
    expect(within(sites).getByText('Ricardo')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Name', { selector: '#site-name' }), { target: { value: 'Coup de Pouce' } })
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'coup de pouce' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add site' }))
    expect(await screen.findByText('Enter a site address, like ricardocuisine.com.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'https://www.CoupDePouce.com/recettes/' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add site' }))
    expect(await within(sites).findByText('coupdepouce.com')).toBeInTheDocument()
    expect(fake.state.sites.map((s) => s.domain)).toContain('coupdepouce.com')

    fireEvent.change(screen.getByLabelText('Name', { selector: '#site-name' }), { target: { value: 'Ricardo again' } })
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'ricardocuisine.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add site' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/already/i)

    fireEvent.click(within(sites).getByRole('button', { name: 'Remove Ricardo' }))
    await waitFor(() => expect(within(sites).queryByText('Ricardo')).not.toBeInTheDocument())
    expect(fake.state.sites.map((s) => s.name)).not.toContain('Ricardo')
  })

  it('foods we don’t like: add several at once, never twice, remove one; the suggestions are made again', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const { unmount } = renderApp(fake.services, '/more/food')
    const input = await screen.findByLabelText('Add a food')
    const add = screen.getAllByRole('button', { name: 'Add' })[0]
    expect(add).toBeDisabled()
    fireEvent.change(input, { target: { value: 'Mushrooms, olives,  , mushrooms' } })
    await waitFor(() => expect(add).toBeEnabled())
    fireEvent.click(add)
    const list = await screen.findByRole('list', { name: 'Foods we don’t like' })
    expect(within(list).getAllByRole('listitem').map((x) => x.textContent)).toEqual(['Mushrooms', 'olives'])
    fireEvent.change(input, { target: { value: 'OLIVES' } })
    fireEvent.click(add)
    await waitFor(() => expect(input).toHaveValue(''))
    expect(fake.state.disliked).toHaveLength(2)
    fireEvent.click(within(list).getByRole('button', { name: 'Remove olives' }))
    await waitFor(() => expect(fake.state.disliked.map((d) => d.name)).toEqual(['Mushrooms']))
    unmount()
  })

  it('foods we don’t like: a full list says so, a failed save keeps what was typed', async () => {
    expect(newDisliked('a; b, c', Array.from({ length: 39 }, (_, i) => ({ name: `Food ${i}` })))).toEqual(['a'])
    const fake = createFakeServices({ signedIn: true, household: true })
    vi.spyOn(fake.services.recipes, 'addDisliked').mockRejectedValueOnce(new ServiceError('network'))
    renderApp(fake.services, '/more/food')
    const input = await screen.findByLabelText('Add a food')
    fireEvent.change(input, { target: { value: 'Peas' } })
    // Off until the list has loaded: a click before that does nothing.
    const add = screen.getAllByRole('button', { name: 'Add' })[0]
    await waitFor(() => expect(add).toBeEnabled())
    fireEvent.click(add)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(input).toHaveValue('Peas')
  })

  it('lists hidden recipes and can suggest one again', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.hiddenRecipes = [{ id: 'h1', title: 'Liver and onions', createdAt: new Date().toISOString() }]
    renderApp(fake.services, '/more/food')
    const hidden = await screen.findByRole('list', { name: 'Hidden recipes' })
    fireEvent.click(within(hidden).getByRole('button', { name: 'Suggest again: “Liver and onions”' }))
    expect(await screen.findByText('No hidden recipes.')).toBeInTheDocument()
    expect(fake.state.hiddenRecipes).toHaveLength(0)
  })
})
