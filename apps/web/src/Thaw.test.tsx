// The evening "take it out of the freezer" alert (owner request 2026-12-23): its setting, and
// the plan the Android app is given. The foods themselves: supabase/functions/_shared/push/thaw.test.ts.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import i18n from './i18n'
import { planAlerts, type PlannedAlert, type ThawPlan } from './lib/androidAlerts'
import { todayIso } from './lib/inventory'
import type { PushDevice } from './lib/push'
import type { PlannedMeal, SavedRecipe } from './services/types'
import { createFakeServices, fakeItem, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

const PHONE = { endpoint: 'https://push.example.test/phone-thaw', p256dh: 'p', auth: 'a' }
const alertsOn: PushDevice = {
  support: () => 'ok',
  permission: () => 'granted',
  requestPermission: async () => 'granted',
  current: async () => PHONE,
  subscribe: async () => PHONE,
  unsubscribe: async () => PHONE.endpoint,
  onPermissionChange: () => () => undefined,
}
const EAT = 'Ask me in the evening if we ate anything from the inventory'
const THAW = 'Tell me what to take out of the freezer for tomorrow'

const isoIn = (days: number) => {
  const now = new Date()
  return todayIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days))
}
const chicken = fakeItem({ id: 'c', name: 'Chicken', category: 'meat', location: 'freezer' })
const curry: SavedRecipe = {
  id: 's1', starred: false, createdAt: '2026-12-01T00:00:00Z', lastCookedAt: null, plannedUntil: null,
  recipe: fakeRecipe({ title: 'Chicken curry', ingredients: [{ name: 'Chicken', quantity: null, status: 'missing', itemId: null }] }),
}
const planned = (day: string): PlannedMeal => ({ id: `p-${day}`, day, savedId: 's1', meal: 'supper', leftovers: false })

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

describe('the thaw alert setting', () => {
  const open = () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.pushAddresses = [PHONE]
    return fake
  }

  it('turns on and off, sharing the evening time with the other reminder', async () => {
    const fake = open()
    renderApp(fake.services, '/more/alerts', alertsOn)
    const box = await screen.findByRole('checkbox', { name: THAW })
    expect(box).not.toBeChecked()
    expect(screen.queryByLabelText('Reminder time')).not.toBeInTheDocument()
    fireEvent.click(box)
    await waitFor(() => expect(fake.state.profile.thawReminder).toBe(true))
    expect(fake.state.profile.eatReminder).toBe(false)
    fireEvent.change(screen.getByLabelText('Reminder time'), { target: { value: '20:30' } })
    await waitFor(() => expect(fake.state.profile.eatReminderTime).toBe('20:30'))
    // Both on: still one time; both off: none.
    fireEvent.click(screen.getByRole('checkbox', { name: EAT }))
    await waitFor(() => expect(fake.state.profile.eatReminder).toBe(true))
    expect(screen.getAllByLabelText('Reminder time')).toHaveLength(1)
    fireEvent.click(box)
    await waitFor(() => expect(fake.state.profile.thawReminder).toBe(false))
    expect(screen.getByLabelText('Reminder time')).toBeInTheDocument()
  })

  it('a profile kept from before, without the setting, reads as off', async () => {
    const fake = open()
    delete (fake.state.profile as { thawReminder?: boolean }).thawReminder
    renderApp(fake.services, '/more/alerts', alertsOn)
    expect(await screen.findByRole('checkbox', { name: THAW })).not.toBeChecked()
    expect(screen.queryByLabelText('Reminder time')).not.toBeInTheDocument()
  })

  it('More shows the evening time when only this one is on', async () => {
    const fake = open()
    fake.state.profile = { ...fake.state.profile, thawReminder: true }
    renderApp(fake.services, '/more', alertsOn)
    expect(await screen.findByText(/^On for this phone · Morning 8:00\sAM · Evening 7:30\sPM$/)).toBeInTheDocument()
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = open()
    fake.state.profile = { ...fake.state.profile, preferredLanguage: 'fr-CA' }
    renderApp(fake.services, '/more/alerts', alertsOn)
    expect(await screen.findByRole('checkbox', { name: 'Me dire quoi sortir du congélateur pour demain' })).not.toBeChecked()
  })
})

