import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useServices } from '../services/ServicesContext'
import type { Recipe, SavedRecipe } from '../services/types'
import { readCache, writeCache } from '../lib/cache'
import { useOnline } from '../lib/online'
import { titleKey } from '../lib/recipes'

type SavedContextValue = {
  /** null until the first load (from the server or the offline cache). Favorites first. */
  saved: SavedRecipe[] | null
  /** Saving and starring need the connection; the list shows offline. */
  canEdit: boolean
  /** The saved copy of a recipe, by title. */
  find: (title: string) => SavedRecipe | undefined
  save: (recipe: Recipe, starred: boolean) => Promise<SavedRecipe>
  setStarred: (id: string, starred: boolean) => Promise<void>
  unsave: (id: string) => Promise<void>
  reload: () => Promise<void>
}

const SavedContext = createContext<SavedContextValue | null>(null)

const order = (list: SavedRecipe[]) =>
  [...list].sort((a, b) => Number(b.starred) - Number(a.starred) || b.createdAt.localeCompare(a.createdAt))

/** The household's saved and favorite recipes (M7). Loaded on start and when back online. */
export function SavedRecipesProvider({ householdId, children }: { householdId: string; children: ReactNode }) {
  const { recipes } = useServices()
  const online = useOnline()
  const cacheKey = `saved:${householdId}`
  const [saved, setSaved] = useState<SavedRecipe[] | null>(() => readCache<SavedRecipe[]>(cacheKey))

  // Only the latest load is shown (an older answer arriving late never replaces it).
  const latest = useRef(0)
  const reload = useCallback(async () => {
    const ticket = ++latest.current
    try {
      const list = await recipes.saved(householdId)
      if (ticket === latest.current) setSaved(list)
    } catch {
      // Offline or a passing error: keep what is shown.
    }
  }, [recipes, householdId])

  useEffect(() => {
    // Loading from the server (an external system); the list is set when the answer comes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (online) void reload()
  }, [online, reload])

  useEffect(() => {
    if (saved) writeCache(cacheKey, saved)
  }, [cacheKey, saved])

  const find = useCallback((title: string) => saved?.find((s) => titleKey(s.recipe.title) === titleKey(title)), [saved])

  const save = useCallback(
    async (recipe: Recipe, starred: boolean) => {
      const s = await recipes.save(householdId, recipe, starred)
      setSaved((prev) => order([s, ...(prev ?? []).filter((x) => x.id !== s.id)]))
      return s
    },
    [recipes, householdId],
  )

  const setStarred = useCallback(
    async (id: string, starred: boolean) => {
      const flip = (to: boolean) => setSaved((prev) => prev && order(prev.map((s) => (s.id === id ? { ...s, starred: to } : s))))
      flip(starred)
      try {
        await recipes.setStarred(id, starred)
      } catch (e) {
        flip(!starred)
        throw e
      }
    },
    [recipes],
  )

  const unsave = useCallback(
    async (id: string) => {
      await recipes.unsave(id)
      setSaved((prev) => prev && prev.filter((s) => s.id !== id))
    },
    [recipes],
  )

  const value = useMemo(
    () => ({ saved, canEdit: online, find, save, setStarred, unsave, reload }),
    [saved, online, find, save, setStarred, unsave, reload],
  )
  return <SavedContext.Provider value={value}>{children}</SavedContext.Provider>
}

export function useSavedRecipes(): SavedContextValue {
  const v = useContext(SavedContext)
  if (!v) throw new Error('useSavedRecipes must be used inside <SavedRecipesProvider>')
  return v
}
