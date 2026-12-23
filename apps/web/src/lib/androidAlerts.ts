// Expiry alerts in the Android app (android/). Its WebView can't receive web push, so the page
// plans the morning alerts for the next two weeks from the inventory it has and hands them to
// the app, which shows each one at its time (AlarmManager), even when the app is closed. The
// plan is renewed each time the app is open and the inventory or the alert settings change.
import type { TFunction } from 'i18next'
import type { InventoryItem, PlannedMeal, SavedRecipe } from '../services/types'
import { todayIso } from './inventory'
import { thawFor } from './thaw'

export type AndroidPermission = 'default' | 'granted' | 'denied'
export type PlannedAlert = { at: number; title: string; body: string; url: string }
type Notice = { title: string; body: string; url: string }

/** The app's methods; each needs the key the app gives its own page (not a frame inside it). */
type Bridge = {
  alertsPermission?: (key: string) => string
  askAlerts?: (key: string) => void
  setAlerts?: (key: string, plan: string) => void
  showAlert?: (key: string, title: string, body: string, url: string) => void
}

export type AndroidAlerts = {
  /** False until the app has given the page its key (when the page has loaded). */
  ready(): boolean
  permission(): AndroidPermission
  ask(): void
  set(plan: PlannedAlert[]): void
  show(notice: Notice): void
}

/** Sent by the app once it has given the page its key. */
export const READY_EVENT = 'kitchen-android-ready'
/** Sent by the app once the phone's question about notifications is answered. */
export const PERMISSION_EVENT = 'kitchen-alerts-permission'
/** Sent by the page when alerts are turned on or off on this phone. */
export const CHANGED_EVENT = 'kitchen-alerts-changed'
const ON = 'androidAlertsOn'
const DAYS_AHEAD = 14
const MAX_IN_BODY = 4
const MAX_IDS = 20
const DAY = 86_400_000

/** The app's alert methods, or null outside the Android app (or in a version without alerts). */
export function androidAlerts(): AndroidAlerts | null {
  if (typeof window === 'undefined') return null
  const app = window as { KitchenAndroid?: Bridge; KitchenAndroidKey?: string }
  const bridge = app.KitchenAndroid
  if (typeof bridge?.setAlerts !== 'function' || typeof bridge.alertsPermission !== 'function') return null
  const key = () => app.KitchenAndroidKey ?? ''
  return {
    ready: () => key() !== '',
    permission: () => {
      if (!key()) return 'default'
      const p = bridge.alertsPermission?.(key())
      return p === 'granted' || p === 'denied' ? p : 'default'
    },
    ask: () => bridge.askAlerts?.(key()),
    set: (plan) => bridge.setAlerts?.(key(), JSON.stringify(plan)),
    show: (n) => bridge.showAlert?.(key(), n.title, n.body, n.url),
  }
}

export function alertsOnHere(): boolean {
  return localStorage.getItem(ON) === '1'
}

export function setAlertsOnHere(on: boolean) {
  if (on) localStorage.setItem(ON, '1')
  else localStorage.removeItem(ON)
  window.dispatchEvent(new Event(CHANGED_EVENT))
}

/** Signing out: no more alerts about this household on this phone. */
export function stopAndroidAlerts() {
  const alerts = androidAlerts()
  if (!alerts) return
  alerts.set([])
  setAlertsOnHere(false)
}

/** Signed out elsewhere, or in no household any more: the alerts already planned on this phone go.
 *  The setting stays, for the next household. */
export function clearAndroidPlan() {
  const alerts = androidAlerts()
  if (!alerts) return
  if (alerts.ready()) alerts.set([])
  else window.addEventListener(READY_EVENT, () => alerts.set([]), { once: true })
}

function dayOf(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY
}

function localDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY
}

function when(t: TFunction, days: number): string {
  if (days <= 0) return t('alerts.whenToday')
  if (days === 1) return t('alerts.whenTomorrow')
  return t('alerts.whenDays', { count: days })
}

/** household: its name, when the person is in several households (the alert says where the food is). */
export type AlertFood = InventoryItem & { household?: string }
type Expiring = { id: string; name: string; daysLeft: number; household?: string; leftovers?: boolean }

/** One notification for the morning (the same words as the web push alert). */
export function expiryNotice(t: TFunction, items: Expiring[]): Notice | null {
  if (items.length === 0) return null
  const url = `/alert?items=${items.slice(0, MAX_IDS).map((i) => i.id).join(',')}`
  if (items.length === 1) {
    const [i] = items
    // Leftovers (2026-12-20): eat them, or freeze them while there is time. Further off (a date
    // the person changed), they read like any other food.
    if (i.leftovers && i.daysLeft <= 1) return { title: t(i.daysLeft <= 0 ? 'alerts.leftoversLastDay' : 'alerts.leftoversTomorrow', { name: i.name }), body: t(i.daysLeft <= 0 ? 'alerts.leftoversEatNow' : 'alerts.leftoversFreeze'), url }
    return { title: t('alerts.alertOne', { name: i.name }), body: t('alerts.expiresWhen', { when: when(t, i.daysLeft) }), url }
  }
  // Food from more than one household: each names its household.
  const several = new Set(items.map((i) => i.household ?? '')).size > 1
  const list = items
    .slice(0, MAX_IN_BODY)
    .map((i) =>
      several && i.household
        ? t('alerts.itemWhereWhen', { name: i.name, household: i.household, when: when(t, i.daysLeft) })
        : t('alerts.itemWhen', { name: i.name, when: when(t, i.daysLeft) }),
    )
    .join(', ')
  const more = items.length - MAX_IN_BODY
  return {
    title: t('alerts.alertMany', { count: items.length }),
    body: more > 0 ? t('alerts.listMore', { list, count: more }) : t('alerts.list', { list }),
    url,
  }
}

