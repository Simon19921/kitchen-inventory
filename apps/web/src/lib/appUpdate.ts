// The installed app stays current without being closed (owner request 2026-12-19).
//
// Phones keep the app open in the background for days, and the browser only looks for a new
// version when the app starts. So the app looks itself: every 30 minutes while it is open, and
// each time it comes back on screen. A new version is applied only at a safe moment, so nothing
// being typed, reviewed or cooked is lost:
// - right after the app opens or comes back after a while away, on one of the main screens;
// - when the person moves to one of the main screens (Home, Inventory, Recipes, List, More).
// Not while a screen holds it (cooking mode), and not on coming back while something is typed
// or a confirmation is open on the screen. Applying it reloads the page on the new version.

const MAIN_SCREENS = ['/', '/inventory', '/recipes', '/list', '/more']
/** How often the app looks for a new version while it is open. */
export const CHECK_EVERY_MS = 30 * 60_000
/** A new version found this soon after opening (or coming back) is applied at once. */
export const FRESH_MS = 15_000
/** Away this long, coming back counts as opening the app again. */
export const AWAY_MS = 5 * 60_000

/** Something on the screen would be lost by a reload: typed text or an open confirmation. */
export function pageBusy(doc: Document = document): boolean {
  if (doc.querySelector('[role="alertdialog"], [role="dialog"]')) return true
  const fields = doc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'textarea, input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="url"]',
  )
  return Array.from(fields).some((f) => !f.readOnly && f.value.trim() !== '')
}

export function isMainScreen(path: string): boolean {
  return MAIN_SCREENS.includes(path.replace(/\/+$/, '') || '/')
}

type Options = {
  /** Switches to the waiting version and reloads the page. */
  apply: () => void
  /** Asks the server for a new version (its answer comes back through ready()). */
  check: () => void
  path: string
  now?: () => number
  /** True while a reload would lose something on the screen (checked except on a screen change). */
  busy?: () => boolean
}

export function createUpdater({ apply, check, path: startPath, now = Date.now, busy = () => false }: Options) {
  let ready = false
  let applied = false
  let holds = 0
  let path = startPath
  let freshUntil = now() + FRESH_MS
  let hiddenAt: number | null = null
  let lastCheck = 0

  function applyIfSafe(fresh: boolean, screenChanged = false) {
    if (!ready || applied || holds > 0 || !isMainScreen(path)) return
    if (!fresh) return
    if (!screenChanged && busy()) return
    applied = true
    apply()
  }

  return {
    /** A new version is waiting. */
    ready() {
      ready = true
      applyIfSafe(now() < freshUntil)
    },
    /** The person moved to another screen. */
    route(next: string) {
      const changed = next !== path
      path = next
      applyIfSafe(changed, true)
    },
    hidden() {
      hiddenAt = now()
    },
    visible() {
      const away = hiddenAt !== null && now() - hiddenAt >= AWAY_MS
      hiddenAt = null
      if (away) freshUntil = now() + FRESH_MS
      applyIfSafe(away)
      if (now() - lastCheck >= 60_000) {
        lastCheck = now()
        check()
      }
    },
    /** Keeps the current version while something must not be interrupted; returns the release. */
    hold(): () => void {
      holds++
      let released = false
      return () => {
        if (released) return
        released = true
        holds--
      }
    },
  }
}

export type Updater = ReturnType<typeof createUpdater>

let current: Updater | null = null

/** Starts looking for new versions (main.tsx). */
export function startAppUpdates(register: (handlers: { onNeedRefresh: () => void; onRegisteredSW: (url: string, r: ServiceWorkerRegistration | undefined) => void }) => (reload?: boolean) => Promise<void>) {
  let registration: ServiceWorkerRegistration | undefined
  const check = () => void registration?.update().catch(() => undefined) // offline: next time
  let applyUpdate: ((reload?: boolean) => Promise<void>) | null = null
  const updater = createUpdater({ apply: () => void applyUpdate?.(true), check, path: window.location.pathname, busy: () => pageBusy() })
  current = updater
  applyUpdate = register({
    onNeedRefresh: () => updater.ready(),
    onRegisteredSW: (_url, r) => {
      registration = r
      if (r) setInterval(check, CHECK_EVERY_MS)
    },
  })
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? updater.visible() : updater.hidden()))
}

/** The screen changed (App). */
export function updateRoute(path: string) {
  current?.route(path)
}

/** Holds updates while a screen must not be reloaded (cooking mode); returns the release. */
export function holdUpdates(): () => void {
  return current?.hold() ?? (() => undefined)
}
