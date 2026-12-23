import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import i18n from './i18n'
import { buildExport, exportFileName } from './lib/exportData'
import { setManualPrice } from './lib/prices'
import { readAll } from './services/supabase'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => vi.restoreAllMocks())

const food = [{ id: 'milk', name: 'Milk', location: 'fridge' as const }]

describe('privacy notice', () => {
  it('says what is kept, what goes to the AI and what stays on the phone, in French too', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more/privacy')
    await screen.findByRole('heading', { name: 'What the app keeps' })
    const section = screen.getByRole('main')
    for (const heading of ['What the app keeps', 'What goes to Google’s AI', 'What stays on this phone']) {
      expect(within(section).getByRole('heading', { name: heading })).toBeInTheDocument()
    }
    expect(within(section).getByText(/Photos are never saved/)).toBeInTheDocument()
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByRole('heading', { level: 1, name: 'Confidentialité et vos données' })).toBeInTheDocument()
  })
})

describe('Export data', () => {
  it('puts everything of the household in the file, with no emails or account ids', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food, otherMembers: [{ userId: 'u2', displayName: 'Ben', role: 'member' }] })
    fake.state.shoppingItems = [{ id: 's', name: 'Eggs', quantity: '12', recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:00Z' }]
    fake.state.regulars = [{ id: 'r', name: 'Bread', quantity: null }]
    fake.state.sites = [{ id: 'site', name: 'Ricardo', domain: 'ricardocuisine.com' }]
    fake.state.outcomes = { used: 4, thrown: 1 }
    fake.state.exactFoods = [{ id: 'x', name: 'Pain fesse' }]
    setManualPrice('h1', 'st-metro', 'Eggs', { price: 3.99, size: null, onSale: false })
    fake.state.savedRecipes = [{ id: 'sr', recipe: fakeRecipe({ title: 'Leek pie' }), starred: true, createdAt: '2026-12-18T00:00:00Z' }]
    fake.state.mealPlan = [{ id: 'p', day: '2026-12-19', savedId: 'sr', meal: 'supper', leftovers: false }]
    const data = await buildExport(fake.services, fake.state.mine!, new Date('2026-12-18T12:00:00Z'))
    expect(data).toMatchObject({
      app: 'Kitchen Inventory',
      version: 1,
      exportedAt: '2026-12-18T12:00:00.000Z',
      household: { name: 'Chez nous' },
      members: [{ name: expect.any(String), role: 'owner' }, { name: 'Ben', role: 'member' }],
      inventory: [expect.objectContaining({ name: 'Milk', location: 'fridge' })],
      shoppingList: [expect.objectContaining({ name: 'Eggs', quantity: '12' })],
      regulars: [{ name: 'Bread', quantity: null }],
      thisMonth: { used: 4, thrown: 1 },
      countedOnlyByTheirName: ['Pain fesse'],
      stores: expect.arrayContaining([expect.objectContaining({ name: 'Metro' })]),
      weekPlan: [{ day: '2026-12-19', recipe: 'Leek pie' }],
      pricesOnThisPhone: { 'st-metro': { egg: expect.objectContaining({ price: 3.99 }) } },
      priceHistoryOnThisPhone: { 'st-metro': { egg: [expect.objectContaining({ price: 3.99 })] } },
      recipeSites: [expect.objectContaining({ domain: 'ricardocuisine.com' })],
    })
    // Names only, without the database's ids.
    expect(data.regulars[0]).not.toHaveProperty('id')
    const text = JSON.stringify(data)
    expect(text).not.toMatch(/@|u1|u2|householdId/)
    expect(exportFileName(new Date('2026-12-18T12:00:00Z'))).toBe('kitchen-inventory-2026-12-18.json')
  })

  it('has every month of used and thrown food, and marks planned leftovers', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.outcomeMonths = [
      { month: '2026-09-01', used: 2, thrown: 3 },
      { month: '2026-12-01', used: 4, thrown: 1 },
    ]
    fake.state.savedRecipes = [{ id: 'sr', recipe: fakeRecipe({ title: 'Leek pie' }), starred: true, createdAt: '2026-12-18T00:00:00Z' }]
    fake.state.mealPlan = [
      { id: 'p', day: '2026-12-19', savedId: 'sr', meal: 'supper', leftovers: false },
      { id: 'q', day: '2026-12-20', savedId: 'sr', meal: 'lunch', leftovers: true },
    ]
    const data = await buildExport(fake.services, fake.state.mine!)
    expect(data.foodByMonth).toEqual(fake.state.outcomeMonths)
    expect(data.weekPlan).toStrictEqual([
      { day: '2026-12-19', meal: 'supper', recipe: 'Leek pie' },
      { day: '2026-12-20', meal: 'lunch', recipe: 'Leek pie', leftovers: true },
    ])
  })

  it('reads a long list page by page, with one request when it is short', async () => {
    const asked: [number, number][] = []
    const table = (rows: number) => async (from: number, to: number) => {
      asked.push([from, to])
      return { data: Array.from({ length: rows }, (_, i) => i).slice(from, to + 1), error: null }
    }
    expect((await readAll(table(999))).data).toHaveLength(999)
    expect(asked).toEqual([[0, 999]])
    asked.length = 0
    expect((await readAll(table(2001))).data).toEqual(Array.from({ length: 2001 }, (_, i) => i))
    expect(asked).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
    const error = { message: 'no' }
    expect(await readAll(async (from) => (from ? { data: null, error } : { data: Array(1000).fill(0), error: null }))).toEqual({ data: null, error })
  })

  it('the button saves the file and says where', async () => {
    const created: Blob[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      created.push(b as Blob)
      return 'blob:x'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderApp(createFakeServices({ signedIn: true, household: true, items: food }).services, '/more/privacy')
    fireEvent.click(await screen.findByRole('button', { name: 'Export data' }))
    expect(await screen.findByText(/^Saved as kitchen-inventory-\d{4}-\d\d-\d\d\.json\.$/)).toBeInTheDocument()
    expect(click).toHaveBeenCalledOnce()
    expect(JSON.parse(await created[0].text()).inventory[0].name).toBe('Milk')
  })

  it('in the Android app, opens the phone’s Save screen instead of downloading', async () => {
    const saveFile = vi.fn()
    Object.assign(window, { KitchenAndroid: { saveFile } })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      renderApp(createFakeServices({ signedIn: true, household: true, items: food }).services, '/more/privacy')
      fireEvent.click(await screen.findByRole('button', { name: 'Export data' }))
      expect(await screen.findByText(/^Choose where to save kitchen-inventory-\d{4}-\d\d-\d\d\.json\.$/)).toBeInTheDocument()
      expect(click).not.toHaveBeenCalled()
      expect(saveFile).toHaveBeenCalledOnce()
      const [name, mime, text] = saveFile.mock.calls[0] as [string, string, string]
      expect(name).toMatch(/^kitchen-inventory-.*\.json$/)
      expect(mime).toBe('application/json')
      expect(JSON.parse(text).inventory[0].name).toBe('Milk')
    } finally {
      delete (window as { KitchenAndroid?: unknown }).KitchenAndroid
    }
  })
})

