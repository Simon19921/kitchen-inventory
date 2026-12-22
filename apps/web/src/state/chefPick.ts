import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { aiLanguage } from '../lib/aiLanguage'
import { readCache, writeCache } from '../lib/cache'
import { chefPick, dietHash, quebecToday, type ChefPick } from '../lib/chefPick'
import { useServices } from '../services/ServicesContext'
import type { Recipe } from '../services/types'
import { useMyHousehold } from './household'
import { useInventory } from './inventory'

type Kept = { day: string; recipes: Recipe[] }

/**
 * Chef Popote's pick from the suggestions already kept for today (read only, never an AI request).
 * undefined: not known yet (loading, or offline with nothing on this phone); null: none today.
 */
export function useChefPick(): ChefPick | null | undefined {
  const { recipes } = useServices()
  const { i18n } = useTranslation()
  const language = aiLanguage(i18n.resolvedLanguage)
  const { household } = useMyHousehold()
  const { items } = useInventory()
  const diet = household.dietaryPreference?.trim() || null
  // What this phone kept is per diet too: a changed diet drops the old pick.
  const key = `chefPick:${household.id}:${language}${diet ? `:${dietHash(diet)}` : ''}`
  const [loaded, setLoaded] = useState<{ key: string; kept: Kept } | null>(null)

  useEffect(() => {
    let gone = false
    const day = quebecToday()
    recipes
      .keptToday(household.id, day, language, diet)
      .then((list) => {
        const kept = { day, recipes: list }
        writeCache(key, kept)
        if (!gone) setLoaded({ key, kept })
      })
      // Offline or a passing error: what this phone has from earlier today, if anything.
      .catch(() => undefined)
    return () => {
      gone = true
    }
  }, [recipes, household.id, language, diet, key])

  const cached = useMemo(() => readCache<Kept>(key), [key])
  const kept = loaded?.key === key ? loaded.kept : cached
  return useMemo(() => {
    if (!kept || kept.day !== quebecToday() || items === null) return undefined
    return chefPick(kept.recipes, items)
  }, [kept, items])
}
