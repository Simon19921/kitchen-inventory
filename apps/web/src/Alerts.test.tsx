// M4: expiry alerts on this phone (Settings, the Inventory question, sign-out) and the alert screen.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import i18n from './i18n'
import { todayIso } from './lib/inventory'
import type { PushDevice, PushPermission, PushSupport } from './lib/push'
import { ServiceError, type PushAddress } from './services/types'
import { createFakeServices, FAKE_PUSH_KEY, fakeItem } from './test/fakeServices'
import { renderApp } from './test/render'

const isoIn = (days: number) => {
  const d = new Date()
  return todayIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days))
}
const PHONE: PushAddress = { endpoint: 'https://push.example.test/phone-1', p256dh: 'p', auth: 'a' }

/** A phone: `answer` is what the person picks when the phone asks. */
function fakeDevice(o: { support?: PushSupport; permission?: PushPermission; answer?: PushPermission; subscribed?: boolean } = {}) {
  const d = {
    supportValue: o.support ?? ('ok' as PushSupport),
    permissionValue: o.permission ?? ('default' as PushPermission),
    address: o.subscribed ? PHONE : (null as PushAddress | null),
    asked: 0,
    keyUsed: null as string | null,
  }
  const device: PushDevice = {
    support: () => d.supportValue,
    permission: () => d.permissionValue,
    requestPermission: async () => {
      d.asked++
      const answer = o.answer ?? 'granted'
      if (answer !== 'default') d.permissionValue = answer
      return answer
    },
    current: async () => d.address,
    subscribe: async (key) => {
      d.keyUsed = key
      d.address = PHONE
      return PHONE
    },
    unsubscribe: async () => {
      const e = d.address?.endpoint ?? null
      d.address = null
      return e
    },
    onPermissionChange: () => () => undefined,
  }
  return { device, d }
}

function setup(o: Parameters<typeof fakeDevice>[0] = {}, items = [fakeItem({ id: 'm', name: 'Milk', expiresOn: isoIn(1) })]) {
  const fake = createFakeServices({ signedIn: true, household: true, items })
  const phone = fakeDevice(o)
  if (o.subscribed) fake.state.pushAddresses = [PHONE]
  return { ...fake, ...phone }
}

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

