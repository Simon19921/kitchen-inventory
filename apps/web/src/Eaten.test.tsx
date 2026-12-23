// The evening reminder (owner request 2026-12-19, docs/PLANS-LEFTOVERS.md part 2): the setting,
// the offer after "I made it", the Home line, the "Anything to update?" screen and the Android plan.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { EAT_SEEN, eatenOperations, eatenOrder, eatLineDue, formatTime } from './lib/eaten'
import { todayIso } from './lib/inventory'
import { planAlerts } from './lib/androidAlerts'
import type { PushDevice } from './lib/push'
import type { PushAddress } from './services/types'
import { createFakeServices, fakeItem, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

const PHONE: PushAddress = { endpoint: 'https://push.example.test/phone-eat', p256dh: 'p', auth: 'a' }
/** A phone whose alerts are on. */
const alertsOn: PushDevice = {
  support: () => 'ok',
  permission: () => 'granted',
  requestPermission: async () => 'granted',
  current: async () => PHONE,
  subscribe: async () => PHONE,
  unsubscribe: async () => PHONE.endpoint,
  onPermissionChange: () => () => undefined,
}

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})
afterEach(() => vi.useRealTimers())

describe('eaten: what to show and what to save', () => {
  it('leftovers first, then the fridge, then the other places; used-up food left out; search', () => {
    const items = [
      fakeItem({ id: 'rice', name: 'Rice', location: 'pantry' }),
      fakeItem({ id: 'milk', name: 'Milk', location: 'fridge', expiresOn: '2026-12-30' }),
      fakeItem({ id: 'yog', name: 'Yogurt', location: 'fridge', expiresOn: '2026-12-22' }),
      fakeItem({ id: 'chili', name: 'Leftovers: Chili', category: 'leftovers', location: 'fridge', expiresOn: '2026-12-23' }),
      fakeItem({ id: 'gone', name: 'Old cheese', location: 'fridge', status: 'used_up' }),
    ]
    expect(eatenOrder(items, '').map((i) => i.id)).toEqual(['chili', 'yog', 'milk', 'rice'])
    expect(eatenOrder(items, 'YOG').map((i) => i.id)).toEqual(['yog'])
  })

  it('all of it is used up; an amount left updates; 0 removes; empty or the same amount changes nothing', () => {
    const milk = fakeItem({ id: 'milk', name: 'Milk', quantity: 2, unit: 'L' })
    const ham = fakeItem({ id: 'ham', name: 'Ham', quantity: 300, unit: 'g' })
    const eggs = fakeItem({ id: 'eggs', name: 'Eggs', quantity: 6 })
    const bread = fakeItem({ id: 'bread', name: 'Bread', quantity: 1 })
    const jam = fakeItem({ id: 'jam', name: 'Jam', quantity: 1 })
    const inventory = [milk, ham, eggs, bread, jam]
    const ops = eatenOperations(
      [
        { item: milk, all: true, leftText: '' },
        { item: ham, all: false, leftText: '150' },
        { item: eggs, all: false, leftText: '0' },
        { item: bread, all: false, leftText: '' },
        { item: jam, all: false, leftText: '1' },
        // Removed on another phone meanwhile: left alone.
        { item: fakeItem({ id: 'gone', name: 'Gone' }), all: true, leftText: '' },
      ],
      inventory,
    )
    expect(ops).toEqual([
      { kind: 'remove', source: 'milk', id: 'milk', as: 'used' },
      { kind: 'update', source: 'ham', id: 'ham', patch: { quantity: 150 } },
      { kind: 'remove', source: 'eggs', id: 'eggs', as: 'used' },
    ])
  })

  it('the Home line: reminder on, after its time, until the screen is opened today', () => {
    const on = { eatReminder: true, eatReminderTime: '19:30' }
    const evening = new Date(2026, 11, 20, 19, 45)
    expect(eatLineDue(on, null, evening)).toBe(true)
    expect(eatLineDue(on, null, new Date(2026, 11, 20, 19, 0))).toBe(false)
    expect(eatLineDue(on, todayIso(evening), evening)).toBe(false)
    expect(eatLineDue(on, '2026-12-19', evening)).toBe(true)
    expect(eatLineDue({ ...on, eatReminder: false }, null, evening)).toBe(false)
    expect(eatLineDue(null, null, evening)).toBe(false)
  })

  it('times are written the way the language writes them', () => {
    expect(formatTime('19:30', 'en')).toMatch(/^7:30\sPM$/)
    expect(formatTime('19:30', 'fr-CA')).toMatch(/^19\sh\s30$/)
  })
})

