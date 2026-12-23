// M4: estimated expiry dates in the item form (new item, move, a date the person set).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import i18n from './i18n'
import { todayIso } from './lib/inventory'
import { shelfLifeDays } from './lib/shelfLife'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

const isoIn = (days: number) => {
  const d = new Date()
  return todayIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days))
}
const days = (location: 'fridge' | 'freezer' | 'pantry') => shelfLifeDays({ name: 'Milk', category: 'dairy' }, location) as number

afterEach(() => void vi.useRealTimers())

beforeEach(async () => {
  // One fixed day: a run that crosses midnight must not fail.
  vi.useFakeTimers({ now: Date.parse('2026-12-18T17:00:00Z'), toFake: ['Date'] })
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

describe('estimated expiry in the item form', () => {
  it('a new item without a date gets the estimate, and the form says how long it keeps', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true })
    renderApp(services, '/inventory/new')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Milk' } })
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'dairy' } })
    expect(screen.getByText(/Leave it empty and the app estimates it\. Keeps about .+ in the fridge\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))
    await waitFor(() => expect(state.items).toHaveLength(1))
    expect(state.items[0]).toMatchObject({ expiresOn: isoIn(days('fridge')), expiryEstimated: true })
  })

  it('a date the person picks is kept as theirs', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true })
    renderApp(services, '/inventory/new')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Milk' } })
    fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: isoIn(3) } })
    expect(screen.queryByText(/Leave it empty/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))
    await waitFor(() => expect(state.items).toHaveLength(1))
    expect(state.items[0]).toMatchObject({ expiresOn: isoIn(3), expiryEstimated: false })
  })

  it('moving an estimated item re-estimates it from today', async () => {
    const { services, state } = createFakeServices({
      signedIn: true,
      household: true,
      items: [{ id: 'm', name: 'Milk', category: 'dairy', expiresOn: isoIn(2), expiryEstimated: true }],
    })
    renderApp(services, '/inventory/m')
    expect(await screen.findByText(/Estimated by the app/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Freezer' }))
    expect(screen.getByText(/in the freezer\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(state.items[0].location).toBe('freezer'))
    expect(state.items[0]).toMatchObject({ expiresOn: isoIn(days('freezer')), expiryEstimated: true })
  })

  it('moving an item keeps a date the person set', async () => {
    const { services, state } = createFakeServices({
      signedIn: true,
      household: true,
      items: [{ id: 'm', name: 'Milk', category: 'dairy', expiresOn: isoIn(4), expiryEstimated: false }],
    })
    renderApp(services, '/inventory/m')
    fireEvent.click(await screen.findByRole('radio', { name: 'Freezer' }))
    expect(screen.queryByText(/Estimated by the app/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(state.items[0].location).toBe('freezer'))
    expect(state.items[0]).toMatchObject({ expiresOn: isoIn(4), expiryEstimated: false })
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const { services } = createFakeServices({ signedIn: true, household: true })
    renderApp(services, '/inventory/new?in=pantry')
    fireEvent.change(await screen.findByLabelText('Nom'), { target: { value: 'Riz' } })
    expect(screen.getByText(/^Laissez vide.*Se conserve .+ dans le garde-manger/)).toBeInTheDocument()
  })
})