describe('delete the household’s data', () => {
  it('needs the household’s name typed, then a second confirmation; then the app goes back to setup', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: food })
    renderApp(fake.services, '/more/privacy')
    const button = await screen.findByRole('button', { name: 'Delete everything' })
    expect(button).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Type the household’s name, “Chez nous”, to confirm'), { target: { value: 'Chez' } })
    expect(button).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Type the household’s name, “Chez nous”, to confirm'), { target: { value: ' chez NOUS ' } })
    fireEvent.click(button)
    const dialog = screen.getByRole('alertdialog', { name: 'Delete everything' })
    expect(within(dialog).getByText('Delete “Chez nous” and all its data for every member? This can’t be undone.')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, delete everything' }))
    expect(await screen.findByRole('heading', { name: 'Set up your household' })).toBeInTheDocument()
    expect(fake.state.mine).toBeNull()
    expect(fake.state.items).toEqual([])
  })

  it('a member who is not the owner is told to leave instead', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.mine!.members = [{ userId: 'u0', displayName: 'Alex', role: 'owner' }, { ...fake.state.mine!.members[0], role: 'member' }]
    renderApp(fake.services, '/more/privacy')
    expect(await screen.findByText(/Only the household’s owner can delete its data/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete everything' })).not.toBeInTheDocument()
  })
})
