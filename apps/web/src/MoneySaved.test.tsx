// The money saved estimate on Home (owner request 2026-12-22).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { foodValue, report, spanFor, summarize, typicalPrice, updateLedger, worth, type Ledger } from './lib/moneySaved'
import { setManualPrice } from './lib/prices'
import table from './lib/typicalPrices.data.json'
import type { RemovedFood } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

const NOW = new Date(2026, 11, 22, 12, 0)

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => {
  vi.useRealTimers()
})

const food = (f: Partial<RemovedFood>): RemovedFood => ({
  id: 'x', name: 'Food', canonicalName: null, category: 'other', quantity: 1, unit: null, expiresOn: null, removedAt: NOW.toISOString(), removedAs: 'used', ...f,
})

describe('what an amount is worth', () => {
  it('weights, volumes, dozens, pieces and packages', () => {
    const milk = { price: 5, size: '2 L' }
    expect(worth(1, 'L', milk)).toBeCloseTo(2.5)
    expect(worth(500, 'ml', milk)).toBeCloseTo(1.25)
    expect(worth(2, 'carton', milk)).toBe(10)
    expect(worth(0.5, 'carton', milk)).toBe(2.5)
    const eggs = { price: 4.8, size: '12' }
    expect(worth(6, null, eggs)).toBeCloseTo(2.4)
    expect(worth(1, 'dozen', eggs)).toBeCloseTo(4.8)
    expect(worth(1, 'carton', eggs)).toBeCloseTo(4.8)
    expect(worth(null, null, eggs)).toBeCloseTo(4.8)
    const onions = { price: 3, size: '1.5 kg', piece: 150 }
    expect(worth(3, null, onions)).toBeCloseTo(0.9)
    expect(worth(1, 'bag', onions)).toBe(3)
    const beef = { price: 16, size: '1 kg', pack: 450 }
    expect(worth(1, 'pack', beef)).toBeCloseTo(7.2)
    expect(worth(1, 'lb', beef)).toBeCloseTo(7.26, 1)
    // Grams of something sold by the unit; many pieces of unknown weight are one package.
    expect(worth(300, 'g', { price: 3, size: '1', piece: 600 })).toBeCloseTo(1.5)
    expect(worth(20, null, { price: 4, size: '454 g' })).toBe(4)
  })

  it('nothing when it can’t be worked out, and never a silly amount', () => {
    expect(worth(2, 'portions', { price: 5, size: '1 kg' })).toBeNull()
    expect(worth(300, 'g', { price: 5, size: null })).toBeNull()
    expect(worth(2, 'handfuls', { price: 5, size: '1 kg' })).toBeNull()
    expect(worth(0, 'g', { price: 5, size: '1 kg' })).toBeNull()
    expect(worth(900, 'kg', { price: 5, size: '1 kg' })).toBe(75)
  })
})

describe('the average prices', () => {
  it('finds a food in English and French, only in a category that fits', () => {
    const size = (name: string, category: string) => typicalPrice(name, category)?.size ?? null
    expect(typicalPrice('Lait 2 %', 'dairy')).toBe(typicalPrice('Milk', 'dairy'))
    expect(typicalPrice('Œufs', 'eggs')).toBe(typicalPrice('Eggs', 'eggs'))
    expect(typicalPrice('Pommes de terre', 'produce')?.names).toContain('potato')
    expect(typicalPrice('Peanut butter', 'condiments')?.names).toContain('peanut butter')
    expect(size('Frozen broccoli', 'frozen')).toBe('500 g')
    expect(size('Chicken broth', 'canned')).toBeNull()
    expect(size('Chicken nuggets', 'frozen')).toBeNull()
    expect(size('Chili', 'leftovers')).toBeNull()
  })

  it('every size can be read, and prices are plausible', () => {
    expect(table.foods.length).toBeGreaterThan(90)
    for (const f of table.foods) {
      expect(worth(1, 'pack', f), f.names[0]).toBeGreaterThan(0.5)
      expect(worth(1, 'pack', f), f.names[0]).toBeLessThan(30)
    }
  })

  it('the last price on this phone comes first, but not a flyer’s', () => {
    const milk = food({ name: 'Milk', category: 'dairy', quantity: 1, unit: 'L' })
    const average = foodValue('h', milk)!
    setManualPrice('h', 'metro', 'Milk', { price: 1, size: '4 L', onSale: true, from: 'flyer' }, new Date(2026, 11, 21))
    expect(foodValue('h', milk)).toBe(average)
    setManualPrice('h', 'maxi', 'Milk', { price: 8, size: '4 L', onSale: false }, new Date(2026, 11, 20))
    expect(foodValue('h', milk)).toBeCloseTo(2)
    // A price with no size can't price a weight: the average does.
    setManualPrice('h', 'maxi', 'Cheddar', { price: 9, size: null, onSale: false })
    expect(foodValue('h', food({ name: 'Cheddar', category: 'dairy', quantity: 500, unit: 'g' }))).toBeCloseTo(typicalPrice('Cheddar', 'dairy')!.price)
  })
})

