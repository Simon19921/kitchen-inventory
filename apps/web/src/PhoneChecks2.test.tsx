// What docs/PHONE-TESTS.md asks the owner to check by hand (R, W, L, $ and D) that a machine can
// check and no other test did. Each block is named after the check's number.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import viteConfig from '../vite.config.ts?raw'
import i18n from './i18n'
import { todayIso } from './lib/inventory'
import { saveCity } from './lib/grocerypulse'
import { setManualPrice } from './lib/prices'
import { dayLabel, nextDays } from './lib/week'
import type { SavedRecipe, ShoppingItem } from './services/types'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { openMore } from './test/more'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'wakeLock')
  Reflect.deleteProperty(navigator, 'vibrate')
})

const signedIn = (o: Parameters<typeof createFakeServices>[0] = {}) => createFakeServices({ signedIn: true, household: true, ...o })
const isoIn = (days: number) => {
  const d = new Date()
  return todayIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days))
}
const food = [{ id: 'chicken', name: 'Chicken', location: 'fridge' as const, expiresOn: isoIn(2) }]
const have = { name: 'Chicken', quantity: '500 g', status: 'have' as const, itemId: 'chicken' }
const missing = (name: string, quantity: string | null = null) => ({ name, quantity, status: 'missing' as const, itemId: null })
const saved = (title: string, p: Partial<SavedRecipe['recipe']> = {}, more: Partial<SavedRecipe> = {}): SavedRecipe => ({
  id: `s-${title}`,
  recipe: fakeRecipe({ title, ingredients: [have], ...p }),
  starred: false,
  createdAt: '2026-12-01T00:00:00Z',
  ...more,
})
const line = (id: string, name: string, checked = false): ShoppingItem => ({ id, name, quantity: null, recipeTitle: null, checked, createdAt: `2026-12-18T00:00:0${id}Z` })
const cards = () => screen.queryAllByRole('article')

