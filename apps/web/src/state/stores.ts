import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useServices } from '../services/ServicesContext'
import { BANNERS, type Store } from '../services/types'
import { readCache, writeCache } from '../lib/cache'
import { useOnline } from '../lib/online'

/**
 * The chains the household compares (M8; chains only since 2026-12-20), from the server when
 * online, else the copy kept on this phone. In the chains' order, named in the app's language
 * ("Tigre Géant" in French).
 */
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

  const { t, i18n } = useTranslation()
  const named = useMemo(
    () =>
      stores
        ?.filter((s) => BANNERS.includes(s.banner))
        .map((s) => ({ ...s, name: t(`stores.chain.${s.banner}`) }))
        .sort((a, b) => BANNERS.indexOf(a.banner) - BANNERS.indexOf(b.banner)) ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- names follow the language
    [stores, t, i18n.language],
  )
  return { stores: named, rawStores: stores, setStores, failed }
}