describe('eaten: the Android plan', () => {
  const now = new Date(2026, 11, 20, 12, 0)
  const t = i18n.getFixedT('en')

  it('adds the reminder each evening when it is on, in time order; none when it is off', () => {
    const milk = { ...fakeItem({ id: 'm', name: 'Milk', expiresOn: '2026-12-21' }) }
    const plan = planAlerts(t, [milk], '08:00', 1, now, '19:30')
    expect(plan[0]).toEqual({ at: new Date(2026, 11, 20, 19, 30).getTime(), title: 'Did you eat anything from the inventory today?', body: 'Tap to update it.', url: '/eaten' })
    expect(plan[1].at).toBe(new Date(2026, 11, 21, 8, 0).getTime())
    expect(plan.filter((a) => a.url === '/eaten')).toHaveLength(14)
    expect(plan.map((a) => a.at)).toEqual([...plan.map((a) => a.at)].sort((a, b) => a - b))
    expect(planAlerts(t, [milk], '08:00', 1, now).filter((a) => a.url === '/eaten')).toEqual([])
    // Already past today: from tomorrow.
    expect(planAlerts(t, [], '08:00', 1, new Date(2026, 11, 20, 20, 0), '19:30')[0].at).toBe(new Date(2026, 11, 21, 19, 30).getTime())
  })
})

