// Expiry alerts on this phone: what state they are in, and turning them on or off.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SUPPORTED_LANGUAGES, type Language } from '../i18n'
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

/** Saves the language on screen on the profile when it differs (the alerts are written in it).
 *  False when it could not be saved. */
async function saveLanguage(profiles: ProfileService, profile: Profile | null, shown: string | undefined, onSaved: (l: Language) => void): Promise<boolean> {
  const language = SUPPORTED_LANGUAGES.find((l) => l === shown)
  if (!language || !profile || profile.preferredLanguage === language) return true
  return profiles.update({ preferredLanguage: language }).then(
    () => {
      onSaved(language)
      return true
    },
    () => false,
  )
}

export function usePushAlerts() {
  const device = usePushDevice()
  const { push, profiles } = useServices()
  const { patch } = useHousehold()
  const profile = useMyProfile()
  const { i18n } = useTranslation()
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
    await saveLanguage(profiles, profile, i18n.resolvedLanguage, (preferredLanguage) => patch({ profile: { preferredLanguage } }))
    setStatus('on')
    return 'on'
  }, [device, push, profiles, profile, patch, i18n])

  const turnOff = useCallback(async () => {
    await forgetThisPhone(device, push)
    setStatus('off')
  }, [device, push])

  return android ?? { status, turnOn, turnOff, sendTest: push.sendTest, refresh }
}

/**
 * When the app opens with alerts on: saves this phone again (it may have been forgotten, or
 * signed in as someone else) and keeps the profile's time zone and language current. Only a
 * phone with alerts on does this, and the language only at start and when it changes here, so two
 * phones in two languages don't keep overwriting each other.
 */
export function useKeepAlertsCurrent() {
  const device = usePushDevice()
  const { push, profiles } = useServices()
  const { patch } = useHousehold()
  const profile = useMyProfile()
  const hasProfile = profile !== null
  const { i18n } = useTranslation()
  const latest = useRef(profile)
  useEffect(() => {
    latest.current = profile
  }, [profile])
  // A language not saved yet (offline, or the server failed): tried again once back online.
  const unsaved = useRef(false)

  const keepLanguage = useCallback(async () => {
    if (device.support() !== 'ok' || device.permission() !== 'granted') return
    if (!(await device.current().catch(() => null))) return
    unsaved.current = !(await saveLanguage(profiles, latest.current, i18n.resolvedLanguage, (preferredLanguage) => patch({ profile: { preferredLanguage } })))
  }, [device, profiles, patch, i18n])

  useEffect(() => {
    const changed = () => void keepLanguage()
    const online = () => {
      if (unsaved.current) void keepLanguage()
    }
    i18n.on('languageChanged', changed)
    window.addEventListener('online', online)
    return () => {
      i18n.off('languageChanged', changed)
      window.removeEventListener('online', online)
    }
  }, [i18n, keepLanguage])

  useEffect(() => {
    if (!hasProfile || device.support() !== 'ok' || device.permission() !== 'granted') return
    let stopped = false
    void (async () => {
      const address = await device.current().catch(() => null)
      if (!address || stopped) return
      if (!navigator.onLine) {
        unsaved.current = true
        return
      }
      await savePhone(device, push, address).catch(() => undefined)
      await saveTimeZone(profiles, profile, (timeZone) => patch({ profile: { timeZone } }))
      await keepLanguage()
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
