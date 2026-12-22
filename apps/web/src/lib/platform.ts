import { inAndroidApp, isStandalone } from './install'

/** The kind of app this is: where it runs (the Android app, installed from the browser, or a
 *  browser tab) and on what. Never a model, a version or anything about the person. */
export type Platform = 'android-app' | `${'installed' | 'browser'}-${'android' | 'iphone' | 'computer'}`

export function platform(): Platform {
  try {
    if (inAndroidApp()) return 'android-app'
    const ua = navigator.userAgent
    // iPadOS asks for the desktop site and says Macintosh, but has a touch screen.
    const iphone = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
    const device = iphone ? 'iphone' : /Android/.test(ua) ? 'android' : 'computer'
    return `${isStandalone() ? 'installed' : 'browser'}-${device}`
  } catch {
    return 'browser-computer'
  }
}
