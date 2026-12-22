// The shopping item names used on this phone, for the suggestions while typing. Kept with the
// other offline copies (this phone only, never sent anywhere, cleared on sign-out).
import { readCache, writeCache } from './cache'
import { normalizeFoodName } from './shelfLife'

export const MAX_USED_NAMES = 200

export const usedNames = (householdId: string): string[] => readCache<string[]>(`names:${householdId}`) ?? []

/** Newest first, one spelling per food. */
export function rememberNames(householdId: string, names: string[]) {
  const seen = new Set<string>()
  const next = [...names, ...usedNames(householdId)].filter((n) => {
    const key = normalizeFoodName(n)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
  writeCache(`names:${householdId}`, next.slice(0, MAX_USED_NAMES))
}