describe('eaten: the setting and the offer', () => {
  it('More → Expiry alerts: turn the evening reminder on and pick its time', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.pushAddresses = [PHONE]
    renderApp(fake.services, '/more/alerts', alertsOn)
    const box = await screen.findByRole('checkbox', { name: 'Ask me in the evening if we ate anything from the inventory' })
    expect(box).not.toBeChecked()
    expect(screen.queryByLabelText('Reminder time')).not.toBeInTheDocument()
    fireEvent.click(box)
    await waitFor(() => expect(fake.state.profile.eatReminder).toBe(true))
    const time = screen.getByLabelText('Reminder time')
    expect(time).toHaveValue('19:30')
    fireEvent.change(time, { target: { value: '20:30' } })
    await waitFor(() => expect(fake.state.profile.eatReminderTime).toBe('20:30'))
  })

  it('More shows the morning and evening times beside Expiry alerts', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.pushAddresses = [PHONE]
    fake.state.profile = { ...fake.state.profile, eatReminder: true, eatReminderTime: '20:00' }
    renderApp(fake.services, '/more', alertsOn)
    expect(await screen.findByText(/^On for this phone · Morning 8:00\sAM · Evening 8:00\sPM$/)).toBeInTheDocument()
  })

  const cook = (device: PushDevice) => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'rice', name: 'Rice', quantity: 2, unit: 'kg', location: 'pantry' }] })
    fake.state.pushAddresses = [PHONE]
    fake.state.recipeAnswers = [[fakeRecipe({ title: 'Rice bowl', ingredients: [{ name: 'Rice', quantity: '1 kg', status: 'have', itemId: 'rice' }] })]]
    renderApp(fake.services, '/recipes', device)
    return fake
  }
  const madeIt = async () => {
    const card = await screen.findByRole('article', { name: 'Rice bowl' })
    fireEvent.click(within(card).getByRole('button', { name: 'I made it' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Update the inventory' }))
    await within(card).findByText('Inventory updated: 1 item.')
    return card
  }

  it('after “I made it”, offers the reminder once on a phone with alerts on', async () => {
    const fake = cook(alertsOn)
    const card = await madeIt()
    expect(await within(card).findByText('Want a reminder in the evening to update what you ate?')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Turn on the reminder' }))
    expect(await within(card).findByText(/^The evening reminder is on, at 7:30\sPM\./)).toBeInTheDocument()
    expect(fake.state.profile.eatReminder).toBe(true)
    expect(localStorage.getItem('eat:offered')).toBe('1')
  })

  it('not again once offered, and not on a phone without alerts', async () => {
    localStorage.setItem('eat:offered', '1')
    const first = cook(alertsOn)
    const card = await madeIt()
    expect(within(card).queryByText('Want a reminder in the evening to update what you ate?')).not.toBeInTheDocument()
    expect(first.state.profile.eatReminder).toBe(false)
    cleanup()
    localStorage.clear()
    // This test browser has no alerts: no offer, and nothing marked as offered.
    cook({ ...alertsOn, support: () => 'unsupported' })
    const again = await madeIt()
    expect(within(again).queryByText('Want a reminder in the evening to update what you ate?')).not.toBeInTheDocument()
    expect(localStorage.getItem('eat:offered')).toBeNull()
  })
})

describe('eaten: the screen', () => {
  const open = (path = '/eaten') => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'ham', name: 'Ham', quantity: 300, unit: 'g', location: 'fridge' },
        { id: 'chili', name: 'Leftovers: Chili', category: 'leftovers', quantity: 2, unit: 'portion', location: 'fridge' },
        { id: 'chips', name: 'Chips', quantity: 1, location: 'pantry' },
      ],
    })
    renderApp(fake.services, path)
    return fake
  }

  it('three answers: type it, pick from the inventory, nothing to update', async () => {
    open()
    expect(await screen.findByRole('heading', { name: 'Anything to update?' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Type it/ })).toHaveAttribute('href', '/inventory/update')
    fireEvent.click(screen.getByRole('button', { name: 'Nothing to update' }))
    expect(await screen.findByRole('heading', { name: /^Welcome/ })).toBeInTheDocument()
  })

  it('pick: leftovers first; all of it or what is left; nothing saved before Update', async () => {
    const fake = open()
    fireEvent.click(await screen.findByRole('button', { name: /^Pick from the inventory/ }))
    const list = await screen.findByRole('region', { name: 'What did you eat?' })
    const names = within(list).getAllByRole('checkbox').map((c) => c.closest('label')!.textContent)
    expect(names[0]).toMatch(/^Leftovers: Chili/)
    expect(names[2]).toMatch(/^Chips/)
    const update = within(list).getByRole('button', { name: 'Update the inventory' })
    expect(update).toBeDisabled()

    fireEvent.click(within(list).getByRole('checkbox', { name: /^Leftovers: Chili/ }))
    fireEvent.click(within(list).getByRole('checkbox', { name: /^Ham/ }))
    const ham = within(list).getByRole('radiogroup', { name: 'Amount eaten: Ham' })
    fireEvent.click(within(ham).getByRole('radio', { name: 'Some of it' }))
    fireEvent.change(within(list).getByLabelText('Left (g)'), { target: { value: 'abc' } })
    expect(within(list).getByRole('alert')).toHaveTextContent('Enter a number')
    expect(update).toBeDisabled()
    fireEvent.change(within(list).getByLabelText('Left (g)'), { target: { value: '100' } })
    expect(fake.state.items).toHaveLength(3)

    fireEvent.click(update)
    expect(await screen.findByText('Inventory updated: 2 items.')).toBeInTheDocument()
    expect(fake.state.items.map((i) => [i.name, i.quantity])).toEqual([
      ['Ham', 100],
      ['Chips', 1],
    ])
    expect(fake.state.outcomes.used).toBe(1)
  })

  it('search narrows the list', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: /^Pick from the inventory/ }))
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Search the inventory' }), { target: { value: 'chip' } })
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search the inventory' }), { target: { value: 'zzz' } })
    expect(screen.getByText('No food matches this search.')).toBeInTheDocument()
  })

  it('Home shows the line after the reminder time; opening the screen answers it for today', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.profile = { ...fake.state.profile, eatReminder: true, eatReminderTime: '12:00' }
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 20, 20, 0))
    renderApp(fake.services, '/')
    const line = await screen.findByRole('link', { name: /Anything eaten from the inventory today\?/ })
    expect(line).toHaveAttribute('href', '/eaten')
    fireEvent.click(line)
    expect(await screen.findByRole('heading', { name: 'Anything to update?' })).toBeInTheDocument()
    expect(localStorage.getItem(EAT_SEEN)).toBe('2026-12-20')
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    open()
    expect(await screen.findByRole('heading', { name: 'Quelque chose à mettre à jour\u00a0?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Choisir dans l’inventaire/ }))
    // The list comes once the inventory is loaded.
    fireEvent.click(await screen.findByRole('checkbox', { name: /^Ham/ }))
    expect(screen.getByRole('radio', { name: 'Tout' })).toBeChecked()
  })
})
