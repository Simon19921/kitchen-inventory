import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import i18n from './i18n'
import { todayIso } from './lib/inventory'
import { planAlerts, testNotice, type PlannedAlert } from './lib/androidAlerts'
import { createFakeServices, fakeItem } from './test/fakeServices'
import { renderApp } from './test/render'

const isoIn = (days: number) => {
  const d = new Date()
  return todayIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days))
}
const en = () => i18n.getFixedT('en')
const fr = () => i18n.getFixedT('fr-CA')

type Shown = { title: string; body: string; url: string }

/** The Android app's side (MainActivity.Bridge), with the key it gives its own page. */
function fakeApp(o: { permission?: string; answer?: string; key?: string | null } = {}) {
  const app = { permission: o.permission ?? 'default', asked: 0, plans: [] as PlannedAlert[][], shown: [] as Shown[], keysSeen: new Set<string>() }
  const w = window as { KitchenAndroid?: object; KitchenAndroidKey?: string }
  w.KitchenAndroid = {
    alertsPermission: (key: string) => {
      app.keysSeen.add(key)
      return key === 'k' ? app.permission : 'denied'
    },
    askAlerts: (key: string) => {
      if (key !== 'k') return
      app.asked++
      app.permission = o.answer ?? 'granted'
      setTimeout(() => window.dispatchEvent(new Event('kitchen-alerts-permission')), 0)
    },
    setAlerts: (key: string, plan: string) => {
      app.keysSeen.add(key)
      if (key === 'k') app.plans.push(JSON.parse(plan) as PlannedAlert[])
    },
    showAlert: (key: string, title: string, body: string, url: string) => {
      if (key === 'k') app.shown.push({ title, body, url })
    },
  }
  if (o.key !== null) w.KitchenAndroidKey = 'k'
  return app
}

function lastPlan(app: ReturnType<typeof fakeApp>) {
  return app.plans[app.plans.length - 1]
}

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => {
  const w = window as { KitchenAndroid?: object; KitchenAndroidKey?: string }
  delete w.KitchenAndroid
  delete w.KitchenAndroidKey
})