async function openSaved(title: string) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${title}`) }))
  return screen.getByRole('article', { name: title })
}
async function editSaved(title: string) {
  const card = await openSaved(title)
  openMore(card)
  fireEvent.click(within(card).getByRole('link', { name: 'Edit the recipe' }))
  await screen.findByRole('heading', { name: 'Edit the recipe' })
}

describe('R1: filters together', () => {
  it('Under 20 min, Easy, Starter and No cooking narrow what is shown, and stay after leaving the tab', async () => {
    const fake = signedIn({ items: food })
    renderApp(fake.services, '/recipes')
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Under 20 min' }))
    fireEvent.click(screen.getByRole('button', { name: 'Easy' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Starter' }))
    fireEvent.click(screen.getByRole('button', { name: 'No cooking' }))
    await screen.findByRole('heading', { name: 'Starter ideas' })
    await waitFor(() => expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mealType: 'starter', maxMinutes: 20, difficulties: ['easy'], noCook: true }))
    await waitFor(() => expect(cards().length).toBeGreaterThan(0))
    for (const c of cards()) {
      expect(Number(within(c).getByText(/^\d+ min$/).textContent!.split(' ')[0])).toBeLessThanOrEqual(20)
      expect(c).toHaveTextContent('Easy')
    }
    // Another tab, then back.
    fireEvent.click(screen.getByRole('link', { name: 'List' }))
    fireEvent.click(screen.getByRole('link', { name: 'Recipes' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Filters/ }))
    expect(screen.getByRole('radio', { name: 'Under 20 min' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Starter' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Easy' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'No cooking' })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('R2: a holiday and the chat in French', () => {
  it('Valentine’s Day asks for the meal the filter is on (desserts only with Dessert chosen)', async () => {
    const fake = signedIn({ items: food })
    renderApp(fake.services, '/recipes')
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: /^Quick ideas, seasons and holidays/ }))
    const valentine = () => screen.getByRole('button', { name: /^Valentine/ })
    fireEvent.click(valentine())
    await waitFor(() => expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'occasion', occasion: 'valentine', mealType: 'supper' }))
    // The choice closed the panel; its button names the choice once the answer is in.
    fireEvent.click(screen.getByRole('button', { name: /^Quick ideas/ }))
    await waitFor(() => expect(valentine()).toHaveAttribute('aria-pressed', 'true'))

    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Dessert' }))
    await screen.findByRole('heading', { name: 'Dessert ideas' })
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: /^Quick ideas, seasons and holidays/ }))
    fireEvent.click(valentine())
    await waitFor(() => expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'occasion', occasion: 'valentine', mealType: 'dessert' }))
  })

  it('a question typed in French is sent as French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = signedIn({ items: food })
    const suggest = vi.spyOn(fake.services.recipes, 'suggest')
    renderApp(fake.services, '/recipes')
    await waitFor(() => expect(cards()).toHaveLength(4))
    fireEvent.change(screen.getByLabelText(i18n.t('recipes.askLabel')), { target: { value: 'Quelque chose avec du poisson' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('recipes.ask') }))
    await waitFor(() => expect(suggest.mock.calls.at(-1)?.[1]).toMatchObject({ mode: 'chat', text: 'Quelque chose avec du poisson' }))
    expect(suggest.mock.calls.at(-1)?.[2]).toBe('fr-CA')
  })
})

describe('R3: Share → Kitchen', () => {
  it('the installed app’s share target opens the screen that reads the shared page', async () => {
    // The manifest entry Android uses, as written in vite.config.ts.
    const target = /share_target: \{ action: '([^']+)', method: 'GET', params: \{ title: '(\w+)', text: '(\w+)', url: '(\w+)' \}/.exec(viteConfig)
    expect(target).not.toBeNull()
    const [, action, title, text, url] = target!
    const fake = signedIn({ items: food })
    const page = 'https://www.ricardocuisine.com/recettes/5678-pate-chinois'
    renderApp(fake.services, `${action}?${new URLSearchParams({ [title]: 'Pâté chinois', [text]: 'Pâté chinois', [url]: page })}`)
    expect(await screen.findByRole('article', { name: 'Pate chinois' })).toBeInTheDocument()
    expect(fake.state.linkCalls).toEqual([page])
  })
})

/** A saved soup with a 20 minute step, opened in cooking mode with its timer started. */
async function startTimer() {
  const fake = signedIn({ items: food })
  fake.state.savedRecipes = [saved('Soup', { steps: ['Simmer 20 minutes.'] })]
  renderApp(fake.services, '/recipes/saved')
  const row = await vi.waitFor(() => screen.getByRole('button', { name: /^Soup/ }))
  fireEvent.click(row)
  fireEvent.click(screen.getByRole('button', { name: 'Cooking mode' }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Start a 20 min timer' }))
  return within(within(screen.getByRole('dialog')).getByRole('region', { name: 'Timers' }))
}
const closeAndForget = (timers: ReturnType<typeof within>) => fireEvent.click(timers.getByRole('button', { name: /^Remove the 20 min timer/ }))

describe('R5: the timer after the phone was locked, and its beep', () => {
  it('shows the right time when the clock moved while nothing ran', async () => {
    vi.useFakeTimers()
    const timers = await startTimer()
    // Locked: the time passes but no timer fires, then one tick on unlocking.
    vi.setSystemTime(Date.now() + 5 * 60_000)
    act(() => vi.advanceTimersByTime(250))
    expect(timers.getByText('15:00')).toBeInTheDocument()
    closeAndForget(timers)
  })

  it('beeps three times and vibrates at the end', async () => {
    vi.useFakeTimers()
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    const beeps = vi.fn()
    vi.stubGlobal('AudioContext', class {
      currentTime = 0
      destination = {}
      close = async () => {}
      createOscillator = () => ({ frequency: { value: 0 }, connect: (to: object) => to, start: beeps, stop: () => {} })
      createGain = () => ({ gain: { value: 0 }, connect: (to: object) => to })
    })
    const timers = await startTimer()
    expect(beeps).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(20 * 60_000 + 500))
    expect(beeps).toHaveBeenCalledTimes(3)
    expect(vibrate).toHaveBeenCalledTimes(1)
    closeAndForget(timers)
  })
})

describe('R15: the screen stays on outside cooking mode', () => {
  it('a running timer keeps a screen lock on another screen, and lets go when removed', async () => {
    vi.useFakeTimers()
    let held = 0
    const request = vi.fn(async () => {
      held++
      return { release: async () => void held-- }
    })
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    await startTimer()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Close/ }))
    fireEvent.click(screen.getByRole('link', { name: 'List' }))
    const bar = await vi.waitFor(() => screen.getByRole('region', { name: 'Timers' }))
    await vi.waitFor(() => expect(held).toBe(1))
    closeAndForget(within(bar))
    await vi.waitFor(() => expect(held).toBe(0))
  })
})

describe('R6: fixing an amount, and a favorite just made', () => {
  it('an amount typed over the proposed one is what the inventory gets', async () => {
    const fake = signedIn({ items: [{ id: 'chicken', name: 'Chicken', quantity: 1, unit: 'kg', location: 'fridge' }] })
    fake.state.savedRecipes = [saved('Roast')]
    renderApp(fake.services, '/recipes/saved')
    const card = await openSaved('Roast')
    fireEvent.click(within(card).getByRole('button', { name: 'I made it' }))
    fireEvent.change(within(card).getByLabelText('Left (kg)'), { target: { value: '0.2' } })
    fireEvent.click(within(card).getByRole('button', { name: 'Update the inventory' }))
    await waitFor(() => expect(fake.state.items[0].quantity).toBe(0.2))
  })

  it('the one made today is listed below the other ready favorite', async () => {
    const fake = signedIn({ items: food })
    for (const justMade of ['Roast', 'Stew']) {
      fake.state.savedRecipes = ['Roast', 'Stew'].map((t) => saved(t, {}, { starred: true, lastCookedAt: t === justMade ? new Date().toISOString() : null }))
      renderApp(fake.services, '/recipes/saved')
      await screen.findByText('Last made today')
      const favorites = screen.getByRole('region', { name: 'Your favorites' })
      const rows = within(favorites).getAllByRole('button').map((b) => b.textContent)
      expect(rows[1]).toMatch(new RegExp(`^${justMade}.*Last made today`))
      cleanup()
      localStorage.clear() // Nothing kept on the phone for the next round.
    }
  })
})

describe('R8: a changed meal shows under its filter', () => {
  it('a supper changed to lunch with a note is found under Lunch', async () => {
    const fake = signedIn({ items: food })
    fake.state.savedRecipes = [saved('Old soup'), saved('Chili')]
    renderApp(fake.services, '/recipes/saved')
    await editSaved('Old soup')
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Meal' })).getByRole('radio', { name: 'Lunch' }))
    fireEvent.change(screen.getByLabelText('Your note'), { target: { value: 'less salt' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    fireEvent.change(await screen.findByRole('combobox', { name: 'Meal' }), { target: { value: 'lunch' } })
    expect(screen.queryByRole('button', { name: /^Chili/ })).not.toBeInTheDocument()
    const card = await openSaved('Old soup')
    expect(within(card).getByText('Your note:').parentElement).toHaveTextContent('Your note: less salt')
  })
})

describe('R10: translating the saved names', () => {
  it('a line of the shopping list is renamed too', async () => {
    const fake = signedIn()
    fake.state.shoppingItems = [line('1', 'Lait')]
    renderApp(fake.services, '/more/food')
    fireEvent.click(within(await screen.findByRole('radiogroup', { name: 'Language of food names' })).getByRole('radio', { name: 'English' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Translate names' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Rename 1 name' }))
    await waitFor(() => expect(fake.state.shoppingItems.map((l) => l.name)).toEqual(['Milk']))
  })
})

describe('R12: read aloud in French, and At most 1 to buy', () => {
  it('a step is read with a French voice', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const spoken: string[] = []
    vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; constructor(public text: string) {} })
    vi.stubGlobal('speechSynthesis', { speak: (u: { lang: string }) => spoken.push(u.lang), cancel: () => {} })
    const fake = signedIn({ items: food })
    fake.state.savedRecipes = [saved('Soupe', { steps: ['Mijoter.'] })]
    renderApp(fake.services, '/recipes/saved')
    const card = await openSaved('Soupe')
    fireEvent.click(within(card).getByRole('button', { name: i18n.t('cooking.open') }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: i18n.t('cooking.readAloudStep', { n: 1 }) }))
    expect(spoken).toEqual(['fr-CA'])
  })

  it('the filter keeps only recipes with 0 or 1 thing to buy', async () => {
    const fake = signedIn({ items: food })
    fake.state.recipeAnswers = [[
      fakeRecipe({ title: 'Ready', ingredients: [have] }),
      fakeRecipe({ title: 'One', ingredients: [have, missing('Leek')] }),
      fakeRecipe({ title: 'Two', ingredients: [have, missing('Leek'), missing('Lime')] }),
    ]]
    renderApp(fake.services, '/recipes')
    await waitFor(() => expect(cards()).toHaveLength(3))
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('button', { name: /^At most 1 to buy/ }))
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Two' })).not.toBeInTheDocument())
    expect(screen.getByRole('article', { name: 'Ready' })).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'One' })).toBeInTheDocument()
  })
})

describe('R19: which meat, cheese or pasta', () => {
  it('a meat renamed to just “Meat” in the editor is asked for on the card', async () => {
    const fake = signedIn({ items: [{ id: 'b', name: 'Ground beef', category: 'meat' }] })
    fake.state.savedRecipes = [saved('Tacos', { ingredients: [missing('Ground pork', '500 g')] })]
    renderApp(fake.services, '/recipes/saved')
    await editSaved('Tacos')
    fireEvent.change(screen.getByLabelText('Ingredient 1'), { target: { value: 'Meat' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    await openSaved('Tacos')
    const ask = await screen.findByRole('region', { name: 'Which meat will you use?' })
    expect(within(ask).getByRole('button', { name: 'Ground beef' })).toBeInTheDocument()
  })

  it.each([
    ['Cheese', 'Which cheese will you use?', 'Cheddar', 'dairy'],
    ['Pasta', 'Which pasta will you use?', 'Penne', 'grains'],
  ] as const)('%s waits on one small line until it is tapped', async (name, question, item, category) => {
    const fake = signedIn({ items: [{ id: 'x', name: item, category }] })
    fake.state.savedRecipes = [saved('Bake', { ingredients: [missing(name, '200 g')] })]
    renderApp(fake.services, '/recipes/saved')
    await openSaved('Bake')
    const folded = await screen.findByRole('button', { name: question })
    expect(screen.queryByRole('button', { name: item })).not.toBeInTheDocument()
    fireEvent.click(folded)
    expect(screen.getByRole('button', { name: item })).toBeInTheDocument()
  })
})

describe('R20: a pork step typed at 145 °F', () => {
  it('the card and cooking mode say Health Canada recommends 71 °C (160 °F)', async () => {
    const fake = signedIn()
    fake.state.savedRecipes = [saved('Chops', { ingredients: [missing('Pork chops', '4')], steps: ['Fry.'] })]
    renderApp(fake.services, '/recipes/saved')
    await editSaved('Chops')
    fireEvent.click(screen.getByRole('button', { name: 'Add a step' }))
    fireEvent.change(screen.getByLabelText('Step 2'), { target: { value: 'Cook the pork to an internal temperature of 145 °F' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    const card = await openSaved('Chops')
    const note = /Health Canada recommends 71 °C \(160 °F\)/
    expect(within(card).getByText(note)).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
    expect(within(screen.getByRole('dialog')).getByText(note)).toBeInTheDocument()
  })
})

describe('W1: the AI week plan', () => {
  it('plans 7 different suppers', async () => {
    const fake = signedIn({ items: food })
    renderApp(fake.services, '/recipes/week')
    fireEvent.click(await screen.findByRole('button', { name: 'Make the plan' }))
    await screen.findByText(/meals planned\./)
    const byId = new Map(fake.state.savedRecipes.map((s) => [s.id, s.recipe.title]))
    const suppers = fake.state.mealPlan.filter((p) => p.meal === 'supper')
    expect(suppers.map((p) => p.day).sort()).toEqual(nextDays())
    expect(new Set(suppers.map((p) => byId.get(p.savedId!))).size).toBe(7)
    expect(screen.getByRole('region', { name: dayLabel(nextDays()[6], 'en') })).toBeInTheDocument()
  })

  it('reopening the generator shows the last choices', async () => {
    const fake = signedIn({ items: food })
    renderApp(fake.services, '/recipes/week')
    const gen = await screen.findByRole('region', { name: 'Plan with the AI' })
    fireEvent.click(within(within(gen).getByRole('group', { name: 'Meals' })).getByRole('button', { name: 'Lunch' }))
    fireEvent.click(within(gen).getByRole('checkbox', { name: /^Workday lunches with no cooking/ }))
    cleanup()
    renderApp(fake.services, '/recipes/week')
    const again = await screen.findByRole('region', { name: 'Plan with the AI' })
    const meals = within(again).getByRole('group', { name: 'Meals' })
    for (const name of ['Lunch', 'Supper']) expect(within(meals).getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true')
    expect(within(again).getByRole('checkbox', { name: /^Workday lunches with no cooking/ })).toBeChecked()
  })
})

describe('W2: Home', () => {
  it('today’s supper says you have everything', async () => {
    const fake = signedIn({ items: food })
    fake.state.savedRecipes = [saved('Roast')]
    fake.state.mealPlan = [{ id: 'p', day: nextDays()[0], savedId: 's-Roast', meal: 'supper', leftovers: false }]
    renderApp(fake.services, '/')
    const section = await screen.findByRole('region', { name: 'On the menu today' })
    expect(within(section).getByRole('link', { name: /Roast/ })).toHaveTextContent('You have everything')
  })

  it('leftovers brought home show under Leftovers to eat; the person button opens the household', async () => {
    const fake = signedIn({ items: food })
    fake.state.mealPlan = [{ id: 'out', day: nextDays()[0], savedId: null, meal: 'supper', leftovers: false, restaurant: true, name: 'Pizza' }]
    renderApp(fake.services, '/')
    const section = await screen.findByRole('region', { name: 'On the menu today' })
    fireEvent.click(within(section).getByRole('button', { name: 'We’re back: any leftovers?' }))
    fireEvent.click(within(section).getByRole('radio', { name: '2' }))
    fireEvent.click(within(section).getByRole('button', { name: 'Add 2 portions of leftovers' }))
    const toEat = await screen.findByRole('region', { name: 'Leftovers to eat' })
    expect(toEat).toHaveTextContent('Restes : Pizza')
    expect(screen.getByRole('link', { name: /Chez nous/ })).toHaveAttribute('href', '/more/household')
  })
})

describe('L1: regulars all on the list', () => {
  it('says so instead of offering to add them again', async () => {
    const fake = signedIn()
    fake.state.regulars = [{ id: 'r1', name: 'Milk', quantity: null }, { id: 'r2', name: 'Bread', quantity: null }]
    fake.state.shoppingItems = [line('1', 'Milk'), line('2', 'Bread')]
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByText('Regulars (2)'))
    expect(await screen.findByText('Your regulars are all on the list already.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /regulars? to the list/ })).not.toBeInTheDocument()
  })
})

describe('L3: the store’s aisle order', () => {
  const headings = () => [...document.querySelectorAll('main h2[id^="aisle-"]')].map((h) => h.textContent)

  it('an aisle is dragged by its handle and saved where it is dropped', async () => {
    const fake = signedIn()
    renderApp(fake.services, '/list/aisles')
    const list = await screen.findByRole('list', { name: 'Aisle order' })
    const count = within(list).getAllByRole('listitem').length
    // The test screen has no layout: rows of 50 px.
    list.getBoundingClientRect = () => ({ top: 0, height: count * 50 }) as DOMRect
    const pointer = (target: EventTarget, type: string, clientY: number) => act(() => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientY })))
    pointer(screen.getByTestId('grip-dairy'), 'pointerdown', 75)
    pointer(window, 'pointermove', 10)
    expect(fake.state.aisleOrder).toEqual([]) // Not saved while dragging.
    pointer(window, 'pointerup', 10)
    await waitFor(() => expect(fake.state.aisleOrder.slice(0, 2)).toEqual(['dairy', 'produce']))
  })

  it('an order saved from another phone is followed when the list is opened', async () => {
    const fake = signedIn()
    fake.state.shoppingItems = [line('1', 'Milk'), line('2', 'Apples')]
    fake.state.aisleOrder = ['dairy', 'produce']
    renderApp(fake.services, '/list')
    await waitFor(() => expect(headings()).toEqual(['Dairy and eggs', 'Fruits and vegetables']))
  })
})

describe('$3: typing over an estimate', () => {
  it('“Add the price at Super C” opens with an empty price', async () => {
    const maxi: Record<number, number> = { 1: 5.49, 2: 4.79, 3: 3.79, 7: 11.5 }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const id = Number(new URL(url).searchParams.get('items'))
      const rows = maxi[id] ? [{ key: 'maxi', totalCad: maxi[id], pricedItemIds: [id], onSaleItemIds: [], itemObservationDates: [{ itemId: id, observedAt: '2026-12-20' }], storeLinks: [] }] : []
      return { ok: true, json: async () => ({ stores: rows }) } as Response
    }))
    saveCity('montreal')
    for (const [item, value] of [['Milk', 5.2], ['Butter', 4.5], ['Eggs', 3.6]] as const) setManualPrice('h1', 'st-superc', item, { price: value, size: null, onSale: false })
    const fake = signedIn()
    fake.state.shoppingItems = [line('1', 'Chicken breasts')]
    renderApp(fake.services, '/prices')
    const chicken = await screen.findByRole('region', { name: 'Chicken breasts' })
    fireEvent.click(within(chicken).getByRole('button', { name: /^Chicken breasts/ }))
    fireEvent.click(await within(chicken).findByRole('button', { name: /^Add the price at Super C .*≈/ }))
    expect(within(within(chicken).getByRole('form', { name: 'Chicken breasts at Super C' })).getByLabelText('Price ($)')).toHaveValue('')
  })
})

describe('$4: a new chain and the usual price', () => {
  it('ticking Provigo gives Price Check a Provigo line', async () => {
    const fake = signedIn()
    fake.state.shoppingItems = [line('1', 'Eggs')]
    renderApp(fake.services, '/more/stores')
    fireEvent.click(await screen.findByRole('checkbox', { name: /^Provigo/ }))
    await waitFor(() => expect(fake.state.stores.map((s) => s.banner)).toContain('provigo'))
    cleanup()
    renderApp(fake.services, '/prices')
    const eggs = await screen.findByRole('region', { name: 'Eggs' })
    fireEvent.click(within(eggs).getByRole('button', { name: /^Eggs/ }))
    expect(within(eggs).getByRole('button', { name: /^Add the price at Provigo/ })).toBeInTheDocument()
  })

  it('a price that is not lower shows “Usual price”, with no saving', async () => {
    const fake = signedIn()
    fake.state.shoppingItems = [line('1', 'Eggs')]
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000)
    for (const days of [14, 7, 0]) setManualPrice('h1', 'st-metro', 'Eggs', { price: 4.49, size: null, onSale: false }, ago(days))
    renderApp(fake.services, '/prices')
    const eggs = await screen.findByRole('region', { name: 'Eggs' })
    fireEvent.click(within(eggs).getByRole('button', { name: /^Eggs/ }))
    const metro = within(eggs).getByRole('button', { name: /^Change the price at Metro/ })
    expect(metro).toHaveTextContent('Usual price $4.49')
    expect(metro).not.toHaveTextContent('less than usual')
  })
})

describe('D1: pictures on each screen', () => {
  const potato = [{ id: 'pt', name: 'Pommes de terre', location: 'pantry' as const }]
  const pictures = (within: Element = document.body) => [...within.querySelectorAll('img')].map((i) => i.getAttribute('src') ?? '')
  const shows = async (name: string) => waitFor(() => expect(pictures().some((src) => src.includes(name))).toBe(true))
  const setup = () => {
    const fake = signedIn({ items: potato })
    fake.state.shoppingItems = [line('1', 'Pommes de terre')]
    fake.state.regulars = [{ id: 'r', name: 'Lait', quantity: null }]
    fake.state.savedRecipes = [saved('Chicken soup')]
    fake.state.mealPlan = [{ id: 'p', day: nextDays()[0], savedId: 's-Chicken soup', meal: 'supper', leftovers: false }]
    return fake
  }

  it.each([
    ['/inventory', 'potato'],
    ['/list', 'potato'],
    ['/prices', 'potato'],
    ['/recipes/saved', 'pot_of_food'],
    ['/recipes/week', 'pot_of_food'],
  ])('%s shows the %s picture', async (path, picture) => {
    renderApp(setup().services, path)
    await shows(picture)
  })

  it('Regulars and Choose ingredients have their pictures too', async () => {
    renderApp(setup().services, '/list')
    fireEvent.click(await screen.findByText('Regulars (1)'))
    await shows('glass_of_milk')
    cleanup()
    renderApp(setup().services, '/recipes')
    fireEvent.click(await screen.findByRole('button', { name: 'Choose ingredients' }))
    const group = screen.getByRole('group', { name: 'Food, expiring soon first' })
    expect(pictures(group).some((src) => src.includes('potato'))).toBe(true)
  })

  it('the pictures are part of what the app keeps for offline use', () => {
    expect(viteConfig).toMatch(/globPatterns: \[[^\]]*webp/)
  })
})

describe('D2: recipes in the export', () => {
  it('the saved file holds the household’s saved recipes', async () => {
    const created: Blob[] = []
    const make = vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => (created.push(b as Blob), 'blob:x'))
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      const fake = signedIn({ items: food })
      fake.state.savedRecipes = [saved('Leek pie', { steps: ['Bake.'] }, { starred: true })]
      renderApp(fake.services, '/more/privacy')
      fireEvent.click(await screen.findByRole('button', { name: 'Export data' }))
      await screen.findByText(/^Saved as /)
      const data = JSON.parse(await created[0].text())
      expect(data.savedRecipes).toMatchObject([{ starred: true, recipe: { title: 'Leek pie', steps: ['Bake.'] } }])
    } finally {
      make.mockRestore()
      revoke.mockRestore()
      click.mockRestore()
    }
  })
})
