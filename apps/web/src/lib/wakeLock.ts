import { useEffect, useState } from 'react'

type WakeLock = { release(): Promise<void> }
type WakeLockNavigator = Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLock> } }
/** In the Android app: how many parts of the page keep the screen on (cooking mode, a running timer). */
let androidHolds = 0

type AndroidApp = { KitchenAndroid?: { keepScreenOn?: (key: string, on: boolean) => void }; KitchenAndroidKey?: string }

/**
 * Keeps the screen on while `active` (Screen Wake Lock API); true once the phone said yes. The
 * Android app's WebView has no Wake Lock: the app keeps its own screen on instead.
 */
export function useWakeLock(active: boolean): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!active) return
    const app = window as AndroidApp
    const keep = app.KitchenAndroid?.keepScreenOn
    if (typeof keep === 'function') {
      const key = app.KitchenAndroidKey ?? ''
      if (androidHolds++ === 0) keep.call(app.KitchenAndroid, key, true)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOn(true)
      return () => {
        if (--androidHolds === 0) keep.call(app.KitchenAndroid, key, false)
        setOn(false)
      }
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
          else {
            lock = l
            setOn(true)
          }
        })
        .catch(() => setOn(false)) // Refused (battery saver): the screen dims as usual.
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
      setOn(false)
    }
  }, [active])
  return on
}