describe('Android app alerts: the plan', () => {
  const now = new Date(2026, 11, 19, 7, 0)
  const item = (id: string, name: string, expiresOn: string) => fakeItem({ id, name, expiresOn })

  it('one alert a morning at the chosen time, with the same words as web push', () => {
    const plan = planAlerts(en(), [item('m', 'Milk', '2026-12-20'), item('r', 'Rice', '2027-03-01')], '08:00', 1, now)
    expect(plan).toEqual([
      { at: new Date(2026, 11, 19, 8, 0).getTime(), title: 'Milk is expiring soon!', body: 'Expires tomorrow. Chef Popote has ideas for it.', url: '/alert?items=m' },
      { at: new Date(2026, 11, 20, 8, 0).getTime(), title: 'Milk is expiring soon!', body: 'Expires today. Chef Popote has ideas for it.', url: '/alert?items=m' },
    ])
  })

  it('leftovers in the fridge come the day before and on their last day, even with alerts "on the day"', () => {
    const chili = fakeItem({ id: 'c', name: 'Restes : Chili', category: 'leftovers', location: 'fridge', expiresOn: '2026-12-21' })
    const stew = fakeItem({ id: 's', name: 'Restes : Ragoût', category: 'leftovers', location: 'freezer', expiresOn: '2026-12-21' })
    const plan = planAlerts(fr(), [chili, stew], '08:00', 0, now)
    expect(plan).toEqual([
      { at: new Date(2026, 11, 20, 8, 0).getTime(), title: 'Restes : Chili\u00a0: à manger d’ici demain', body: 'Ou congelez-les\u00a0: ils se gardent environ 2 mois.', url: '/alert?items=c' },
      // The frozen stew is ordinary food: on its own day, with the chili's last day.
      { at: new Date(2026, 11, 21, 8, 0).getTime(), title: '2 aliments expirent bientôt', body: expect.stringContaining('Restes : Chili'), url: '/alert?items=c,s' },
    ])
    const alone = planAlerts(en(), [chili], '08:00', 0, now)
    expect(alone.map((a) => a.title)).toEqual(['Restes : Chili: eat by tomorrow', 'Restes : Chili: last day'])
    // Too late to freeze them on the last day.
    expect(alone.map((a) => a.body)).toEqual(['Or freeze them: they keep about 2 months.', 'Eat them today, or throw them out.'])
  })

  it('leftovers dated 2 or more days out read like other food', () => {
    const dish = (expiresOn: string) => fakeItem({ id: 'c', name: 'Chili', category: 'leftovers', location: 'fridge', expiresOn })
    const first = (t: ReturnType<typeof en>, expiresOn: string) => testNotice(t, [dish(expiresOn)], 7, now).title
    expect(['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-26'].map((d) => first(en(), d))).toEqual(['Chili: last day', 'Chili: eat by tomorrow', 'Chili is expiring soon!', 'Chili is expiring soon!'])
    expect(testNotice(en(), [dish('2026-12-21')], 7, now).body).toBe('Expires in 2 days. Chef Popote has ideas for it.')
    expect(testNotice(fr(), [dish('2026-12-26')], 7, now).body).toBe('Expire dans 7 jours. Chef Popote a des idées.')
  })

  it('skips a morning already past, food used up and food without a date', () => {
    const later = new Date(2026, 11, 19, 9, 0)
    const items = [item('m', 'Milk', '2026-12-19'), { ...item('u', 'Used', '2026-12-20'), status: 'used_up' as const }, { ...item('n', 'Salt', '2026-12-20'), expiresOn: null }]
    expect(planAlerts(en(), items, '08:00', 1, later)).toEqual([])
  })

  it('lists four foods and counts the rest, in French too', () => {
    const items = ['A', 'B', 'C', 'D', 'E', 'F'].map((n) => item(n, n, '2026-12-19'))
    const [first] = planAlerts(en(), items, '08:00', 0, now)
    expect(first.title).toBe('6 items expire soon')
    expect(first.body).toBe('A (today), B (today), C (today), D (today) and 2 more. Chef Popote has ideas.')
    expect(first.url).toBe('/alert?items=A,B,C,D,E,F')
    const [premier] = planAlerts(fr(), items.slice(0, 5), '08:00', 0, now)
    expect(premier.title).toBe('5 aliments expirent bientôt')
    expect(premier.body).toBe('A (aujourd’hui), B (aujourd’hui), C (aujourd’hui), D (aujourd’hui) et 1 autre. Chef Popote a des idées.')
    const [deux] = planAlerts(fr(), [item('a', 'Lait', '2026-12-22'), item('b', 'Pain', '2026-12-22')], '08:00', 3, now)
    expect(deux.body).toBe('Lait (dans 3 jours), Pain (dans 3 jours). Chef Popote a des idées.')
  })

  it('a test says alerts work when nothing expires soon', () => {
    expect(testNotice(en(), [], 2, now)).toEqual({ title: 'Expiry alerts work', body: 'Nothing expires in the next 2 days.', url: '/inventory' })
    expect(testNotice(fr(), [], 1, now).body).toBe('Rien n’expire aujourd’hui ni demain.')
    expect(testNotice(en(), [item('m', 'Milk', '2026-12-19')], 1, now).title).toBe('Milk is expiring soon!')
  })
})

