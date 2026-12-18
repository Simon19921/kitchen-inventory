import { useCallback, useEffect, useState } from 'react'
import { useServices } from '../services/ServicesContext'
import type { Store } from '../services/types'
import { readCache, writeCache } from '../lib/cache'
import { useOnline } from '../lib/online'

/** The household's stores (M8), from the server when online, else the copy kept on this phone. */
export function useStores(householdId: string) {
  const { stores: service } = useServices()
  const online = useOnline()
  const cacheKey = `stores:${householdId}`
  const [stores, setStoresState] = useState<Store[] | null>(() => readCache<Store[]>(cacheKey))
  const [failed, setFailed] = useState<unknown>(null)

  const setStores = useCallback(
    (next: Store[]) => {
      setStoresState(next)
      writeCache(cacheKey, next)
    },
    [cacheKey],
  )

  useEffect(() => {
    if (!online) return
    let live = true
    service
      .list(householdId)
      .then((list) => live && setStores(list))
      .catch((e) => live && setFailed(e))
    return () => {
      live = false
    }
  }, [service, householdId, online, setStores])

  return { stores, setStores, failed }
}
