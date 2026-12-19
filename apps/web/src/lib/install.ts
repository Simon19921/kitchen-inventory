import { useSyncExternalStore } from 'react'

// Chrome on Android fires `beforeinstallprompt` when the app can be installed. It must be
// caught early (see main.tsx) and kept so an "Install" button can show the prompt later.
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

let deferred: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

export function captureInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    notify()
  })
}

export function useCanPromptInstall(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => deferred !== null,
    () => false,
  )
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  const e = deferred
  deferred = null
  notify()
  await e.prompt()
  return (await e.userChoice).outcome === 'accepted'
}

export type Platform = 'ios' | 'android' | 'other'

export function detectPlatform(ua = navigator.userAgent): Platform {
  if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'other'
}

/** True inside the Android app (the WebView shell in android/), which adds this object. */
export function inAndroidApp(): boolean {
  return typeof window !== 'undefined' && 'KitchenAndroid' in window
}

/** True when running as the installed app (Home Screen icon or the Android app), not in a browser tab. */
export function isStandalone(): boolean {
  if (inAndroidApp()) return true
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || window.matchMedia?.('(display-mode: standalone)').matches === true
}
