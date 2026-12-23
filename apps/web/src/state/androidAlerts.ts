// Expiry alerts in the Android app: the same settings screen as web push (usePushAlerts uses
// this inside the app), and the plan of alerts handed to the app (lib/androidAlerts.ts).
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useServices } from '../services/ServicesContext'
import type { PushTestResult } from '../services/types'
import {
  alertsOnHere,
  androidAlerts,
  CHANGED_EVENT,
  PERMISSION_EVENT,
  READY_EVENT,
  planAlerts,
  type PlannedAlert,
  setAlertsOnHere,
  testNotice,
  type AlertFood,
  type AndroidAlerts,
  type AndroidPermission,
} from '../lib/androidAlerts'
import { useHousehold, useMyProfile } from './household'
import { useInventory } from './inventory'
import { usePlan } from './plan'
import { useSavedRecipes } from './saved'
import type { AlertsStatus, TurnOnResult } from './pushAlerts'

/** How long to wait for the phone's question about notifications to be answered. */
const ANSWER_WAIT_MS = 120_000

function waitForAnswer(alerts: AndroidAlerts): Promise<AndroidPermission> {
  return new Promise((resolve) => {
    const done = () => {
      window.removeEventListener(PERMISSION_EVENT, done)
      clearTimeout(timer)
      resolve(alerts.permission())
    }
    const timer = setTimeout(done, ANSWER_WAIT_MS)
    window.addEventListener(PERMISSION_EVENT, done)
  })
}

function useAlertsState(alerts: AndroidAlerts | null) {
  const [permission, setPermission] = useState<AndroidPermission>(() => alerts?.permission() ?? 'default')
  const [on, setOn] = useState(() => alertsOnHere())
  const [ready, setReady] = useState(() => alerts?.ready() ?? false)
  useEffect(() => {
    if (!alerts) return
    // Notifications can be turned off in the phone's settings while the app is in the background.
    const read = () => {
      setReady(alerts.ready())
      setPermission(alerts.permission())
      setOn(alertsOnHere())
    }
    window.addEventListener(READY_EVENT, read)
    window.addEventListener(PERMISSION_EVENT, read)
    window.addEventListener(CHANGED_EVENT, read)
    document.addEventListener('visibilitychange', read)
    // The app's signal may have come between the first drawing and here.
    read()
    return () => {
      window.removeEventListener(READY_EVENT, read)
      window.removeEventListener(PERMISSION_EVENT, read)
      window.removeEventListener(CHANGED_EVENT, read)
      document.removeEventListener('visibilitychange', read)
    }
  }, [alerts])
  return { permission, on, ready }
}

/** The alerts settings inside the Android app, or null elsewhere. */
export function useAndroidAlertState() {
  const { t } = useTranslation()
  const alerts = useMemo(() => androidAlerts(), [])
  const { items } = useInventory()
  const profile = useMyProfile()
  const { permission, on, ready } = useAlertsState(alerts)
  if (!alerts) return null

  const status: AlertsStatus = !ready ? 'loading' : permission === 'denied' ? 'blocked' : on && permission === 'granted' ? 'on' : 'off'

  async function turnOn(): Promise<TurnOnResult> {
    let answer = alerts!.permission()
    if (answer === 'default') {
      alerts!.ask()
      answer = await waitForAnswer(alerts!)
    }
    if (answer === 'denied') return 'blocked'
    if (answer !== 'granted') return 'unanswered'
    setAlertsOnHere(true)
    return 'on'
  }

  async function turnOff() {
    alerts!.set([])
    setAlertsOnHere(false)
  }

  async function sendTest(): Promise<PushTestResult> {
    alerts!.show(testNotice(t, items ?? [], profile?.notifyDaysBefore ?? 1))
    return { sent: 1, gone: 0, failed: 0 }
  }

  async function refresh() {
    window.dispatchEvent(new Event(CHANGED_EVENT))
  }

  return { status, turnOn, turnOff, sendTest, refresh }
}

/**
 * Nothing to come, alerts still on: long past, so never shown. An empty plan would also drop this
 * morning's alert when it is a few minutes late (Alerts.java, save).
 */
const NOTHING_AHEAD: PlannedAlert = { at: 0, title: '', body: '', url: '' }

/**
 * Keeps the app's plan of alerts current while it is open: when the inventory, the week plan, the
 * alert settings or the language change. Nothing is sent before the inventory has loaded (and,
 * with the thaw alert on, the week plan and the saved recipes), so the last plan stays when the
 * app opens offline.
 */
export function useAndroidAlertPlan() {
  const { t, i18n } = useTranslation()
  const alerts = useMemo(() => androidAlerts(), [])
  const { items } = useInventory()
  const { plan: week } = usePlan()
  const { saved } = useSavedRecipes()
  const { inventory } = useServices()
  const { state } = useHousehold()
  const profile = useMyProfile()
  const { permission, on, ready } = useAlertsState(alerts)
  const notifyTime = profile?.notifyTime
  const daysBefore = profile?.notifyDaysBefore
  const eatTime = profile?.eatReminder ? profile.eatReminderTime : null
  const thawTime = profile?.thawReminder === true ? profile.eatReminderTime : null
  const active = Boolean(alerts && ready && on && permission === 'granted')

  // The person's other households (like the web push alert): their food is read once when the
  // app opens, or when the household list changes; offline, the alerts cover the open one only.
  const current = state.status === 'ready' ? state.data.household : null
  const others = useMemo(
    () => (state.status === 'ready' ? state.data.all.filter((h) => h.id !== state.data.household.id) : []),
    [state],
  )
  const othersKey = others.map((h) => `${h.id}:${h.name}`).join(',')
  const [othersFood, setOthersFood] = useState<{ key: string; food: AlertFood[] } | null>(null)
  useEffect(() => {
    if (!active || others.length === 0) return
    let stopped = false
    void Promise.all(
      others.map(async (h) => (await inventory.list(h.id)).map((i): AlertFood => ({ ...i, household: h.name }))),
    )
      .then((lists) => {
        if (!stopped) setOthersFood({ key: othersKey, food: lists.flat() })
      })
      .catch(() => undefined) // offline or refused: the open household only
    return () => {
      stopped = true
    }
    // othersKey stands for the list of other households.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, othersKey, inventory])

  useEffect(() => {
    if (!alerts || !ready || !items || notifyTime === undefined || daysBefore === undefined) return
    if (!active) {
      alerts.set([])
      return
    }
    // Not known yet: a plan made now would drop the thaw alerts of the last one.
    if (thawTime !== null && (week === null || saved === null)) return
    const extra = othersFood && othersFood.key === othersKey ? othersFood.food : []
    const mine: AlertFood[] = extra.length > 0 && current ? items.map((i) => ({ ...i, household: current.name })) : items
    const household = others.length > 0 ? current?.name : null
    const thaw = thawTime === null ? null : { time: thawTime, plan: week!, saved: saved!, items, household }
    const plan = planAlerts(t, [...mine, ...extra], notifyTime, daysBefore, new Date(), eatTime, thaw)
    alerts.set(plan.length > 0 ? plan : [NOTHING_AHEAD])
  }, [alerts, ready, active, items, othersFood, othersKey, current, notifyTime, daysBefore, eatTime, thawTime, week, saved, others, t, i18n.resolvedLanguage])
}
