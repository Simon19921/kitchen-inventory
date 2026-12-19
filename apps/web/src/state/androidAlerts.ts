// Expiry alerts in the Android app: the same settings screen as web push (usePushAlerts uses
// this inside the app), and the plan of alerts handed to the app (lib/androidAlerts.ts).
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PushTestResult } from '../services/types'
import {
  alertsOnHere,
  androidAlerts,
  CHANGED_EVENT,
  PERMISSION_EVENT,
  READY_EVENT,
  planAlerts,
  setAlertsOnHere,
  testNotice,
  type AndroidAlerts,
  type AndroidPermission,
} from '../lib/androidAlerts'
import { useMyProfile } from './household'
import { useInventory } from './inventory'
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
 * Keeps the app's plan of alerts current while it is open: when the inventory, the alert time,
 * the days before or the language change. Nothing is sent before the inventory has loaded, so
 * the last plan stays when the app opens offline.
 */
export function useAndroidAlertPlan() {
  const { t, i18n } = useTranslation()
  const alerts = useMemo(() => androidAlerts(), [])
  const { items } = useInventory()
  const profile = useMyProfile()
  const { permission, on, ready } = useAlertsState(alerts)
  const notifyTime = profile?.notifyTime
  const daysBefore = profile?.notifyDaysBefore

  useEffect(() => {
    if (!alerts || !ready || !items || notifyTime === undefined || daysBefore === undefined) return
    alerts.set(on && permission === 'granted' ? planAlerts(t, items, notifyTime, daysBefore) : [])
  }, [alerts, ready, items, notifyTime, daysBefore, on, permission, t, i18n.resolvedLanguage])
}
