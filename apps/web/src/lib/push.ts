// This phone's side of the expiry alerts: notification permission and the Web Push
// subscription, behind PushDevice so tests (and another platform later) can replace it.
import { createContext, useContext } from 'react'
import type { PushAddress } from '../services/types'
import { detectPlatform, isStandalone } from './install'

/** 'ios_needs_install': iPhone Safari shows alerts only for an app added to the Home Screen. */
export type PushSupport = 'ok' | 'unsupported' | 'ios_needs_install'

/** 'default': not asked yet, or the person closed the question without answering. */
export type PushPermission = 'default' | 'granted' | 'denied'

export interface PushDevice {
  support(): PushSupport
  permission(): PushPermission
  /** Asks the phone (shows its own question the first time). */
  requestPermission(): Promise<PushPermission>
  /** This phone's current push address, or null. */
  current(): Promise<PushAddress | null>
  /** Subscribes with the server's key (replacing a subscription made with another key). */
  subscribe(publicKey: string): Promise<PushAddress>
  /** Unsubscribes; returns the address that was removed, if any. */
  unsubscribe(): Promise<string | null>
  /** Calls back when the permission changes in the phone's settings. Returns a stop function. */
  onPermissionChange(cb: () => void): () => void
}

function base64UrlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function sameBytes(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false
  const x = new Uint8Array(a)
  return x.every((v, i) => v === b[i])
}

function toAddress(sub: PushSubscription): PushAddress {
  const keys = sub.toJSON().keys ?? {}
  return { endpoint: sub.endpoint, p256dh: keys.p256dh ?? '', auth: keys.auth ?? '' }
}

/** The service worker, or an error when the app runs without one (dev server). */
async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) throw new Error('no service worker')
  return navigator.serviceWorker.ready
}

export const browserPushDevice: PushDevice = {
  support() {
    const ok = typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    if (ok) return 'ok'
    if (detectPlatform() === 'ios' && !isStandalone()) return 'ios_needs_install'
    return 'unsupported'
  },
  permission() {
    return 'Notification' in window ? Notification.permission : 'default'
  },
  async requestPermission() {
    return Notification.requestPermission()
  },
  async current() {
    if (this.support() !== 'ok') return null
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    return sub ? toAddress(sub) : null
  },
  async subscribe(publicKey) {
    const reg = await registration()
    const key = base64UrlToBytes(publicKey)
    const existing = await reg.pushManager.getSubscription()
    if (existing && sameBytes(existing.options.applicationServerKey, key)) return toAddress(existing)
    if (existing) await existing.unsubscribe()
    return toAddress(await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }))
  },
  async unsubscribe() {
    if (this.support() !== 'ok') return null
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (!sub) return null
    await sub.unsubscribe()
    return sub.endpoint
  },
  onPermissionChange(cb) {
    let status: PermissionStatus | null = null
    let stopped = false
    navigator.permissions
      ?.query({ name: 'notifications' })
      .then((s) => {
        if (stopped) return
        status = s
        s.addEventListener('change', cb)
      })
      .catch(() => undefined)
    // Coming back from the phone's settings also shows up as the app becoming visible.
    document.addEventListener('visibilitychange', cb)
    return () => {
      stopped = true
      status?.removeEventListener('change', cb)
      document.removeEventListener('visibilitychange', cb)
    }
  },
}

/** Signed out, or in no household any more: alerts still on screen name the food, so they go too. */
export async function closeShownAlerts(): Promise<void> {
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined)
  for (const n of (await reg?.getNotifications?.().catch(() => [])) ?? []) n.close()
}

export const PushDeviceContext = createContext<PushDevice>(browserPushDevice)

export function usePushDevice(): PushDevice {
  return useContext(PushDeviceContext)
}

/** The phone's own time zone (IANA name), for the morning alert. */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    return null
  }
}
