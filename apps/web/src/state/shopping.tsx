import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type NewShoppingItem, type ShoppingChange, type ShoppingItem } from '../services/types'
import { readCache, writeCache } from '../lib/cache'
import { useOnline } from '../lib/online'
import { useRetry } from '../lib/retry'
import { lookAgain } from '../lib/noAnswer'
import { sameTry } from '../lib/sameTry'
import { rememberNames } from '../lib/usedNames'
import { missingForList } from '../lib/recipes'
import { normalizeFoodName } from '../lib/shelfLife'
import type { Recipe } from '../services/types'

type ShoppingContextValue = {
  /** null until the first load (from the server or the offline cache). Oldest first. */
  items: ShoppingItem[] | null
  /** Why the first load failed, with nothing kept on this phone to show. */
  loadError: unknown
  reload: () => Promise<void>
  /** Changes need the connection: the list is read-only offline (as the inventory). */
  canEdit: boolean
  add: (items: NewShoppingItem[]) => Promise<ShoppingItem[]>
  /** A recipe's missing ingredients, without those already to buy in the same amount. */
  addMissing: (recipe: Recipe) => Promise<void>
  setChecked: (id: string, checked: boolean) => Promise<void>
  /** Only the fields given change. null: the line was removed meanwhile. */
  change: (id: string, patch: LinePatch) => Promise<ShoppingItem | null>
  remove: (ids: string[]) => Promise<void>
}

type LinePatch = Partial<{ name: string; quantity: string | null }>

/** Hidden longer than this, the list is loaded again when the app comes back. */
const AWAY_MS = 20_000

const ShoppingContext = createContext<ShoppingContextValue | null>(null)

function apply(items: ShoppingItem[], change: ShoppingChange): ShoppingItem[] {
  if (change.type === 'remove') return items.filter((i) => i.id !== change.id)
  const at = items.findIndex((i) => i.id === change.item.id)
  if (at < 0) return [...items, change.item].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const next = items.slice()
  next[at] = change.item
  return next
}

/** The household's shopping list, live on every phone (M5 basic list; M7 adds the rest). */
export function ShoppingProvider({ householdId, children }: { householdId: string; children: ReactNode }) {
  const { shopping } = useServices()
  const online = useOnline()
  const cacheKey = `shopping:${householdId}`
  const [items, setItems] = useState<ShoppingItem[] | null>(() => readCache<ShoppingItem[]>(cacheKey))
  const [loadError, setLoadError] = useState<unknown>(null)
  // Live changes that arrive during a full reload are replayed on top of it.
  const loading = useRef(0)
  const buffered = useRef<ShoppingChange[]>([])
  const latest = useRef(0)

  const refresh = useCallback(async () => {
    const ticket = ++latest.current
    loading.current++
    try {
      const list = await shopping.list(householdId)
      if (ticket === latest.current) {
        setItems(buffered.current.reduce(apply, list))
        setLoadError(null)
      }
    } catch (e) {
      // Offline or a passing error: keep what is shown (the page says so only when it is nothing);
      // the next connection reloads.
      if (ticket === latest.current) setLoadError(e)
    } finally {
      if (--loading.current === 0) buffered.current = []
    }
  }, [shopping, householdId])

  useEffect(() => {
    if (items) writeCache(cacheKey, items)
  }, [cacheKey, items])

  useEffect(
    () =>
      shopping.subscribe(
        householdId,
        (change) => {
          if (loading.current > 0) buffered.current.push(change)
          setItems((prev) => apply(prev ?? [], change))
        },
        (status) => {
          if (status === 'live') void refresh()
        },
      ),
    [shopping, householdId, refresh],
  )

  useEffect(() => {
    if (online) void refresh()
  }, [online, refresh])

  // Back after a while on another app: changes may have been missed while the phone slept.
  useEffect(() => {
    let hiddenAt: number | null = null
    const seen = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt ??= Date.now()
        return
      }
      if (hiddenAt !== null && Date.now() - hiddenAt > AWAY_MS && navigator.onLine) void refresh()
      hiddenAt = null
    }
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [refresh])

  useRetry(online && loadError instanceof ServiceError && loadError.code === 'network', refresh)

  const reload = useCallback(() => {
    setLoadError(null)
    return refresh()
  }, [refresh])

  const guard = useCallback(() => {
    if (!navigator.onLine) throw new ServiceError('network')
  }, [])

  const add = useCallback(
    async (list: NewShoppingItem[]) => {
      guard()
      const created = await sameTry(['line', householdId, list], list.length, (ids) =>
        shopping.add(householdId, list, ids).catch(async (e: unknown) => {
          const there = (await lookAgain(e, () => shopping.list(householdId))).filter((i) => ids.includes(i.id))
          if (there.length === 0) throw e
          return there
        }),
      )
      rememberNames(householdId, created.map((i) => i.name))
      setItems((prev) => created.reduce((all, item) => apply(all, { type: 'upsert', item }), prev ?? []))
      return created
    },
    [guard, shopping, householdId],
  )

  const addMissing = useCallback(
    async (recipe: Recipe) => {
      const key = (l: NewShoppingItem) => JSON.stringify([normalizeFoodName(l.name), l.quantity ?? null])
      const listed = new Set((items ?? []).filter((i) => !i.checked).map(key))
      const lines = missingForList(recipe).filter((l) => !listed.has(key(l)))
      if (lines.length) await add(lines)
    },
    [add, items],
  )

  const setChecked = useCallback(
    async (id: string, checked: boolean) => {
      guard()
      // Shown at once; put back if the server refuses.
      const before = items?.find((i) => i.id === id)
      if (before) setItems((prev) => apply(prev ?? [], { type: 'upsert', item: { ...before, checked } }))
      try {
        const updated = await shopping.update(id, { checked })
        // Removed on another phone meanwhile: it goes from this list too.
        setItems((prev) => apply(prev ?? [], updated ? { type: 'upsert', item: updated } : { type: 'remove', id }))
      } catch (e) {
        // Only the tick, and only if the line is still there: another phone may have changed the rest.
        if (before) setItems((prev) => (prev ?? []).map((i) => (i.id === id ? { ...i, checked: before.checked } : i)))
        throw e
      }
    },
    [guard, shopping, items],
  )

  const change = useCallback(
    async (id: string, patch: LinePatch) => {
      guard()
      const updated = await shopping.update(id, patch)
      if (updated) rememberNames(householdId, [updated.name])
      setItems((prev) => apply(prev ?? [], updated ? { type: 'upsert', item: updated } : { type: 'remove', id }))
      return updated
    },
    [guard, shopping, householdId],
  )

  const remove = useCallback(
    async (ids: string[]) => {
      guard()
      await shopping.remove(ids)
      const gone = new Set(ids)
      rememberNames(householdId, (items ?? []).filter((i) => gone.has(i.id)).map((i) => i.name))
      setItems((prev) => (prev ?? []).filter((i) => !gone.has(i.id)))
    },
    [guard, shopping, householdId, items],
  )

  const value = useMemo(() => ({ items, loadError: items ? null : loadError, reload, canEdit: online, add, addMissing, setChecked, change, remove }), [items, loadError, reload, online, add, addMissing, setChecked, change, remove])
  return <ShoppingContext.Provider value={value}>{children}</ShoppingContext.Provider>
}

export function useShopping(): ShoppingContextValue {
  const v = useContext(ShoppingContext)
  if (!v) throw new Error('useShopping must be used inside <ShoppingProvider>')
  return v
}