describe('Settings: expiry alerts', () => {
  it('turns alerts on: asks the phone, saves it with the server key and the phone’s time zone', async () => {
    const { services, state, device, d } = setup()
    renderApp(services, '/more/alerts', device)
    expect(await screen.findByText(/^Off\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Turn on alerts' }))
    expect(await screen.findByText(/^On\./)).toBeInTheDocument()
    expect(d.asked).toBe(1)
    expect(d.keyUsed).toBe(FAKE_PUSH_KEY)
    expect(state.pushAddresses).toEqual([PHONE])
    expect(state.profile.timeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
  })

  it('explains how to unblock when the person said no', async () => {
    const { services, state, device } = setup({ answer: 'denied' })
    renderApp(services, '/more/alerts', device)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on alerts' }))
    expect(await screen.findByText('Notifications are blocked for this app on this phone.')).toBeInTheDocument()
    expect(screen.getByText(/open the phone’s Settings/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Turn on alerts' })).not.toBeInTheDocument()
    expect(state.pushAddresses).toEqual([])
  })

  it('a server that fails is not called a lost connection; the details show what failed', async () => {
    const { services, state, device } = setup()
    renderApp(services, '/more/alerts', device)
    const button = await screen.findByRole('button', { name: 'Turn on alerts' })
    state.offline = true // the fake's calls fail like an unreachable server, while the phone is online
    fireEvent.click(button)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The app’s server could not turn on alerts.')
    expect(alert).toHaveTextContent('Details: network')
    expect(alert).not.toHaveTextContent('No connection')
  })

  it('a browser whose alerts the server refuses is not left saying "On"', async () => {
    const { services, device, d } = setup()
    services.push.save = async () => {
      throw new ServiceError('invalid_endpoint')
    }
    renderApp(services, '/more/alerts', device)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on alerts' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This browser can’t show alerts.')
    expect(d.address).toBeNull()
  })

  it('says when the phone’s own push service fails, with the details', async () => {
    const { services, device } = setup()
    device.subscribe = async () => {
      throw new DOMException('Registration failed - push service error', 'AbortError')
    }
    renderApp(services, '/more/alerts', device)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on alerts' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('This phone could not sign up for alerts.')
    expect(alert).toHaveTextContent('Details: AbortError: Registration failed - push service error')
  })

  it('a question closed without an answer is not a no: it can be asked again', async () => {
    const { services, device, d } = setup({ answer: 'default' })
    renderApp(services, '/more/alerts', device)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on alerts' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('choose “Allow”')
    fireEvent.click(screen.getByRole('button', { name: 'Turn on alerts' }))
    await waitFor(() => expect(d.asked).toBe(2))
  })

  it('when on: a test, the morning time and days before, and turning off', async () => {
    const { services, state, device } = setup({ permission: 'granted', subscribed: true })
    renderApp(services, '/more/alerts', device)
    fireEvent.click(await screen.findByRole('button', { name: 'Send a test now' }))
    expect(await screen.findByText(/^Sent\./)).toBeInTheDocument()
    expect(state.pushTests).toBe(1)

    fireEvent.change(screen.getByLabelText('Morning alert time'), { target: { value: '07:30' } })
    await waitFor(() => expect(state.profile.notifyTime).toBe('07:30'))
    const days = screen.getByLabelText('Alert me')
    expect(days).toHaveDisplayValue('2 days before')
    fireEvent.change(days, { target: { value: '0' } })
    await waitFor(() => expect(state.profile.notifyDaysBefore).toBe(0))
    expect(days).toHaveDisplayValue('On the day it expires')

    fireEvent.click(screen.getByRole('button', { name: 'Turn off on this phone' }))
    expect(await screen.findByText(/^Off\./)).toBeInTheDocument()
    expect(state.pushAddresses).toEqual([])
    expect(screen.queryByLabelText('Morning alert time')).not.toBeInTheDocument()
  })

  it('a test to a phone the server no longer has says to turn alerts on again', async () => {
    const { services, state, device } = setup({ permission: 'granted', subscribed: true })
    renderApp(services, '/more/alerts', device)
    const button = await screen.findByRole('button', { name: 'Send a test now' })
    await waitFor(() => expect(state.pushAddresses).toHaveLength(1)) // saved again on opening
    state.pushAddresses = [] // then forgotten by the server
    fireEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('no longer works')
  })

  it('says what to do on a browser without alerts, and on an iPhone outside the installed app', async () => {
    const a = setup({ support: 'unsupported' })
    const { unmount } = renderApp(a.services, '/more/alerts', a.device)
    expect(await screen.findByText(/This browser can’t show alerts/)).toBeInTheDocument()
    unmount()
    const b = setup({ support: 'ios_needs_install' })
    renderApp(b.services, '/more/alerts', b.device)
    expect(await screen.findByText(/On iPhone, alerts work only in the installed app/)).toBeInTheDocument()
  })

  it('in the Android app (no alerts in its WebView), points to the app installed from Chrome', async () => {
    ;(window as { KitchenAndroid?: object }).KitchenAndroid = {}
    try {
      const a = setup({ support: 'unsupported' })
      renderApp(a.services, '/more/alerts', a.device)
      expect(await screen.findByText(/The Android app can’t show alerts/)).toBeInTheDocument()
    } finally {
      delete (window as { KitchenAndroid?: object }).KitchenAndroid
    }
    expect(screen.queryByRole('button', { name: 'Turn on alerts' })).not.toBeInTheDocument()
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const { services, device } = setup({ permission: 'granted', subscribed: true })
    renderApp(services, '/more/alerts', device)
    expect(await screen.findByRole('heading', { name: 'Alertes d’expiration' })).toBeInTheDocument()
    expect(await screen.findByLabelText('M’avertir')).toHaveDisplayValue('2 jours avant')
  })

  it('signing out stops this person’s alerts on this phone', async () => {
    const { services, state, device, d } = setup({ permission: 'granted', subscribed: true })
    renderApp(services, '/more/account', device)
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(state.session).toBeNull())
    expect(state.pushAddresses).toEqual([])
    expect(d.address).toBeNull()
  })

  it('signing out closes the alerts still on screen: they name the food', async () => {
    const shown = { close: vi.fn() }
    const worker = Object.assign(new EventTarget(), { getRegistration: async () => ({ getNotifications: async () => [shown] }) })
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: worker })
    try {
      const { services, state, device } = setup({ permission: 'granted', subscribed: true })
      renderApp(services, '/more/account', device)
      const out = await screen.findByRole('button', { name: 'Sign out' })
      expect(shown.close).not.toHaveBeenCalled()
      fireEvent.click(out)
      await waitFor(() => expect(state.session).toBeNull())
      await waitFor(() => expect(shown.close).toHaveBeenCalled())
    } finally {
      delete (navigator as { serviceWorker?: unknown }).serviceWorker
    }
  })

  it('signing out gives up with a message when the server never answers', async () => {
    const { services, state, device } = setup({ permission: 'granted', subscribed: true })
    renderApp(services, '/more/account', device)
    const out = await screen.findByRole('button', { name: 'Sign out' })
    services.profiles.getMine = () => new Promise(() => undefined)
    vi.useFakeTimers()
    try {
      fireEvent.click(out)
      await act(() => vi.advanceTimersByTimeAsync(9000))
      expect(screen.getByRole('alert')).toHaveTextContent(i18n.t('errors.network'))
      expect(state.session).not.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('opening the app with alerts on saves this phone again', async () => {
    const { services, state, device } = setup({ permission: 'granted', subscribed: true })
    state.pushAddresses = []
    renderApp(services, '/', device)
    await waitFor(() => expect(state.pushAddresses).toEqual([PHONE]))
  })
})

describe('Inventory: the alerts question', () => {
  it('asks once there is food with a date; “Not now” is remembered on this phone', async () => {
    const { services, device } = setup()
    const { unmount } = renderApp(services, '/inventory', device)
    expect(await screen.findByRole('heading', { name: 'Get an alert before food expires?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('heading', { name: 'Get an alert before food expires?' })).not.toBeInTheDocument()
    unmount()
    renderApp(services, '/inventory', device)
    await screen.findByText('Milk')
    expect(screen.queryByRole('heading', { name: 'Get an alert before food expires?' })).not.toBeInTheDocument()
  })

  it('asks in French', async () => {
    const { services, device } = setup()
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(services, '/inventory', device)
    expect(await screen.findByRole('heading', { name: 'Une alerte avant l’expiration\u00a0?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Activer' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pas maintenant' })).toBeInTheDocument()
    await act(() => i18n.changeLanguage('en'))
  })

  it('turns alerts on from the card', async () => {
    const { services, state, device } = setup()
    renderApp(services, '/inventory', device)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }))
    expect(await screen.findByText(/Alerts are on/)).toBeInTheDocument()
    expect(state.pushAddresses).toEqual([PHONE])
  })

  it('does not ask without dated food, when alerts are on, or when blocked', async () => {
    for (const o of [{}, { permission: 'granted' as const, subscribed: true }, { permission: 'denied' as const }]) {
      const items = Object.keys(o).length === 0 ? [fakeItem({ name: 'Rice' })] : undefined
      const { services, device } = setup(o, items)
      const { unmount } = renderApp(services, '/inventory', device)
      await screen.findByText(items ? 'Rice' : 'Milk')
      await act(async () => undefined)
      expect(screen.queryByRole('heading', { name: 'Get an alert before food expires?' })).not.toBeInTheDocument()
      unmount()
    }
  })
})

describe('The alert screen (from a notification)', () => {
  const items = [
    fakeItem({ id: 'a', name: 'Lettuce', expiresOn: isoIn(2), category: 'produce' }),
    fakeItem({ id: 'b', name: 'Milk', expiresOn: isoIn(0), category: 'dairy' }),
    fakeItem({ id: 'c', name: 'Rice' }),
  ]

  it('one item: its name, days left, View item and Dismiss', async () => {
    const { services, device } = setup({}, items)
    renderApp(services, '/alert?items=a', device)
    expect(await screen.findByRole('heading', { name: 'Lettuce is expiring soon!' })).toBeInTheDocument()
    expect(screen.getByText('Expires in 2 days')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View item' })).toHaveAttribute('href', '/inventory/a')
    expect(screen.getByRole('link', { name: 'See Chef Popote’s ideas' })).toHaveAttribute('href', '/recipes?use=a')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(await screen.findByRole('heading', { level: 1, name: /Welcome/ })).toBeInTheDocument()
  })

  it('several items: soonest first, each linked, and View all', async () => {
    const { services, device } = setup({}, items)
    renderApp(services, '/alert?items=a,b,gone', device)
    expect(await screen.findByRole('heading', { name: '2 items expire soon' })).toBeInTheDocument()
    const links = screen.getAllByRole('link').filter((l) => l.getAttribute('href')?.startsWith('/inventory/'))
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/inventory/b', '/inventory/a'])
    expect(screen.getByRole('link', { name: 'View all' })).toHaveAttribute('href', '/inventory')
  })

  it('food already used or removed: nothing to do', async () => {
    const { services, device } = setup({}, items)
    renderApp(services, '/alert?items=gone', device)
    expect(await screen.findByRole('heading', { name: /no longer in the inventory/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'See Chef Popote’s ideas' })).not.toBeInTheDocument()
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const { services, device } = setup({}, items)
    renderApp(services, '/alert?items=b', device)
    expect(await screen.findByRole('heading', { name: 'Milk expire bientôt\u00a0!' })).toBeInTheDocument()
    expect(screen.getByText('Expire aujourd’hui')).toBeInTheDocument()
  })
})
