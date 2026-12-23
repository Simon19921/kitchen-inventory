import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type PlanMeal, type PlannedMeal, type Recipe } from '../services/types'
import { readCache, writeCache } from '../lib/cache'
import { useOnline } from '../lib/online'
import { useRetry } from '../lib/retry'
import { useSavedRecipes } from './saved'

type PlanContextValue = {
  /** null until the first load (from the server or the offline cache); by day. */
  plan: PlannedMeal[] | null
  canEdit: boolean
  /** Plans a recipe for a day's meal, saving it first if it isn't saved yet. `generated`: the
   *  week plan generator made it, so it is saved only until its last planned day. */
  add: (recipe: Recipe, day: string, opts?: { meal?: PlanMeal; leftovers?: boolean; generated?: boolean }) => Promise<PlannedMeal>
  /** Plans a restaurant or takeout meal, with an optional name (2026-12-20). One already planned for
   *  that meal stays as it is, unless `rename` is given with a new name. */
  addRestaurant: (day: string, meal: PlanMeal, name: string | null, rename?: boolean) => Promise<PlannedMeal>
  remove: (id: string) => Promise<void>
  /** The list as the server has it now, or null when it can't be read. */
  reload: () => Promise<PlannedMeal[] | null>
}

type PlanRun = { done: number; total: number }
type PlanReporter = { onMessage: (text: string) => void; onError: (e: unknown) => void }
const running = new Map<string, PlanRun>()
const reporters = new Map<string, PlanReporter>()
const watchers = new Set<() => void>()

/** The week plan the AI is making, by household: it goes on when the page is left, so it is kept
 *  outside the page, which then can't start a second one over the same empty slots. */
export const planRuns = {
  get: (householdId: string) => running.get(householdId) ?? null,
  set(householdId: string, run: PlanRun | null) {
    if (run) running.set(householdId, run)
    else running.delete(householdId)
    for (const tell of watchers) tell()
  },
  listen(householdId: string, reporter: PlanReporter) {
    reporters.set(householdId, reporter)
    return () => {
      reporters.delete(householdId)
    }
  },
  reporter: (householdId: string) => reporters.get(householdId),
}
const watch = (tell: () => void) => {
  watchers.add(tell)
  return () => {
    watchers.delete(tell)
  }
}
export function usePlanRun(householdId: string): PlanRun | null {
  return useSyncExternalStore(watch, () => planRuns.get(householdId))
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
  const [lost, setLost] = useState(false)
  const reload = useCallback(async () => {
    const ticket = ++latest.current
    try {
      const list = await recipes.plan(householdId)
      if (ticket === latest.current) {
        setPlan(list)
        setLost(false)
      }
      return list
    } catch (e) {
      // Offline or a passing error: keep what is shown.
      if (ticket === latest.current) setLost(e instanceof ServiceError && e.code === 'network')
      return null
    }
  }, [recipes, householdId])

  useEffect(() => {
    // Loading from the server (an external system); the plan is set when the answer comes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (online) void reload()
  }, [online, reload])
  useRetry(online && lost, reload)

  useEffect(() => {
    if (plan) writeCache(cacheKey, plan)
  }, [cacheKey, plan])

  // A recipe unsaved (here or on the other phone) leaves the plan with it.
  const savedIds = useMemo(() => (kept.saved ? new Set(kept.saved.map((s) => s.id)) : null), [kept.saved])
  // A meal planned on another phone may use a recipe this phone has not loaded yet: load the
  // saved recipes once for it. One that is really gone is not asked for again.
  const { reload: reloadSaved } = kept
  const askedFor = useRef(new Set<string>())
  useEffect(() => {
    if (!online || !plan || !savedIds) return
    const unknown = plan.flatMap((p) => (p.savedId !== null && !savedIds.has(p.savedId) && !askedFor.current.has(p.savedId) ? [p.savedId] : []))
    if (unknown.length === 0) return
    for (const id of unknown) askedFor.current.add(id)
    void reloadSaved()
  }, [online, plan, savedIds, reloadSaved])

  // Back in front (the phone was on another app): catch up with the other phone.
  useEffect(() => {
    if (!online) return
    const catchUp = () => {
      if (document.visibilityState !== 'visible') return
      void reload()
      void reloadSaved()
    }
    document.addEventListener('visibilitychange', catchUp)
    return () => document.removeEventListener('visibilitychange', catchUp)
  }, [online, reload, reloadSaved])
  const shown = useMemo(() => (plan && savedIds ? plan.filter((p) => p.restaurant || (p.savedId !== null && savedIds.has(p.savedId))) : plan), [plan, savedIds])

  const { find, save, keepUntil } = kept
  const add = useCallback(
    async (recipe: Recipe, day: string, opts: { meal?: PlanMeal; leftovers?: boolean; generated?: boolean } = {}) => {
      const saved = find(recipe.title) ?? (await save(recipe, false, opts.generated ? day : undefined))
      // A generated recipe planned for a later day (its leftovers, or again) stays until then.
      if (saved.plannedUntil && saved.plannedUntil < day) await keepUntil(saved.id, day)
      const line = await recipes.planMeal(householdId, saved.id, day, opts.meal ?? 'supper', opts.leftovers ?? false).catch((e: unknown) => {
        // Removed on the other phone: "the list is up to date now" has to be true.
        if (e instanceof ServiceError && e.code === 'saved_gone') void reloadSaved()
        throw e
      })
      setPlan((prev) => byDay([...(prev ?? []).filter((p) => p.id !== line.id), line]))
      return line
    },
    [find, save, keepUntil, recipes, householdId, reloadSaved],
  )

  const addRestaurant = useCallback(
    async (day: string, meal: PlanMeal, name: string | null, rename = false) => {
      const line = await recipes.planRestaurant(householdId, day, meal, name, rename)
      // One meal out per day and meal: a new name replaces the line that was there.
      setPlan((prev) => byDay([...(prev ?? []).filter((p) => p.id !== line.id && !(p.restaurant && p.day === day && p.meal === meal)), line]))
      return line
    },
    [recipes, householdId],
  )

  const remove = useCallback(
    async (id: string) => {
      await recipes.unplanMeal(id)
      setPlan((prev) => prev && prev.filter((p) => p.id !== id))
    },
    [recipes],
  )

  const value = useMemo(() => ({ plan: shown, canEdit: online, add, addRestaurant, remove, reload }), [shown, online, add, addRestaurant, remove, reload])
  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>
}

export function usePlan(): PlanContextValue {
  const v = useContext(PlanContext)
  if (!v) throw new Error('usePlan must be used inside <PlanProvider>')
  return v
}
