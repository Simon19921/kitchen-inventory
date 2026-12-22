import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { aiLanguage } from '../lib/aiLanguage'
import { cacheKeys, readCache, writeCache } from '../lib/cache'
import { chefPick, dietHash, type ChefPick } from '../lib/chefPick'
import { useServices } from '../services/ServicesContext'
import { titleKey } from '../lib/recipes'
import { quebecDay } from '../lib/week'
import type { Recipe } from '../services/types'
import { useMyHousehold } from './household'
import { useInventory } from './inventory'

type Kept = { day: string; recipes: Recipe[] }

/** Then the language, and the diet if there is one. */
const keptFor = (householdId: string) => `chefPick:${householdId}:`

/** A recipe just hidden leaves the suggestions kept on this phone too, or Home would pick it again. */
export function forgetFromChefPick(householdId: string, title: string) {
  for (const key of cacheKeys(keptFor(householdId))) {
    const kept = readCache<Kept>(key)
    if (kept) writeCache(key, { ...kept, recipes: kept.recipes.filter((r) => titleKey(r.title) !== titleKey(title)) })
  }
}

/** How often to look whether the day changed while the app stays open. */
const DAY_CHECK_MS = 60_000

/** Goes up when the day changes or the app comes back to the front: time to pick again. */
function useFreshTurn(): number {
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    let day = quebecDay()
    const again = () => {
      day = quebecDay()
      setTurn((n) => n + 1)
    }
    const visible = () => {
      if (document.visibilityState === 'visible') again()
    }
    const timer = window.setInterval(() => {
      if (quebecDay() !== day) again()
    }, DAY_CHECK_MS)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])
  return turn
}

/**
 * Chef Popote's pick from the suggestions already kept for today (read only, never an AI request).
 * pick undefined: not known (loading, or offline with nothing on this phone); null: none today.
 * loading: the server has not answered yet, so "none" is not certain.
 */
export function useChefPick(): { pick: ChefPick | null | undefined; loading: boolean } {
  const { recipes } = useServices()
  const { i18n } = useTranslation()
  const language = aiLanguage(i18n.resolvedLanguage)
  const { household } = useMyHousehold()
  const { items } = useInventory()
  const diet = household.dietaryPreference?.trim() || null
  // What this phone kept is per diet too: a changed diet drops the old pick.
  const key = `${keptFor(household.id)}${language}${diet ? `:${dietHash(diet)}` : ''}`
  const turn = useFreshTurn()
  const [loaded, setLoaded] = useState<{ key: string; kept: Kept } | null>(null)
  const [settled, setSettled] = useState<string | null>(null)

  useEffect(() => {
    let gone = false
    const day = quebecDay()
    recipes
      .keptToday(household.id, day, language, diet)
      .then((list) => {
        const kept = { day, recipes: list }
        writeCache(key, kept)
        if (!gone) setLoaded({ key, kept })
      })
      // Offline or a passing error: what this phone has from earlier today, if anything.
      .catch(() => undefined)
      .finally(() => {
        if (!gone) setSettled(key)
      })
    return () => {
      gone = true
    }
  }, [recipes, household.id, language, diet, key, turn])

  const cached = useMemo(() => readCache<Kept>(key), [key])
  const kept = loaded?.key === key ? loaded.kept : cached
  const pick = useMemo(() => {
    // turn: the day and the days left before food expires are worked out again.
    void turn
    if (!kept || kept.day !== quebecDay() || items === null) return undefined
    return chefPick(kept.recipes, items)
  }, [kept, items, turn])
  return { pick, loading: settled !== key || items === null }
}
