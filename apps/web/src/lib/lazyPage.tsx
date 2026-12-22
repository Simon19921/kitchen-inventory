// Screens loaded on demand, so the app opens without downloading all of them first.
//
// A screen whose file is already here renders at once. The others show a spinner while their file
// comes. After the first screen is up, the phone fetches them all in the background
// (preloadPages), so moving around is instant and an open app never asks for a file that an
// update has since deleted.

import { useEffect, useState, type ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { Spinner } from '../components/ui'

/** A screen's file could not be fetched (offline, or gone after an update). Not a crash. */
export class PageLoadError extends Error {
  constructor(cause: unknown) {
    super('page file did not load', { cause })
    this.name = 'PageLoadError'
  }
}

const RELOADED = 'pageReload'
let reload = () => window.location.reload()
/** Tests only (jsdom cannot reload). */
export function setPageReload(next: () => void) {
  reload = next
}

/**
 * Reloads the app to get matching files, at most once for each version of the app (this file's
 * address changes with it), so it can never loop. False when a reload would not help.
 */
export function reloadOnce(): boolean {
  // Offline without the service worker, a reload would only reach the browser's error page.
  if (!navigator.onLine && !navigator.serviceWorker?.controller) return false
  try {
    const done = (sessionStorage.getItem(RELOADED) ?? '').split(' ')
    if (done.includes(import.meta.url)) return false
    sessionStorage.setItem(RELOADED, [...done, import.meta.url].join(' ').trim())
  } catch {
    return false // Without the note a reload could repeat for ever.
  }
  reload()
  return true
}

const loaders: (() => Promise<unknown>)[] = []

/** Fetches every screen not here yet. Failures are left for the moment the screen is opened. */
export async function preloadPages(): Promise<void> {
  await Promise.allSettled(loaders.map((load) => load()))
}

/** Shown in place of a screen that is still coming, and only if it takes a moment. */
function PageSpinner() {
  const { t } = useTranslation()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 150)
    return () => clearTimeout(timer)
  }, [])
  if (!slow) return null
  return (
    <div role="status" className="flex justify-center pt-24">
      <Spinner className="size-8 text-accent" />
      <span className="sr-only">{t('common.loading')}</span>
    </div>
  )
}

export function lazyPage(load: () => Promise<ComponentType>): ComponentType {
  let Loaded: ComponentType | null = null
  let pending: Promise<ComponentType> | null = null
  const start = () =>
    (pending ??= load().then(
      (page) => (Loaded = page),
      (error: unknown) => {
        pending = null
        throw error
      },
    ))
  loaders.push(start)

  return function LazyPage() {
    const [, setArrived] = useState(false)
    const [error, setError] = useState<PageLoadError | null>(null)
    useEffect(() => {
      if (Loaded) return
      let shown = true
      start().then(
        () => shown && setArrived(true),
        (e: unknown) => shown && !reloadOnce() && setError(new PageLoadError(e)),
      )
      return () => {
        shown = false
      }
    }, [])
    if (error) throw error
    return Loaded ? <Loaded /> : <PageSpinner />
  }
}
