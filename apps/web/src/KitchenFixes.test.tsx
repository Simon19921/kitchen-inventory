// Fixes found in the cooked, leftovers and week plan paths (2026-12-23).
import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { leftAfter, parseRecipeAmount, planCooked } from './lib/cooked'
import { parseQuantity } from './lib/inventory'
import { metricText } from './lib/metric'
import { isHoliday } from './lib/occasions'
import { planAroundHolidays } from './lib/plan'
import { dayLabel, nextDays } from './lib/week'
import { createFakeServices, fakeItem, fakeRecipe, proposedChange } from './test/fakeServices'
import { renderApp } from './test/render'
import { ServiceError, type InventoryItem, type SavedRecipe } from './services/types'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const stock = (quantity: number, unit: string) => ({ quantity, unit, name: 'Beef', canonicalName: 'beef' })
const saved = (title: string, p: Partial<SavedRecipe> = {}): SavedRecipe => ({
  id: `s-${title}`,
  recipe: fakeRecipe({ title }),
  starred: false,
  createdAt: '2026-12-01T00:00:00Z',
  ...p,
})

describe('amounts', () => {
  it('takes grams off pounds or ounces and the reverse, keeping the item’s unit', () => {
    expect(leftAfter(stock(2, 'lb'), { quantity: 500, unit: 'g' })).toBe(0.9)
    expect(leftAfter(stock(16, 'oz'), { quantity: 1, unit: 'kg' })).toBe(0)
    expect(leftAfter(stock(500, 'g'), { quantity: 1, unit: 'lb' })).toBe(46)
    expect(leftAfter(stock(1, 'kg'), { quantity: 8, unit: 'oz' })).toBe(0.773)
    expect(leftAfter(stock(1, 'lbs'), { quantity: 454, unit: 'g' })).toBe(0)
    expect(leftAfter(stock(1, 'L'), { quantity: 1, unit: 'lb' })).toBeNull()
  })

  it('reads Québec’s tablespoon and teaspoon', () => {
    for (const text of ['2 c. à table', '2 cuillères à table', '2 cuillères à soupe']) {
      expect(parseRecipeAmount(text)).toEqual({ quantity: 30, unit: 'ml' })
      expect(metricText(text, 'fr')).toBe('30 ml')
    }
    expect(metricText('1 cuillère à table', 'fr')).toBe('15 ml')
    for (const text of ['1 c. à thé', '1 cuillère à thé']) {
      expect(parseRecipeAmount(text)).toEqual({ quantity: 5, unit: 'ml' })
      expect(metricText(text, 'fr')).toBe('5 ml')
    }
  })

  it('reads typed fractions as decimals', () => {
    expect(['½', '1 ½', '1½', '1 1/2', '3/4', '1/3', '1,5', '0.5', '0'].map((q) => parseQuantity(q))).toEqual([0.5, 1.5, 1.5, 1.5, 0.75, 0.333, 1.5, 0.5, 0])
    for (const bad of ['1 000', '1/0', '1 2', '½½', '/2', 'abc']) expect(parseQuantity(bad)).toBeNaN()
    expect(parseQuantity('')).toBeNull()
  })
})

describe('holidays', () => {
  it('knows Québec’s statutory holidays', () => {
    const off = ['2027-01-01', '2027-03-26', '2027-03-29', '2027-05-24', '2027-06-24', '2027-07-01', '2027-09-06', '2027-10-11', '2026-12-25', '2026-05-18']
    expect(off.filter((d) => !isHoliday(d))).toEqual([])
    expect(['2026-12-24', '2027-05-17', '2027-09-13', '2027-10-04', '2027-03-28', '2027-07-02'].filter(isHoliday)).toEqual([])
  })

  it('plans no leftovers or no-cooking lunch for work on a holiday', () => {
    const week = nextDays(7, new Date('2026-12-23T12:00:00Z'))
    const work = planAroundHolidays({ days: week, meals: ['lunch', 'supper'], leftovers: true, noCookLunches: true }, [])
    expect(work.leftovers.map((l) => l.lunch)).toEqual(['2026-12-24', '2026-12-28', '2026-12-29', '2026-12-30'])
    expect(work.requests).toEqual([
      { meal: 'lunch', days: ['2026-12-23'], noCook: true },
      { meal: 'lunch', days: ['2026-12-25', '2026-12-26', '2026-12-27'] },
      { meal: 'supper', days: week },
    ])
    // Lunch not chosen: the holiday simply gets none.
    expect(planAroundHolidays({ days: week, meals: ['supper'], leftovers: true }, []).requests).toEqual([{ meal: 'supper', days: week }])
  })
})

describe('I made it on a saved recipe', () => {
  it('offers food past its date, which the card leaves out', async () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [{ id: 'chicken', name: 'Chicken', category: 'meat', quantity: 900, unit: 'g', expiresOn: '2020-01-01' }],
    })
    fake.state.savedRecipes = [saved('Chicken soup')]
    fake.state.mealPlan = [{ id: 'p1', day: nextDays(1)[0], savedId: 's-Chicken soup', meal: 'supper', leftovers: false }]
    renderApp(fake.services, '/recipes/week')
    fireEvent.click(await screen.findByRole('button', { name: /^Supper Chicken soup/ }))
    fireEvent.click((await screen.findAllByRole('button', { name: 'I made it' }))[0])
    expect(await screen.findByRole('textbox', { name: 'Left (g)' })).toHaveValue('400')
  })

  it('planCooked keeps the items the recipe already points to', () => {
    const rows = planCooked(fakeRecipe(), [fakeItem({ id: 'chicken', name: 'Chicken', quantity: 900, unit: 'g' })])
    expect(rows.map((r) => r.item.id)).toEqual(['chicken'])
  })
})

