// An app left open for days: catching up on return, alert language, notification taps, refused
// sessions, and a few actions that looked done when they weren't.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from './i18n'
import type { PushDevice } from './lib/push'
import { ServiceError, type Member, type PushAddress, type Session } from './services/types'
import { createFakeServices, fakeItem } from './test/fakeServices'
import { renderApp } from './test/render'

const PHONE: PushAddress = { endpoint: 'https://push.example.test/phone-1', p256dh: 'p', auth: 'a' }
const alex: Member = { userId: 'u2', displayName: 'Alex', role: 'member' }

function fakeDevice(on = false) {
  const unsubscribe = vi.fn(async () => null as string | null)
  const device: PushDevice = {
    support: () => 'ok',
    permission: () => (on ? 'granted' : 'default'),
    requestPermission: vi.fn(async () => 'granted' as const),
    current: async () => (on ? PHONE : null),
    subscribe: async () => PHONE,
    unsubscribe,
    onPermissionChange: () => () => undefined,
  }
  return { device, unsubscribe }
}

let shift = 0
const realNow = Date.now.bind(Date)

function show(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
}

/** Away for `ms`, then back. */
async function comeBack(ms: number) {
  // On a busy computer the screen can show a moment before the app listens for a return.
  await act(() => new Promise((r) => setTimeout(r, 20)))
  show('hidden')
  shift += ms
  show('visible')
  await act(() => new Promise((r) => setTimeout(r, 0)))
}

beforeEach(async () => {
  localStorage.clear()
  shift = 0
  vi.spyOn(Date, 'now').mockImplementation(() => realNow() + shift)
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  vi.restoreAllMocks()
  delete (document as { visibilityState?: string }).visibilityState
  delete (navigator as { serviceWorker?: unknown }).serviceWorker
})

describe('back on screen: the household', () => {
  it('sees a new member, at most once a minute, and keeps what is being typed', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const getMine = vi.spyOn(fake.services.households, 'getMine')
    renderApp(fake.services, '/more/food')
    const field = await screen.findByLabelText('Dietary preference')
    fireEvent.change(field, { target: { value: 'no nu' } })
    await comeBack(5_000)
    expect(getMine).toHaveBeenCalledTimes(1)
    fake.state.mine!.members = [...fake.state.mine!.members, alex]
    await comeBack(61_000)
    expect(getMine).toHaveBeenCalledTimes(2)
    expect(screen.getByLabelText('Dietary preference')).toBe(field)
    expect(field).toHaveValue('no nu')
  })

  it('keeps what is shown when the server cannot be reached', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/more/household')
    await screen.findAllByText('Chez nous')
    fake.services.households.getMine = vi.fn(async () => {
      throw new ServiceError('network')
    })
    await comeBack(61_000)
    expect(fake.services.households.getMine).toHaveBeenCalled()
    expect(screen.getAllByText('Chez nous').length).toBeGreaterThan(0)
  })

  it('a removed member ends up on the setup screen', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services)
    await screen.findByRole('heading', { name: /Welcome/ })
    fake.state.mine = null
    await comeBack(61_000)
    expect(await screen.findByLabelText('Invitation code')).toBeInTheDocument()
  })
})

describe('back on screen: the lists', () => {
  it('loads the inventory and the shopping list again after more than 20 seconds away', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const inventory = vi.spyOn(fake.services.inventory, 'list')
    const shopping = vi.spyOn(fake.services.shopping, 'list')
    renderApp(fake.services, '/inventory')
    await waitFor(() => expect(inventory).toHaveBeenCalled())
    await act(() => new Promise((r) => setTimeout(r, 0)))
    const before = [inventory.mock.calls.length, shopping.mock.calls.length]
    await comeBack(5_000)
    expect([inventory.mock.calls.length, shopping.mock.calls.length]).toEqual(before)
    fake.state.items = [fakeItem({ id: 'n', name: 'Kiwi' })]
    await comeBack(25_000)
    expect([inventory.mock.calls.length, shopping.mock.calls.length]).toEqual([before[0] + 1, before[1] + 1])
    expect(await screen.findByText('Kiwi')).toBeInTheDocument()
  })
})

