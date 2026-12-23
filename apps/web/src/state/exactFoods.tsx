import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { readCache, writeCache } from '../lib/cache'
import { useOnline } from '../lib/online'
import { normalizeFoodName } from '../lib/shelfLife'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type ExactFood } from '../services/types'

type ExactFoodsValue = {
  /** The names of the foods that count only under their own name (lib/atHome.ts). */
  names: readonly string[]
  reload: () => Promise<void>
  /** The names once the load under way has ended, or those the phone has when it takes too long. */
  loaded: () => Promise<readonly string[]>
  /** Shown at once; put back if the save fails. */
  countOnlyAs: (name: string) => Promise<void>
  countAgain: (name: string) => Promise<void>
}

const ExactFoodsContext = createContext<ExactFoodsValue | null>(null)

/** How long to wait for the names when something else needs them: on a weak signal a load may never answer. */
const WAIT_MS = 3000

/** A food not saved yet. */
const NEW = 'new:'

/** The household's foods that count only under their own name (owner request 2026-12-23), one state
 *  for the list, the regulars and ticking off what was bought; kept on the phone for the store. */
export function ExactFoodsProvider({ householdId, children }: { householdId: string; children: ReactNode }) {
  const { shopping } = useServices()
  const online = useOnline()
  const key = `exact:${householdId}`
  const [foods, setFoods] = useState<ExactFood[]>(() => readCache<ExactFood[]>(key) ?? [])
  const current = useRef(foods)
  const set = useCallback(
    (change: (all: ExactFood[]) => ExactFood[]) => {
      current.current = change(current.current)
      setFoods(current.current)
      writeCache(key, current.current)
    },
    [key],
  )
  /** Saves run one after the other. */
  const saving = useRef<Promise<unknown>>(Promise.resolve())
  const changes = useRef(0)
  const made = useRef(0)
  /** The saved id of each food added here. */
  const savedIds = useRef(new Map<string, string>())
  const loading = useRef<Promise<void> | null>(null)

  const reload = useCallback(() => {
    loading.current ??= (async () => {
      try {
        for (;;) {
          // Every save, those made while waiting too: `changes` already counts them.
          for (let last; last !== saving.current; ) await (last = saving.current)
          const at = changes.current
          const list = await shopping.exactFoods(householdId)
          // A change made here while this was loading is the newer one: read again after it.
          if (changes.current === at) return set(() => list)
        }
      } catch {
        // What the phone kept stays.
      } finally {
        loading.current = null
      }
    })()
    return loading.current
  }, [shopping, householdId, set])

  useEffect(() => {
    if (online) void reload()
    // Back in front (the phone was on another app): catch up with the other phone.
    const seen = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) void reload()
    }
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [online, reload])

  const loaded = useCallback(async () => {
    if (loading.current) await Promise.race([loading.current, new Promise((done) => setTimeout(done, WAIT_MS))])
    return current.current.map((f) => f.name)
  }, [])

  const queue = useCallback((save: () => Promise<void>) => {
    changes.current++
    const mine = saving.current.then(save)
    saving.current = mine.catch(() => {})
    return mine
  }, [])

  const countOnlyAs = useCallback(
    async (name: string) => {
      if (!navigator.onLine) throw new ServiceError('network')
      const same = normalizeFoodName(name)
      if (current.current.some((f) => normalizeFoodName(f.name) === same)) return
      const food = { id: `${NEW}${++made.current}`, name }
      set((all) => [...all, food])
      await queue(async () => {
        try {
          const saved = await shopping.addExactFood(householdId, name)
          savedIds.current.set(food.id, saved.id)
          set((all) => all.map((f) => (f.id === food.id ? saved : f)))
        } catch (e) {
          set((all) => all.filter((f) => f.id !== food.id))
          throw e
        }
      })
    },
    [shopping, householdId, set, queue],
  )

  const countAgain = useCallback(
    async (name: string) => {
      if (!navigator.onLine) throw new ServiceError('network')
      const same = normalizeFoodName(name)
      // Two spellings may both be there ("Pain fesse", "Pains fesses"): both go.
      const gone = current.current.filter((f) => normalizeFoodName(f.name) === same)
      set((all) => all.filter((f) => !gone.includes(f)))
      await queue(async () => {
        let done = 0
        try {
          for (const food of gone) {
            const id = savedIds.current.get(food.id) ?? food.id
            // Never saved (its save failed): nothing to remove.
            if (!id.startsWith(NEW)) await shopping.removeExactFood(id)
            done++
          }
        } catch (e) {
          set((all) => [...all, ...gone.slice(done)])
          throw e
        }
      })
    },
    [shopping, set, queue],
  )

  const names = useMemo(() => foods.map((f) => f.name), [foods])
  const value = useMemo(() => ({ names, reload, loaded, countOnlyAs, countAgain }), [names, reload, loaded, countOnlyAs, countAgain])
  return <ExactFoodsContext.Provider value={value}>{children}</ExactFoodsContext.Provider>
}

export function useExactFoods(): ExactFoodsValue {
  const v = useContext(ExactFoodsContext)
  if (!v) throw new Error('useExactFoods must be used inside <ExactFoodsProvider>')
  return v
}