describe('the month on this phone', () => {
  const ten = () => ({ value: 10, price: 10, size: null, from: 'average' as const })
  it('saved is food finished in its last 3 days, not past its date; Undo takes it out', () => {
    const rows = [
      food({ id: 'today', expiresOn: '2026-12-22' }),
      food({ id: 'third', expiresOn: '2026-12-25' }),
      food({ id: 'early', expiresOn: '2026-12-26' }),
      food({ id: 'late', expiresOn: '2026-12-21' }),
      food({ id: 'undated' }),
      food({ id: 'bin', removedAs: 'thrown', expiresOn: '2026-12-22' }),
    ]
    const ledger = updateLedger({}, rows, ten, NOW)
    expect(summarize(ledger, NOW)).toEqual({ saved: 20, savedLast: 0, thrown: 10, priced: 6 })
    const undone = updateLedger(ledger, rows.filter((r) => r.id !== 'today'), ten, NOW)
    expect(summarize(undone, NOW).saved).toBe(10)
  })

  it('keeps what the database has deleted since, for 3 years', () => {
    const at = (iso: string, id: string) => food({ id, removedAt: iso, expiresOn: iso.slice(0, 10) })
    const rows = [at('2026-12-05T15:00:00Z', 'dec'), at('2026-11-20T15:00:00Z', 'nov'), at('2025-06-20T15:00:00Z', 'year'), at('2023-10-20T15:00:00Z', 'gone')]
    const now = updateLedger(updateLedger({}, rows, ten, NOW), [], ten, NOW)
    expect(Object.keys(now).sort()).toEqual(['dec', 'nov', 'year'])
    expect(summarize(now, NOW)).toMatchObject({ saved: 10, savedLast: 10 })
    expect(summarize(now, new Date(2027, 0, 2, 12))).toMatchObject({ saved: 0, savedLast: 10 })
  })
})

