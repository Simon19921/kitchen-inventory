import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type Recipe, type SavedRecipe } from '../services/types'
import { readCache, writeCache } from '../lib/cache'
import { useOnline } from '../lib/online'
import { useRetry } from '../lib/retry'
import { recipeKey, titleKey } from '../lib/recipes'

type SavedContextValue = {
  /** null until the first load (from the server or the offline cache). Favorites first. */
  saved: SavedRecipe[] | null
  /** Saving and starring need the connection; the list shows offline. */
  canEdit: boolean
  /** The saved copy of a recipe, by title. */
  find: (title: string) => SavedRecipe | undefined
  /** plannedUntil: made by the week plan generator, removed after that day unless starred. */
  save: (recipe: Recipe, starred: boolean, plannedUntil?: string) => Promise<SavedRecipe>
  /** A generated recipe planned again for a later day stays until then. */
  keepUntil: (id: string, day: string) => Promise<void>
  /** "I made it" on a saved recipe: remembered as when it was last made. */
  markCooked: (id: string) => Promise<void>
  setStarred: (id: string, starred: boolean) => Promise<void>
  /** Saves an edited copy (title, card, note). ServiceError 'saved_exists' or 'saved_gone'; with
   *  `was`, 'saved_changed' and nothing written when the saved one is no longer that. */
  update: (id: string, recipe: Recipe, ...was: Recipe[]) => Promise<SavedRecipe>
  unsave: (id: string) => Promise<void>
  /** The list as the server has it now, or null when it can't be read. */
  reload: () => Promise<SavedRecipe[] | null>
  /** A recipe with its form open: gone from a reload, the screen says so. Gives back the end. */
  watch: (id: string, title: string) => () => void
  /** Title of a recipe that turned out to be removed on another phone (shown once, then cleared). */
  gone: string | null
  clearGone: () => void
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
  const [gone, setGone] = useState<string | null>(null)
  const clearGone = useCallback(() => setGone(null), [])

  // Only the latest load is shown (an older answer arriving late never replaces it).
  const latest = useRef(0)
  const watched = useRef(new Map<string, string>())
  const [lost, setLost] = useState(false)
  const reload = useCallback(async () => {
    const ticket = ++latest.current
    try {
      const list = await recipes.saved(householdId)
      if (ticket === latest.current) {
        setSaved(list)
        setLost(false)
        for (const [id, title] of watched.current) if (!list.some((s) => s.id === id)) setGone(title)
      }
      return list
    } catch (e) {
      // Offline or a passing error: keep what is shown.
      if (ticket === latest.current) setLost(e instanceof ServiceError && e.code === 'network')
      return null
    }
  }, [recipes, householdId])

  useEffect(() => {
    // Loading from the server (an external system); the list is set when the answer comes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (online) void reload()
  }, [online, reload])
  useRetry(online && lost, reload)

  useEffect(() => {
    if (saved) writeCache(cacheKey, saved)
  }, [cacheKey, saved])

  const find = useCallback((title: string) => saved?.find((s) => titleKey(s.recipe.title) === titleKey(title)), [saved])

  const save = useCallback(
    async (recipe: Recipe, starred: boolean, plannedUntil?: string) => {
      const s = await recipes.save(householdId, recipe, starred, plannedUntil)
      // Saved again: what said it was removed is no longer so.
      setGone((title) => (title !== null && titleKey(title) === titleKey(recipe.title) ? null : title))
      setSaved((prev) => order([s, ...(prev ?? []).filter((x) => x.id !== s.id)]))
      return s
    },
    [recipes, householdId],
  )

  const setStarred = useCallback(
    async (id: string, starred: boolean) => {
      // Starring keeps a generated recipe for good (the server clears its day mark too).
      const flip = (to: boolean) =>
        setSaved((prev) => prev && order(prev.map((s) => (s.id === id ? { ...s, starred: to, ...(to ? { plannedUntil: null } : {}) } : s))))
      const title = saved?.find((s) => s.id === id)?.recipe.title ?? ''
      flip(starred)
      try {
        await recipes.setStarred(id, starred)
      } catch (e) {
        if (!(e instanceof ServiceError && e.code === 'saved_gone')) {
          flip(!starred)
          throw e
        }
        // Removed on another phone: its card may vanish with it, so the screen says why; then catch up.
        setSaved((prev) => prev && prev.filter((s) => s.id !== id))
        setGone(title)
        void reload()
      }
    },
    [recipes, reload, saved],
  )

  const keepUntil = useCallback(
    async (id: string, day: string) => {
      const until = await recipes.setPlannedUntil(id, day)
      setSaved((prev) => prev && prev.map((s) => (s.id === id ? { ...s, plannedUntil: until } : s)))
    },
    [recipes],
  )

  const markCooked = useCallback(
    async (id: string) => {
      const at = await recipes.markCooked(id)
      setSaved((prev) => prev && prev.map((s) => (s.id === id ? { ...s, lastCookedAt: at } : s)))
    },
    [recipes],
  )

  const watch = useCallback((id: string, title: string) => {
    watched.current.set(id, title)
    return () => void watched.current.delete(id)
  }, [])

  const update = useCallback(
    async (id: string, recipe: Recipe, ...was: Recipe[]) => {
      try {
        if (was.length > 0) {
          const now = (await recipes.saved(householdId)).find((x) => x.id === id)
          if (!now) throw new ServiceError('saved_gone')
          // Already what is being saved (an earlier try whose answer was lost): write it again,
          // which also covers what the key leaves out (difficulty, tags, tip).
          if (![...was, recipe].some((r) => recipeKey(r) === recipeKey(now.recipe))) {
            setSaved((prev) => prev && prev.map((x) => (x.id === id ? now : x)))
            throw new ServiceError('saved_changed')
          }
        }
        const s = await recipes.updateSaved(id, recipe)
        setSaved((prev) => prev && prev.map((x) => (x.id === id ? s : x)))
        return s
      } catch (e) {
        // Removed on another phone meanwhile: drop it here too, then catch up.
        if (e instanceof ServiceError && e.code === 'saved_gone') {
          setSaved((prev) => prev && prev.filter((x) => x.id !== id))
          setGone(was[0]?.title ?? recipe.title)
          void reload()
        }
        throw e
      }
    },
    [recipes, reload, householdId],
  )

  const unsave = useCallback(
    async (id: string) => {
      await recipes.unsave(id)
      setSaved((prev) => prev && prev.filter((s) => s.id !== id))
    },
    [recipes],
  )

  const value = useMemo(
    () => ({ saved, canEdit: online, find, save, keepUntil, markCooked, setStarred, update, unsave, reload, watch, gone, clearGone }),
    [saved, online, find, save, keepUntil, markCooked, setStarred, update, unsave, reload, watch, gone, clearGone],
  )
  return <SavedContext.Provider value={value}>{children}</SavedContext.Provider>
}

export function useSavedRecipes(): SavedContextValue {
  const v = useContext(SavedContext)
  if (!v) throw new Error('useSavedRecipes must be used inside <SavedRecipesProvider>')
  return v
}
