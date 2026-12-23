import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import i18n from './i18n'
import { clearMemory } from './lib/memory'
import { compare, manualPrice, priceSource, setManualPrice, upcomingFlyer } from './lib/prices'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

vi.mock('./lib/photos', async (orig) => ({
  ...(await orig<typeof import('./lib/photos')>()),
  prepareImage: async () => 'PAGE',
}))

beforeEach(async () => {
  localStorage.clear()
  clearMemory()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => vi.useRealTimers())

// Noon in Québec.
const day = (d: string) => vi.setSystemTime(new Date(`${d}T17:00:00Z`))
const clock = (d: string) => {
  vi.useFakeTimers({ toFake: ['Date'] })
  day(d)
}
const save = (price: number, o: Partial<Parameters<typeof setManualPrice>[3]> = {}) => setManualPrice('h', 's', 'Milk', { price, size: '4 L', onSale: false, ...o })
const flyer = (price: number, until: string | null, startsOn?: string) => save(price, { onSale: true, from: 'flyer', until, startsOn })
const now = () => manualPrice('h', 's', 'Milk')?.price ?? null

describe('a flyer price and the regular one', () => {
  it('brings the regular price back after the flyer, also after several flyers in a row', () => {
    clock('2026-12-10')
    save(6)
    flyer(5, '2026-12-16')
    flyer(4, '2026-12-16')
    day('2026-12-15')
    expect(now()).toBe(4)
    day('2026-12-17')
    expect(now()).toBe(6)
    flyer(3, '2026-12-23')
    day('2026-12-24')
    expect(now()).toBe(6)
  })

  it('brings it back when the flyer price is removed by hand', () => {
    clock('2026-12-10')
    save(6)
    flyer(5, '2026-12-16')
    setManualPrice('h', 's', 'Milk', null)
    expect(now()).toBe(6)
  })

  it('keeps reading books saved before', () => {
    clock('2026-12-10')
    localStorage.setItem('cache:prices:h', JSON.stringify({ s: { milk: { price: 5, size: null, onSale: true, at: '2026-12-09T12:00:00Z', from: 'flyer', until: '2026-12-12' } } }))
    expect(now()).toBe(5)
    day('2026-12-13')
    expect(now()).toBeNull()
  })

  it('a flyer that starts later counts for nothing until its day', async () => {
    clock('2026-12-23')
    save(6)
    flyer(4, '2027-01-06', '2026-12-31')
    expect(now()).toBe(6)
    expect(upcomingFlyer('h', 's', 'Milk')).toBe('2026-12-31')
    const [quote] = await priceSource('h', { id: 's', banner: 'metro' }).findProducts('Milk')
    const item = { id: 'i', name: 'Milk', quantity: null, recipeTitle: null, checked: false, createdAt: '' }
    const store = { id: 's', banner: 'metro' as const, name: 'Metro', website: null }
    expect(compare([item], [store], new Map([['s', new Map([['i', quote]])]])).totals[0].total).toBe(6)
    day('2026-12-31')
    expect(now()).toBe(4)
    day('2027-01-07')
    expect(now()).toBe(6)
  })

  it('next week’s flyer leaves this week’s in place until it starts', () => {
    clock('2026-12-21')
    save(6)
    flyer(5, '2026-12-23')
    flyer(4, '2026-12-30', '2026-12-24')
    expect(now()).toBe(5)
    day('2026-12-24')
    expect(now()).toBe(4)
    day('2026-12-31')
    expect(now()).toBe(6)
  })

  it('a price typed while a flyer waits changes today’s and keeps the flyer', () => {
    clock('2026-12-23')
    flyer(4, '2027-01-06', '2026-12-31')
    expect(now()).toBeNull()
    save(7)
    expect(now()).toBe(7)
    day('2026-12-31')
    expect(now()).toBe(4)
    day('2027-01-07')
    expect(now()).toBe(7)
  })

  it('shows the first day on the flyer review and in Price Check', async () => {
    const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = [{ id: '1', name: 'Butter', quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:00Z' }]
    fake.state.aiFlyerDeals = [{ name: 'Beurre', brand: null, price: 4, per: 'item', size: null, from: inDays(3), until: inDays(9), listItem: 'Butter' }]
    renderApp(fake.services, '/prices/flyer')
    fireEvent.click(await screen.findByRole('radio', { name: 'Maxi' }))
    fireEvent.change(screen.getByTestId('flyer-gallery'), { target: { files: [new File(['x'], 'f.jpg', { type: 'image/jpeg' })] } })
    expect((await screen.findByRole('checkbox', { name: /^Butter/ })).closest('label')).toHaveTextContent(/From .+ · Until /)
    fireEvent.click(screen.getByRole('button', { name: 'Keep 1 price' }))
    const row = await screen.findByRole('region', { name: 'Butter' })
    expect(row).toHaveTextContent('No price')
    fireEvent.click(within(row).getByRole('button', { name: /^Butter/ }))
    expect(await within(row).findByRole('button', { name: /at Maxi/ })).toHaveTextContent('Flyer price from ')
  })
})
