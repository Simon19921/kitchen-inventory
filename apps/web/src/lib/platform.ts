/** The kind of app this is: where it runs (the Android app, installed from the browser, or a
 *  browser tab) and on what. Never a model, a version or anything about the person. */
export type Platform = 'android-app' | `${'installed' | 'browser'}-${'android' | 'iphone' | 'computer'}`

export function platform(): Platform {
  return 'browser-computer'
}
