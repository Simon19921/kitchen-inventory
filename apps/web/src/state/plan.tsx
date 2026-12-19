import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useServices } from '../services/ServicesContext'
import type { PlannedMeal, Recipe } from '../services/types'
import { readCache, writeCache } from '../lib/cache'
import { useOnline } from '../lib/online'
import { useSavedRecipes } from './saved'

type PlanContextValue = {
  /** null until the first load (from the server or the offline cache); by day. */
  plan: PlannedMeal[] | null
  canEdit: boolean
  /** Plans a recipe for a day, saving it first if it isn't saved yet. */
  add: (recipe: Recipe, day: string) => Promise<PlannedMeal>
  remove: (id: string) => Promise<void>
  reload: () => Promise<void>
}

const PlanContext = createContext<PlanContextValue | null>(null)

const byDay = (list: PlannedMeal[]) => [...list].sort((a, b) => a.day.localeCompare(b.day))

/** The household's week plan: saved recipes picked for the coming days. */
export function PlanProvider({ householdId, children }: { householdId: string; children: ReactNode }) {
  const { recipes } = useServices()
  const kept = useSavedRecipes()
  const online = useOnline()
  const cacheKey = `plan:${householdId}`
  const [plan, setPlan] = useState<PlannedMeal[] | null>(() => readCache<PlannedMeal[]>(cacheKey))

  const latest = useRef(0)
  const reload = useCallback(async () => {
    const ticket = ++latest.current
    try {
      const list = await recipes.plan(householdId)
      if (ticket === latest.current) setPlan(list)
    } catch {
      // Offline or a passing error: keep what is shown.
    }
  }, [recipes, householdId])

  useEffect(() => {
    // Loading from the server (an external system); the plan is set when the answer comes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (online) void reload()
  }, [online, reload])

  useEffect(() => {
    if (plan) writeCache(cacheKey, plan)
  }, [cacheKey, plan])

  // A recipe unsaved (here or on the other phone) leaves the plan with it.
  const savedIds = useMemo(() => (kept.saved ? new Set(kept.saved.map((s) => s.id)) : null), [kept.saved])
  const shown = useMemo(() => (plan && savedIds ? plan.filter((p) => savedIds.has(p.savedId)) : plan), [plan, savedIds])

  const { find, save } = kept
  const add = useCallback(
    async (recipe: Recipe, day: string) => {
      const saved = find(recipe.title) ?? (await save(recipe, false))
      const line = await recipes.planMeal(householdId, saved.id, day)
      setPlan((prev) => byDay([...(prev ?? []).filter((p) => p.id !== line.id), line]))
      return line
    },
    [find, save, recipes, householdId],
  )

  const remove = useCallback(
    async (id: string) => {
      await recipes.unplanMeal(id)
      setPlan((prev) => prev && prev.filter((p) => p.id !== id))
    },
    [recipes],
  )

  const value = useMemo(() => ({ plan: shown, canEdit: online, add, remove, reload }), [shown, online, add, remove, reload])
  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>
}

export function usePlan(): PlanContextValue {
  const v = useContext(PlanContext)
  if (!v) throw new Error('usePlan must be used inside <PlanProvider>')
  return v
}
