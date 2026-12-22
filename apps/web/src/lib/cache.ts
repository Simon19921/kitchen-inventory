// Small localStorage cache for offline start (read-only). Never holds photos. The prices typed
// for Price Check live here too (this phone only, never sent anywhere; cleared on sign-out).

import { clearMemory } from './memory'

const PREFIX = 'cache:'

export function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

export function writeCache<T>(key: string, value: T) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // Storage full or blocked: the app still works online.
  }
}

export function clearCache(key: string) {
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {
    // ignore
  }
}

/** The keys kept on this phone that start with these letters. */
export function cacheKeys(start: string): string[] {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(PREFIX + start)).map((k) => k.slice(PREFIX.length))
  } catch {
    return []
  }
}

/** Removes every cached entry (on sign-out, so the next person on this phone sees nothing). */
export function clearAllCaches() {
  clearMemory()
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k)
  } catch {
    // ignore
  }
}
