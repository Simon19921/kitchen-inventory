// Expiry alerts on this phone: what state they are in, and turning them on or off.
import { useCallback, useEffect, useState } from 'react'
import { deviceTimeZone, usePushDevice, type PushDevice } from '../lib/push'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type Profile, type ProfileService, type PushService } from '../services/types'
import { useHousehold, useMyProfile } from './household'
import { useAndroidAlertState } from './androidAlerts'

/**
 * 'blocked': the person said no (only the phone's settings can undo it).
 * 'ios_needs_install': iPhone, app not on the Home Screen.
 */
export type AlertsStatus = 'loading' | 'unsupported' | 'ios_needs_install' | 'blocked' | 'off' | 'on'

/** Turning alerts on failed: on the phone (its push service) or on our server. */
export class AlertSetupError extends Error {
  readonly step: 'phone' | 'server'
  readonly original: unknown
  constructor(step: 'phone' | 'server', original: unknown) {
    super(`${step}: ${(original as Error)?.message ?? String(original)}`)
    this.step = step
    this.original = original
  }
}

async function step<T>(where: 'phone' | 'server', run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (e) {
    throw new AlertSetupError(where, e)
  }
}

/** 'unanswered': the phone's question was closed without an answer (ask again later). */
export type TurnOnResult = 'on' | 'blocked' | 'unanswered'

async function readStatus(device: PushDevice): Promise<AlertsStatus> {
  const support = device.support()
  if (support !== 'ok') return support
  const permission = device.permission()
  if (permission === 'denied') return 'blocked'
  if (permission !== 'granted') return 'off'
  return (await device.current().catch(() => null)) ? 'on' : 'off'
}

/** Saves the phone's time zone on the profile when it differs (the morning alert follows it). */
async function saveTimeZone(profiles: ProfileService, profile: Profile | null, onSaved: (tz: string) => void) {
  const tz = deviceTimeZone()
  if (!tz || !profile || profile.timeZone === tz) return
  await profiles
    .update({ timeZone: tz })
    .then(() => onSaved(tz))
    .catch(() => undefined) // an unknown zone name: keep the saved one
}

export function usePushAlerts() {
  const device = usePushDevice()
  const { push, profiles } = useServices()
  const { patch } = useHousehold()
  const profile = useMyProfile()
  const [status, setStatus] = useState<AlertsStatus>('loading')
  // The Android app shows the alerts itself (lib/androidAlerts.ts).
  const android = useAndroidAlertState()

  const refresh = useCallback(async () => setStatus(await readStatus(device)), [device])

  useEffect(() => {
    // Reads the phone's state once, then whenever its permission changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
    return device.onPermissionChange(() => void refresh())
  }, [device, refresh])

  const turnOn = useCallback(async (): Promise<TurnOnResult> => {
    const permission = device.permission() === 'granted' ? 'granted' : await device.requestPermission()
    if (permission === 'denied') {
      setStatus('blocked')
      return 'blocked'
    }
    if (permission !== 'granted') return 'unanswered'
    const key = await step('server', () => push.publicKey())
    const address = await step('phone', () => device.subscribe(key))
    await step('server', () => savePhone(device, push, address))
    await saveTimeZone(profiles, profile, (timeZone) => patch({ profile: { timeZone } }))
    setStatus('on')
    return 'on'
  }, [device, push, profiles, profile, patch])

  const turnOff = useCallback(async () => {
    await forgetThisPhone(device, push)
    setStatus('off')
  }, [device, push])

  return android ?? { status, turnOn, turnOff, sendTest: push.sendTest, refresh }
}

/**
 * When the app opens with alerts on: saves this phone again (it may have been forgotten, or
 * signed in as someone else) and keeps the profile's time zone current.
 */
export function useKeepAlertsCurrent() {
  const device = usePushDevice()
  const { push, profiles } = useServices()
  const { patch } = useHousehold()
  const profile = useMyProfile()
  const hasProfile = profile !== null
  useEffect(() => {
    if (!hasProfile || device.support() !== 'ok' || device.permission() !== 'granted') return
    let stopped = false
    void (async () => {
      const address = await device.current().catch(() => null)
      if (!address || stopped || !navigator.onLine) return
      await savePhone(device, push, address).catch(() => undefined)
      await saveTimeZone(profiles, profile, (timeZone) => patch({ profile: { timeZone } }))
    })()
    return () => {
      stopped = true
    }
    // Once per app start (and sign-in), not on every profile change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device, push, hasProfile])
}

/** Refused for good (a push service the server doesn't send to): the phone must not keep saying "On". */
async function savePhone(device: PushDevice, push: PushService, address: Parameters<PushService['save']>[0]) {
  try {
    await push.save(address)
  } catch (e) {
    if (e instanceof ServiceError && e.code === 'invalid_endpoint') await device.unsubscribe().catch(() => null)
    throw e
  }
}

/** Stops alerts on this phone: unsubscribes and tells the server (best effort, a few seconds at most). */
export async function forgetThisPhone(device: PushDevice, push: PushService): Promise<void> {
  if (device.support() !== 'ok') return
  const endpoint = await device.unsubscribe().catch(() => null)
  if (!endpoint) return
  await Promise.race([push.remove(endpoint).catch(() => undefined), new Promise((r) => setTimeout(r, 3000))])
}