describe('the Android app’s plan', () => {
  const now = new Date(2026, 11, 19, 7, 0)
  const at = (day: number) => new Date(2026, 11, day, 19, 30).getTime()
  const thaw = (day: string, over: Partial<ThawPlan> = {}): ThawPlan => ({ time: '19:30', plan: [planned(day)], saved: [curry], items: [chicken], ...over })
  const plan = (t: ThawPlan, eat: string | null = null, language = 'en') => planAlerts(i18n.getFixedT(language), [], '08:00', 1, now, eat, t)

  it('the evening before the meal, and only then', () => {
    expect(plan(thaw('2026-12-22'))).toEqual([{ at: at(21), title: 'Take out of the freezer tonight', body: 'Chicken, for tomorrow: Chicken curry.', url: '/recipes/week' }])
    expect(plan(thaw('2026-12-22', { household: 'Chalet' }), null, 'fr-CA')).toEqual([
      { at: at(21), title: 'À sortir du congélateur ce soir', body: 'Chicken (Chalet), pour demain\u00a0: Chicken curry.', url: '/recipes/week' },
    ])
  })

  it('nothing frozen, nothing planned', () => {
    expect(plan(thaw('2026-12-22', { items: [{ ...chicken, location: 'fridge' }] }))).toEqual([])
    expect(plan(thaw('2026-12-22', { plan: [] }))).toEqual([])
  })

  it('with the other reminder on the same evening, one alert says both', () => {
    const alerts = plan(thaw('2026-12-22'), '19:30')
    expect(alerts).toHaveLength(14)
    expect(alerts.filter((a) => a.at === at(21))).toEqual([
      { at: at(21), title: 'Take out of the freezer tonight', body: 'Chicken, for tomorrow: Chicken curry.\nDid you eat anything from the inventory today? Tap to update it.', url: '/eaten' },
    ])
    expect(alerts[0].title).toBe('Did you eat anything from the inventory today?')
  })
})

describe('the Android app is given the plan', () => {
  let plans: PlannedAlert[][] = []
  beforeEach(() => {
    plans = []
    localStorage.setItem('androidAlertsOn', '1')
    const w = window as { KitchenAndroid?: object; KitchenAndroidKey?: string }
    w.KitchenAndroidKey = 'k'
    w.KitchenAndroid = { alertsPermission: () => 'granted', setAlerts: (_key: string, plan: string) => plans.push(JSON.parse(plan) as PlannedAlert[]) }
  })
  afterEach(() => {
    const w = window as { KitchenAndroid?: object; KitchenAndroidKey?: string }
    delete w.KitchenAndroid
    delete w.KitchenAndroidKey
  })

  const setup = () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [chicken] })
    fake.state.profile = { ...fake.state.profile, thawReminder: true, eatReminderTime: '23:00' }
    fake.state.savedRecipes = [curry]
    fake.state.mealPlan = [planned(isoIn(3))]
    return fake
  }

  it('from the week plan, the saved recipes and the inventory', async () => {
    renderApp(setup().services, '/more')
    await waitFor(() => expect(plans.at(-1)?.map((a) => a.body)).toEqual(['Chicken, for tomorrow: Chicken curry.']), { timeout: 5000 })
  })

  it('with the week plan not loaded, the plan already in the app stays', async () => {
    const fake = setup()
    let asked = false
    fake.services.recipes.plan = async () => {
      asked = true
      throw new Error('offline')
    }
    renderApp(fake.services, '/more')
    await screen.findByRole('link', { name: /Expiry alerts/ })
    await waitFor(() => expect(asked).toBe(true))
    await act(async () => void (await new Promise((r) => setTimeout(r, 100))))
    expect(plans).toEqual([])
  })
})