describe('the alerts’ language', () => {
  it('is saved at start on a phone with alerts on, and when changed later', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.profile.preferredLanguage = 'fr-CA'
    renderApp(fake.services, '/', fakeDevice(true).device)
    await waitFor(() => expect(fake.state.profile.preferredLanguage).toBe('en'))
    await act(() => i18n.changeLanguage('fr-CA'))
    await waitFor(() => expect(fake.state.profile.preferredLanguage).toBe('fr-CA'))
  })

  it('changed offline, is saved once back online', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const update = vi.spyOn(fake.services.profiles, 'update')
    renderApp(fake.services, '/', fakeDevice(true).device)
    await screen.findByRole('heading', { name: /Welcome/ })
    fake.state.offline = true
    await act(() => i18n.changeLanguage('fr-CA'))
    await waitFor(() => expect(update).toHaveBeenCalledWith({ preferredLanguage: 'fr-CA' }))
    expect(fake.state.profile.preferredLanguage).toBe('en')
    fake.state.offline = false
    act(() => void window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(fake.state.profile.preferredLanguage).toBe('fr-CA'))
  })

  it('is left alone on a phone without alerts', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.profile.preferredLanguage = 'fr-CA'
    renderApp(fake.services, '/', fakeDevice().device)
    await screen.findByRole('heading', { name: /Welcome/ })
    await act(() => new Promise((r) => setTimeout(r, 0)))
    expect(fake.state.profile.preferredLanguage).toBe('fr-CA')
  })
})

describe('a tapped notification, app open', () => {
  it('goes to the screen inside the app and answers; other sites are ignored', async () => {
    const worker = Object.assign(new EventTarget(), { getRegistration: async () => undefined })
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: worker })
    const removed = vi.spyOn(worker, 'removeEventListener')
    const fake = createFakeServices({ signedIn: true, household: true })
    const view = renderApp(fake.services)
    await screen.findByRole('heading', { name: /Welcome/ })
    const answer = vi.fn()
    const send = (url: string) =>
      act(async () => void worker.dispatchEvent(Object.assign(new Event('message'), { data: { type: 'open', url }, ports: [{ postMessage: answer }] })))
    await send('//evil.test/x')
    await send('https://evil.test/x')
    expect(answer).not.toHaveBeenCalled()
    await send('/more/food')
    expect(await screen.findByLabelText('Dietary preference')).toBeInTheDocument()
    expect(answer).toHaveBeenCalledTimes(1)
    view.unmount()
    expect(removed).toHaveBeenCalledWith('message', expect.any(Function))
  })
})

describe('a refused session', () => {
  it('stops this phone’s alerts, without asking for permission', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    let change: (s: Session | null) => void = () => undefined
    fake.services.auth.onSessionChange = (cb) => {
      change = cb
      return () => undefined
    }
    const { device, unsubscribe } = fakeDevice(true)
    renderApp(fake.services, '/', device)
    await screen.findByRole('heading', { name: /Welcome/ })
    expect(unsubscribe).not.toHaveBeenCalled()
    await act(async () => change(null))
    expect(unsubscribe).toHaveBeenCalled()
    expect(device.requestPermission).not.toHaveBeenCalled()
  })
})

describe('actions that failed or were refused', () => {
  it.each([
    ['Remove Alex', 'Remove', 'removeMember'],
    ['Make Alex the owner', 'Make owner', 'setMemberRole'],
  ] as const)('“%s” that fails keeps the panel and its error', async (label, confirm, method) => {
    const fake = createFakeServices({ signedIn: true, household: true, otherMembers: [alex] })
    const call = vi.fn(async () => {
      throw new ServiceError('network')
    })
    fake.services.households[method] = call
    renderApp(fake.services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: /Alex/ }))
    fireEvent.click(screen.getByRole('button', { name: label }))
    const dialog = screen.getByRole('alertdialog', { name: label })
    await act(async () => void fireEvent.click(within(dialog).getByRole('button', { name: confirm })))
    expect(call).toHaveBeenCalled()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: label })).toBeInTheDocument()
  })

  it('deleting accepts the name with another apostrophe, capitals or spaces', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.mine!.household.name = 'Chez l’ami'
    const deleteAll = vi.spyOn(fake.services.households, 'deleteAll')
    renderApp(fake.services, '/more/privacy')
    fireEvent.change(await screen.findByLabelText(/Chez l’ami/), { target: { value: " chez  L'ami " } })
    const button = screen.getByRole('button', { name: 'Delete everything' })
    expect(button).toBeEnabled()
    fireEvent.click(button)
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Yes, delete everything' })))
    expect(deleteAll).toHaveBeenCalledWith('h1', 'Chez l’ami')
  })

  it.each([
    [false, false],
    [true, true],
  ])('“Recipes and list” sees “anything eaten” only when already on (%s), and the freezer one always', async (eatReminder, shown) => {
    const fake = createFakeServices({ signedIn: true, household: true, myRole: 'recipes', otherMembers: [{ ...alex, role: 'owner' }] })
    fake.state.profile.eatReminder = eatReminder
    renderApp(fake.services, '/more/alerts', fakeDevice(true).device)
    await screen.findByLabelText('Days ahead', { exact: false }).catch(() => screen.findByText(/^On\./))
    expect(screen.queryByRole('checkbox', { name: /ate anything/ }) !== null).toBe(shown)
    expect(screen.getByRole('checkbox', { name: /out of the freezer/ })).not.toBeChecked()
  })
})