describe('Android app alerts: settings', () => {
  function setup() {
    return createFakeServices({ signedIn: true, household: true, items: [fakeItem({ id: 'm', name: 'Milk', expiresOn: isoIn(1) })] })
  }

  it('turns on: asks the phone, then hands the app the plan; Send a test and Turn off work', async () => {
    const app = fakeApp()
    renderApp(setup().services, '/more/alerts')
    expect(await screen.findByText(/^Off\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Turn on alerts' }))
    expect(await screen.findByText(/^On\./)).toBeInTheDocument()
    expect(app.asked).toBe(1)
    expect(screen.getByText(/plans the alerts from the food it saw/)).toBeInTheDocument()
    await waitFor(() => expect(lastPlan(app).length).toBeGreaterThan(0))
    expect(lastPlan(app).every((a) => a.title === 'Milk is expiring soon!' && a.url === '/alert?items=m')).toBe(true)
    expect(app.keysSeen).toEqual(new Set(['k']))

    fireEvent.click(screen.getByRole('button', { name: 'Send a test now' }))
    expect(await screen.findByText('Sent. The alert should show up in a few seconds.')).toBeInTheDocument()
    expect(app.shown).toEqual([{ title: 'Milk is expiring soon!', body: 'Expires tomorrow. Chef Popote has ideas for it.', url: '/alert?items=m' }])

    fireEvent.click(screen.getByRole('button', { name: 'Turn off on this phone' }))
    expect(await screen.findByText(/^Off\./)).toBeInTheDocument()
    expect(lastPlan(app)).toEqual([])
  })

  it('covers every household the person is in, naming where the food is', async () => {
    localStorage.setItem('androidAlertsOn', '1')
    const app = fakeApp({ permission: 'granted' })
    const fake = setup()
    fake.state.others = [{ household: { id: 'h3', name: 'Le chalet', dietaryPreference: null, language: 'fr-CA' }, members: [{ userId: 'u1', displayName: 'Me', role: 'member' }] }]
    fake.state.items = [...fake.state.items, fakeItem({ id: 's', name: 'Maple syrup', householdId: 'h3', expiresOn: isoIn(1) })]
    renderApp(fake.services, '/more/alerts')
    await waitFor(() => expect(lastPlan(app)?.some((a) => a.body.includes('Maple syrup (Le chalet,'))).toBe(true))
    const both = lastPlan(app).find((a) => a.body.includes('Maple syrup'))!
    expect(both.title).toBe('2 items expire soon')
    expect(both.body).toMatch(/^Milk \(.+, (today|tomorrow)\), Maple syrup \(Le chalet, (today|tomorrow)\)\. Chef Popote has ideas\.$|^Maple syrup \(Le chalet, (today|tomorrow)\), Milk \(.+, (today|tomorrow)\)\. Chef Popote has ideas\.$/)
    expect(both.url).toMatch(/items=(m,s|s,m)$/)
  })

  it('with nothing to come, the plan is not empty: that would cancel an alert running late', async () => {
    localStorage.setItem('androidAlertsOn', '1')
    const app = fakeApp({ permission: 'granted' })
    const fake = setup()
    fake.state.items = []
    renderApp(fake.services, '/more/alerts')
    await waitFor(() => expect(lastPlan(app)).toEqual([{ at: 0, title: '', body: '', url: '' }]))
  })

  it('a no from the phone shows how to allow notifications', async () => {
    fakeApp({ answer: 'denied' })
    renderApp(setup().services, '/more/alerts')
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on alerts' }))
    expect(await screen.findByText('Notifications are blocked for this app on this phone.')).toBeInTheDocument()
  })

  it('waits for the app’s key before reading or planning anything', async () => {
    localStorage.setItem('androidAlertsOn', '1')
    const app = fakeApp({ permission: 'granted', key: null })
    renderApp(setup().services, '/more/alerts')
    await screen.findByRole('heading', { name: 'Alerts on this phone' })
    expect(screen.queryByText(/^On\./)).not.toBeInTheDocument()
    expect(app.plans).toEqual([])
    // The food is there, so only the missing key holds the plan back.
    await waitFor(() => expect(localStorage.getItem('cache:inventory:h1')).toContain('Milk'))
    ;(window as { KitchenAndroidKey?: string }).KitchenAndroidKey = 'k'
    act(() => {
      window.dispatchEvent(new Event('kitchen-android-ready'))
    })
    // Longer waits: under a full parallel run the page can take more than a second to settle.
    expect(await screen.findByText(/^On\./, undefined, { timeout: 5000 })).toBeInTheDocument()
    await waitFor(() => expect(lastPlan(app)?.length).toBeGreaterThan(0), { timeout: 5000 })
    expect(app.keysSeen.has('')).toBe(false)
  }, 15_000)

  it('the key given just before the page listens for it is not missed', async () => {
    localStorage.setItem('androidAlertsOn', '1')
    const app = fakeApp({ permission: 'granted', key: null })
    const listen = window.addEventListener.bind(window)
    const spy = vi.spyOn(window, 'addEventListener').mockImplementation((type: string, ...rest: unknown[]) => {
      // The app's signal has just gone by.
      if (type === 'kitchen-android-ready') (window as { KitchenAndroidKey?: string }).KitchenAndroidKey = 'k'
      ;(listen as (...args: unknown[]) => void)(type, ...rest)
    })
    renderApp(setup().services, '/more/alerts')
    expect(await screen.findByText(/^On\./, undefined, { timeout: 3000 })).toBeInTheDocument()
    await waitFor(() => expect(lastPlan(app)?.length).toBeGreaterThan(0))
    spy.mockRestore()
  })

  it('in no household any more: the alerts already planned go, the setting stays', async () => {
    localStorage.setItem('androidAlertsOn', '1')
    const app = fakeApp({ permission: 'granted' })
    const first = setup()
    const { unmount } = renderApp(first.services, '/more/alerts')
    await waitFor(() => expect(lastPlan(app)?.length).toBeGreaterThan(0))
    unmount()
    renderApp(createFakeServices({ signedIn: true }).services, '/')
    await waitFor(() => expect(lastPlan(app)).toEqual([]))
    expect(localStorage.getItem('androidAlertsOn')).toBe('1')
  })

  it('in no household, seen before the key is there: the planned alerts go once it is', async () => {
    const app = fakeApp({ permission: 'granted', key: null })
    renderApp(createFakeServices({ signedIn: true }).services, '/')
    await screen.findByRole('heading', { name: 'Set up your household' })
    ;(window as { KitchenAndroidKey?: string }).KitchenAndroidKey = 'k'
    act(() => void window.dispatchEvent(new Event('kitchen-android-ready')))
    expect(app.plans).toEqual([[]])
  })

  it('plans again when the food changes', async () => {
    localStorage.setItem('androidAlertsOn', '1')
    const app = fakeApp({ permission: 'granted' })
    const fake = setup()
    renderApp(fake.services, '/more/alerts')
    await waitFor(() => expect(lastPlan(app)?.some((a) => a.body.length > 0)).toBe(true))
    act(() => fake.remoteChange({ type: 'upsert', item: fakeItem({ id: 'y', name: 'Yogurt', expiresOn: isoIn(1) }) }))
    await waitFor(() => expect(lastPlan(app).some((a) => a.body.includes('Yogurt'))).toBe(true))
  })

  it('a household no longer mine leaves the alerts', async () => {
    localStorage.setItem('androidAlertsOn', '1')
    const app = fakeApp({ permission: 'granted' })
    const fake = setup()
    fake.state.others = [{ household: { id: 'h3', name: 'Le chalet', dietaryPreference: null, language: 'fr-CA' }, members: [{ userId: 'u1', displayName: 'Me', role: 'member' }] }]
    fake.state.items = [...fake.state.items, fakeItem({ id: 's', name: 'Maple syrup', householdId: 'h3', expiresOn: isoIn(1) })]
    renderApp(fake.services, '/more/alerts')
    await waitFor(() => expect(lastPlan(app)?.some((a) => a.body.includes('Maple syrup'))).toBe(true))
    // Removed from the cottage: the app learns it when it comes back to the front, a while later.
    fake.state.others = []
    const later = Date.now() + 2 * 60_000
    const clock = vi.spyOn(Date, 'now').mockReturnValue(later)
    try {
      act(() => void document.dispatchEvent(new Event('visibilitychange')))
      await waitFor(() => expect(lastPlan(app).some((a) => a.body.includes('Maple syrup'))).toBe(false))
    } finally {
      clock.mockRestore()
    }
  })

  it('alerts blocked in the phone’s settings while the app was away show as blocked on return', async () => {
    localStorage.setItem('androidAlertsOn', '1')
    const app = fakeApp({ permission: 'granted' })
    renderApp(setup().services, '/more/alerts')
    expect(await screen.findByText(/^On\./)).toBeInTheDocument()
    app.permission = 'denied'
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(await screen.findByText('Notifications are blocked for this app on this phone.')).toBeInTheDocument()
  })

  it('signing out stops the alerts on this phone', async () => {
    localStorage.setItem('androidAlertsOn', '1')
    const app = fakeApp({ permission: 'granted' })
    renderApp(setup().services, '/more/account')
    await waitFor(() => expect(lastPlan(app)?.length).toBeGreaterThan(0))
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(lastPlan(app)).toEqual([]))
    expect(localStorage.getItem('androidAlertsOn')).toBeNull()
  })
})