describe('a dish cooked, from Tell the app', () => {
  const items: Partial<InventoryItem>[] = [{ id: 'chicken', name: 'Chicken', quantity: 900, unit: 'g' }]
  const open = async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items })
    fake.state.aiChanges = [] as ReturnType<typeof proposedChange>[]
    fake.state.aiCooked = ['chicken soup']
    return fake
  }
  const send = async () => {
    fireEvent.change(await screen.findByRole('textbox', { name: 'Tell the app what you ate, threw out or bought' }), { target: { value: 'We made chicken soup' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    return screen.findByRole('region', { name: 'You cooked: chicken soup' })
  }

  it('marks the saved recipe as cooked', async () => {
    const fake = await open()
    fake.state.savedRecipes = [saved('Chicken soup')]
    renderApp(fake.services)
    const dish = await send()
    fireEvent.click(await within(dish).findByRole('radio', { name: /^Chicken soup/ }))
    fireEvent.click(within(dish).getByRole('button', { name: 'Update the inventory' }))
    await within(dish).findByText('Inventory updated: 1 item.')
    await waitFor(() => expect(fake.state.savedRecipes[0].lastCookedAt).toBeTruthy())
  })

  it('says when the recipe could not be saved', async () => {
    const fake = await open()
    fake.state.recipeAnswers = [[fakeRecipe()]]
    fake.services.recipes.save = async () => {
      throw new ServiceError('saved_full')
    }
    renderApp(fake.services)
    const dish = await send()
    fireEvent.click(await within(dish).findByRole('radio', { name: /^Chicken soup/ }))
    fireEvent.click(within(dish).getByRole('button', { name: 'Update the inventory' }))
    fireEvent.click(await within(dish).findByRole('button', { name: 'Save this recipe' }))
    expect(await within(dish).findByRole('alert')).toHaveTextContent('You have 200 saved recipes')
    expect(within(dish).getByRole('button', { name: 'Save this recipe' })).toBeEnabled()
  })
})

describe('leftovers, with the other phone', () => {
  const stew = { id: 'stew', name: 'Stew', category: 'leftovers' as const, quantity: 3, unit: 'portion', location: 'fridge' as const }
  async function open() {
    const fake = createFakeServices({ signedIn: true, household: true, items: [stew] })
    renderApp(fake.services, '/')
    const toggle = await screen.findByRole('button', { name: /Leftovers to eat/ })
    fireEvent.click(toggle)
    const card = toggle.closest('section') as HTMLElement
    const other = (quantity: number) => {
      const item = { ...fake.state.items.find((i) => i.id === 'stew')!, quantity }
      fake.state.items = [item]
      act(() => fake.remoteChange({ type: 'upsert', item }))
    }
    return { fake, card, other }
  }
  const count = (fake: ReturnType<typeof createFakeServices>) => fake.state.items.find((i) => i.id === 'stew')?.quantity

  it('Undo adds one back to the count as it is now', async () => {
    const { fake, card, other } = await open()
    fireEvent.click(within(card).getByRole('button', { name: 'Ate a portion: Stew' }))
    await within(card).findByText('Stew: 2 portions left.')
    other(1)
    fireEvent.click(within(card).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(count(fake)).toBe(2))
  })

  it('eating takes one off the current count, even when the screen is behind', async () => {
    const { fake, card } = await open()
    // The app's update function gets the item as the app last heard it.
    const item = { ...fake.state.items[0], quantity: 5 }
    fake.state.items = [item]
    const button = within(card).getByRole('button', { name: 'Ate a portion: Stew' })
    act(() => {
      fake.remoteChange({ type: 'upsert', item })
      button.click()
    })
    await within(card).findByText('Stew: 4 portions left.')
    expect(count(fake)).toBe(4)
  })
})

describe('week plan: taking a supper off', () => {
  it('takes its leftovers lunch too, and leaves other lines', async () => {
    const [today, tomorrow] = nextDays(2)
    const fake = createFakeServices({ signedIn: true, household: true, items: [] })
    fake.state.savedRecipes = [saved('Leek pie'), saved('Lime chicken')]
    fake.state.mealPlan = [
      { id: 'p1', day: today, savedId: 's-Leek pie', meal: 'supper', leftovers: false },
      { id: 'p2', day: tomorrow, savedId: 's-Leek pie', meal: 'lunch', leftovers: true },
      { id: 'p3', day: tomorrow, savedId: 's-Lime chicken', meal: 'lunch', leftovers: true },
    ]
    renderApp(fake.services, '/recipes/week')
    fireEvent.click(await screen.findByRole('button', { name: `Take Leek pie off the plan (${dayLabel(today, 'en')})` }))
    await waitFor(() => expect(fake.state.mealPlan.map((p) => p.id)).toEqual(['p3']))
  })
})

describe('editing a recipe marked for the week', () => {
  it('keeps it: the clean-up mark is cleared', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [] })
    fake.state.savedRecipes = [saved('Leek pie', { plannedUntil: nextDays(2)[1] })]
    renderApp(fake.services, '/recipes/saved/s-Leek pie/edit')
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), { target: { value: 'My leek pie' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    await waitFor(() => expect(fake.state.savedRecipes[0].recipe.title).toBe('My leek pie'))
    expect(fake.state.savedRecipes[0].plannedUntil).toBeNull()
  })
})
