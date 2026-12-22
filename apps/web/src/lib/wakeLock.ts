import { useEffect } from 'react'

type WakeLock = { release(): Promise<void> }
type WakeLockNavigator = Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLock> } }
type AndroidApp = { KitchenAndroid?: { keepScreenOn?: (key: string, on: boolean) => void }; KitchenAndroidKey?: string }

/**
 * Keeps the screen on while `active` (Screen Wake Lock API), as cooking mode does. The Android
 * app's WebView has no Wake Lock: the app keeps its own screen on instead.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    const app = window as AndroidApp
    const keep = app.KitchenAndroid?.keepScreenOn
    if (typeof keep === 'function') {
      const key = app.KitchenAndroidKey ?? ''
      keep.call(app.KitchenAndroid, key, true)
      return () => keep.call(app.KitchenAndroid, key, false)
    }
    const api = (navigator as WakeLockNavigator).wakeLock
    if (!api) return
    let lock: WakeLock | null = null
    let stopped = false
    const ask = () => {
      api
        .request('screen')
        .then((l) => {
          if (stopped) void l.release().catch(() => {})
          else lock = l
        })
        .catch(() => {}) // Refused (battery saver): the screen dims as usual.
    }
    ask()
    // The phone drops the lock when the app is hidden: ask again when it comes back.
    const again = () => {
      if (document.visibilityState === 'visible') ask()
    }
    document.addEventListener('visibilitychange', again)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', again)
      void lock?.release().catch(() => {})
    }
  }, [active])
}