/** What to take out of the freezer for the meals of the next day (the same words as the web
 *  alert, supabase/functions/_shared/push/messages.ts). household: its name, for a person in
 *  several households (only the open one's week plan is on the phone). */
export function thawNotice(t: TFunction, { foods, meals }: { foods: string[]; meals: string[] }, household?: string | null): Notice | null {
  if (foods.length === 0) return null
  const named = household ? foods.map((f) => `${f} (${household})`) : foods
  const some = named.slice(0, MAX_IN_BODY).join(', ')
  const more = named.length - MAX_IN_BODY
  const list = more > 0 ? t('alerts.thawListMore', { list: some, count: more }) : some
  return {
    title: t('alerts.thawTitle'),
    body: t('alerts.thawBody', { list: list.charAt(0).toUpperCase() + list.slice(1), meals: meals.join(', ') }),
    url: '/recipes/week',
  }
}

/** The thaw alert's own settings and data: the open household's week plan and food. */
export type ThawPlan = { time: string; plan: PlannedMeal[]; saved: SavedRecipe[]; items: InventoryItem[]; household?: string | null }

/** Food expiring from `day` to `day + daysBefore`, soonest first. Leftovers in the fridge come
 *  the day before and on their last day whatever `daysBefore` is (like the web push alert). */
function expiringOn(items: readonly AlertFood[], day: number, daysBefore: number): Expiring[] {
  return items
    .filter((i) => i.status !== 'used_up' && i.expiresOn)
    .map((i) => ({
      id: i.id,
      name: i.name,
      daysLeft: dayOf(i.expiresOn as string) - day,
      household: i.household,
      leftovers: i.category === 'leftovers' && i.location === 'fridge',
    }))
    .filter((i) => i.daysLeft >= 0 && i.daysLeft <= (i.leftovers ? Math.max(daysBefore, 1) : daysBefore))
    .sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name))
}

/**
 * The morning alerts of the next two weeks, at the chosen time in the phone's time zone, and the
 * evening reminder each day when `eatTime` is given (owner request 2026-12-19). With `thaw`, the
 * evenings before a planned meal that needs frozen food say what to take out (2026-12-23).
 */
export function planAlerts(
  t: TFunction,
  items: readonly AlertFood[],
  notifyTime: string,
  daysBefore: number,
  now = new Date(),
  eatTime: string | null = null,
  thaw: ThawPlan | null = null,
): PlannedAlert[] {
  const [h, m] = notifyTime.split(':').map(Number)
  const [eh, em] = (eatTime ?? thaw?.time ?? '').split(':').map(Number)
  const today = localDay(now)
  const plan: PlannedAlert[] = []
  for (let d = 0; d < DAYS_AHEAD; d++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, h, m).getTime()
    const notice = at > now.getTime() ? expiryNotice(t, expiringOn(items, today + d, daysBefore)) : null
    if (notice) plan.push({ at, ...notice })
    if (eatTime === null && thaw === null) continue
    const evening = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, eh, em).getTime()
    if (evening <= now.getTime()) continue
    const tomorrow = todayIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + d + 1))
    const out = thaw && thawNotice(t, thawFor(tomorrow, thaw.plan, thaw.saved, thaw.items, todayIso(new Date(evening))), thaw.household)
    const eat = eatTime === null ? null : { title: t('eaten.notifyTitle'), body: t('eaten.notifyBody'), url: '/eaten' }
    // The app shows one alert when two are due together (Alerts.java, showDue): both in one.
    if (out && eat) plan.push({ at: evening, title: out.title, body: `${out.body}\n${eat.title} ${eat.body}`, url: eat.url })
    else if (out ?? eat) plan.push({ at: evening, ...(out ?? eat)! })
  }
  return plan.sort((a, b) => a.at - b.at)
}

/** "Send a test now": today's alert if food expires soon, otherwise a note that alerts work. */
export function testNotice(t: TFunction, items: readonly AlertFood[], daysBefore: number, now = new Date()): Notice {
  const notice = expiryNotice(t, expiringOn(items, localDay(now), daysBefore))
  if (notice) return notice
  const body =
    daysBefore <= 0 ? t('alerts.testNothingToday') : daysBefore === 1 ? t('alerts.testNothingTomorrow') : t('alerts.testNothingDays', { count: daysBefore })
  return { title: t('alerts.testTitle'), body, url: '/inventory' }
}