describe('the dates and the list', () => {
  it('this month, the last 7 days, last month, the last 12 months, or chosen dates', () => {
    const custom = { from: '2026-12-10', to: '2026-12-01' }
    expect(spanFor('month', NOW, custom)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(spanFor('week', NOW, custom)).toEqual({ from: '2026-12-16', to: '2026-12-22' })
    expect(spanFor('lastMonth', NOW, custom)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(spanFor('lastMonth', new Date(2027, 0, 5, 12), custom)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(spanFor('year', NOW, custom)).toEqual({ from: '2025-12-23', to: '2026-12-22' })
    // The wrong way round: put in order.
    expect(spanFor('custom', NOW, custom)).toEqual({ from: '2026-12-01', to: '2026-12-10' })
  })

  it('lists what makes each total, in the dates only, and what isn’t counted', () => {
    const row = (at: string, as: 'used' | 'thrown', soon: boolean, value: number | null) => ({ at, as, soon, value })
    const ledger: Ledger = {
      a: row('2026-12-20T15:00:00Z', 'used', true, 2),
      b: row('2026-12-21T15:00:00Z', 'used', true, 3),
      c: row('2026-12-19T15:00:00Z', 'thrown', false, 4),
      d: row('2026-12-18T15:00:00Z', 'used', false, 5),
      e: row('2026-12-17T15:00:00Z', 'thrown', false, null),
      old: row('2026-10-01T15:00:00Z', 'used', true, 100),
    }
    const out = report(ledger, spanFor('month', NOW, { from: '', to: '' }))
    expect(out.saved.map((r) => r.id)).toEqual(['b', 'a'])
    expect(out.thrown.map((r) => r.id)).toEqual(['c'])
    expect(out.others.map((r) => r.id)).toEqual(['d', 'e'])
    expect(out).toMatchObject({ savedTotal: 5, thrownTotal: 4, since: '2026-10-01' })
    expect(report(ledger, { from: '2026-10-01', to: '2026-10-01' }).savedTotal).toBe(100)
    expect(report({}, { from: '2026-10-01', to: '2026-10-01' }).since).toBeNull()
  })
})

describe('on Home', () => {
  const items = [
    { id: 'a1', name: 'Milk', category: 'dairy' as const, quantity: 2, unit: 'L', expiresOn: '2026-12-23' },
    { id: 'b2', name: 'Butter', category: 'dairy' as const, quantity: 1, unit: null, expiresOn: '2026-12-22' },
    { id: 'c3', name: 'Chili', category: 'leftovers' as const, quantity: 2, unit: 'portions', expiresOn: '2026-12-22' },
  ]

  it('shows the amounts and the explanation behind a tap', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items })
    await fake.services.inventory.remove('a1', 'used')
    await fake.services.inventory.remove('b2', 'thrown')
    await fake.services.inventory.remove('c3', 'used')
    renderApp(fake.services, '/')
    const month = await screen.findByRole('region', { name: 'This month' })
    fireEvent.click(await within(month).findByText('About $5 saved, $5 thrown out'))
    expect(month).toHaveTextContent('Statistics Canada, October 2026')
    expect(month).toHaveTextContent('2 of this month’s 3 foods have a price.')
    expect(month).not.toHaveTextContent('Last month')
    // Its own place on the phone: the saved recipes' copy is not touched.
    expect(localStorage.getItem('cache:saved:h1') ?? '[]').toMatch(/^\[/)
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByRole('region', { name: 'Ce mois-ci' })).toHaveTextContent(/Environ 5\s\$ économisés, 5\s\$ jetés/)
  })

  it('lists the foods behind the amounts, and lets other dates be chosen', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items })
    await fake.services.inventory.remove('a1', 'used')
    await fake.services.inventory.remove('b2', 'thrown')
    await fake.services.inventory.remove('c3', 'used')
    localStorage.setItem('cache:money:h1', JSON.stringify({ old: { at: '2026-11-10T15:00:00Z', as: 'thrown', soon: false, value: 7 } }))
    renderApp(fake.services, '/')
    const month = await screen.findByRole('region', { name: 'This month' })
    fireEvent.click(await within(month).findByRole('link', { name: 'See the list and other dates' }))
    const saved = await screen.findByRole('region', { name: 'Saved' })
    expect(saved).toHaveTextContent('Milk')
    expect(saved).toHaveTextContent('Used up 1 day before its date')
    expect(saved).toHaveTextContent(/Québec average: \$\d+\.\d\d for 2 L/)
    expect(screen.getByRole('region', { name: 'Thrown out' })).toHaveTextContent('Butter')
    // Chili has no price: listed apart, with why, and no amount.
    const others = screen.getByText('1 food not counted').closest('details')!
    expect(others).toHaveTextContent('Chili')
    expect(others).toHaveTextContent('No price: not counted')
    expect(others).not.toHaveTextContent('$')
    // Last month: the food kept before the list existed, without a name.
    fireEvent.click(screen.getByRole('radio', { name: 'Last month' }))
    expect(screen.getByRole('region', { name: 'Thrown out' })).toHaveTextContent('Food removed before the list existed')
    expect(screen.queryByRole('region', { name: 'Saved' })).not.toBeInTheDocument()
    expect(screen.getByText('From Nov 1, 2026 to Nov 30, 2026')).toBeInTheDocument()
    // Chosen dates with nothing in them.
    fireEvent.click(screen.getByRole('radio', { name: 'Choose dates' }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-02' } })
    expect(screen.getByText('Nothing used up or thrown out in these dates.')).toBeInTheDocument()
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByRole('heading', { name: 'Économisé et jeté' })).toBeInTheDocument()
  })

  it('at the start of a month, the list of earlier months stays within reach', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items })
    localStorage.setItem('cache:money:h1', JSON.stringify({ old: { at: '2026-11-10T15:00:00Z', as: 'thrown', soon: false, value: 7 } }))
    renderApp(fake.services, '/')
    const month = await screen.findByRole('region', { name: 'This month' })
    expect(month).toHaveTextContent('Nothing used up or thrown out yet this month.')
    expect(within(month).getByRole('link', { name: 'See the list and other dates' })).toBeInTheDocument()
  })

  it('no money line when nothing has a price, or when the removed food can’t be read', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items })
    await fake.services.inventory.remove('a1', 'used')
    const removed = vi.fn(async () => Promise.reject(new Error('down')))
    fake.services.inventory.removed = removed
    renderApp(fake.services, '/')
    const month = await screen.findByRole('region', { name: 'This month' })
    await waitFor(() => expect(removed).toHaveBeenCalled())
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(month).toHaveTextContent('1 item used up')
    expect(month).not.toHaveTextContent('About')
  })
})
