import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { readCache, writeCache } from '../lib/cache'
import { orderedAisles, type Aisle } from '../lib/aisles'
import { useServices } from '../services/ServicesContext'
import { useMyHousehold } from './household'

/** Saves run one after the other, and a page that opens meanwhile reads after them. */
let saving: Promise<unknown> = Promise.resolve()

/** The household's order of aisles (owner request 2026-12-22), kept on the phone for the store. */
export function useAisleOrder() {
  const { shopping } = useServices()
  const { household } = useMyHousehold()
  const key = `aisles:${household.id}`
  const [saved, setSaved] = useState<string[]>(() => readCache<string[]>(key) ?? [])
  const changed = useRef(false)

  useEffect(() => {
    let live = true
    saving
      .then(() => shopping.aisleOrder(household.id))
      .then((order) => {
        // A change made here while this was loading is the newer one.
        if (!live || changed.current) return
        setSaved(order)
        writeCache(key, order)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [shopping, household.id, key])

  const save = useCallback(
    async (order: string[]) => {
      const before = saved
      changed.current = true
      setSaved(order)
      writeCache(key, order)
      const mine = saving.then(() => shopping.setAisleOrder(household.id, order))
      saving = mine.catch(() => {})
      try {
        await mine
      } catch (e) {
        setSaved(before)
        writeCache(key, before)
        throw e
      }
    },
    [shopping, household.id, key, saved],
  )

  const order: Aisle[] = useMemo(() => orderedAisles(saved), [saved])
  return { order, custom: saved.length > 0, save }
}
