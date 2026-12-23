import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from './i18n'
import { ServiceError } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

/** Opens the app once, so this phone has its household in the cache. */
async function visit() {
  const fake = createFakeServices({ signedIn: true, household: true })
  const view = renderApp(fake.services)
  await screen.findByRole('heading', { name: /Welcome/ })
  view.unmount()
  return fake
}

describe('opening the app again', () => {
  it('shows the household from the cache while the server is asked', async () => {
    const { services } = await visit()
    services.households.getMine = () => new Promise(() => {})
    services.auth.remembered = () => ({ userId: 'u1', email: 'sasha@example.com', anonymous: false })
    services.auth.getSession = () => new Promise(() => {})
    renderApp(services)
    expect(screen.getByRole('heading', { name: /Welcome/ })).toBeInTheDocument()
  })

  it('goes to the setup screen when the server says the household is no longer theirs', async () => {
    const { services } = await visit()
    services.households.getMine = async () => null
    renderApp(services)
    expect(await screen.findByLabelText('Invitation code')).toBeInTheDocument()
    expect(Object.keys(localStorage).filter((k) => k.startsWith('cache:household:'))).toEqual([])
  })

  it('a settings field follows the server when its answer differs from the phone\'s copy', async () => {
    const { services } = await visit()
    const mine = (await services.households.getMine())!
    let answer: (m: typeof mine) => void = () => undefined
    services.households.getMine = () => new Promise((resolve) => (answer = resolve))
    renderApp(services, '/more/food')
    const field = await screen.findByLabelText('Dietary preference')
    expect(field).toHaveValue(mine.household.dietaryPreference ?? '')
    await act(async () => answer({ ...mine, household: { ...mine.household, dietaryPreference: 'no nuts' } }))
    await waitFor(() => expect(field).toHaveValue('no nuts'))
  })

  it('an error while a screen is in use keeps the screen and what was typed', async () => {
    const { services } = await visit()
    let fail: (e: Error) => void = () => undefined
    services.households.getMine = () => new Promise((_, reject) => (fail = reject))
    renderApp(services, '/inventory/new')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Typed text' } })
    await act(async () => fail(new ServiceError('unknown')))
    expect(screen.getByLabelText('Name')).toHaveValue('Typed text')
  })

  it('½ left tapped on the old copy waits for the server: another phone’s date and amount are kept', async () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [{ id: 'c', name: 'Cheddar', category: 'dairy', location: 'fridge', quantity: 1, unit: 'block', expiresOn: '2027-06-01', expiryEstimated: true }],
    })
    const { services, state } = fake
    const view = renderApp(services, '/inventory')
    await screen.findByText('Cheddar')
    view.unmount()
    // Meanwhile, on another phone: the real date is typed, and there are 3.
    Object.assign(state.items[0], { expiresOn: '2027-02-24', expiryEstimated: false, quantity: 3 })
    const list = services.inventory.list
    let answer: () => void = () => undefined
    services.inventory.list = async (id) => {
      await new Promise<void>((resolve) => (answer = resolve))
      return list(id)
    }
    services.inventory.subscribe = () => () => undefined
    const update = vi.spyOn(services.inventory, 'update')
    renderApp(services, '/inventory')
    fireEvent.click(await screen.findByRole('button', { name: 'Used or thrown out: Cheddar' }))
    fireEvent.click(screen.getByRole('button', { name: '½ left' }))
    await act(async () => undefined)
    expect(update).not.toHaveBeenCalled()
    await act(async () => answer())
    await waitFor(() => expect(update).toHaveBeenCalledWith('c', { quantity: 1.5 }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(state.items[0]).toMatchObject({ quantity: 3, expiresOn: '2027-02-24', expiryEstimated: false, openedOn: null }))
  })
})
