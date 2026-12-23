import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useServices } from '../services/ServicesContext'
import {
  ServiceError,
  type InventoryChange,
  type InventoryItem,
  type ItemLocation,
  type ItemPatch,
  type RemovedAs,
  type SeenFood,
  type NewItem,
} from '../services/types'
import { readCache, writeCache } from '../lib/cache'
import { expiryForChange, expiryForNew } from '../lib/shelfLife'
import { sameTry } from '../lib/sameTry'
import { beforeTap, forgetTap, hasPatch, lookAgain, noteTap } from '../lib/noAnswer'
import { useOnline } from '../lib/online'
import { useRetry } from '../lib/retry'
import { useCan } from './household'

export type SyncState = 'syncing' | 'synced' | 'offline' | 'error'

type InventoryContextValue = {
  /** null until the first load (from the server or the offline cache). */
  items: InventoryItem[] | null
  sync: SyncState
  lastSyncedAt: Date | null
  /** Changes need the connection and a level that allows them (not "Recipes and list"). */
  canEdit: boolean
  /** The person's level lets them change the inventory (online or not). */
  allowed: boolean
  /** false when the server could not be read. */
  refresh: () => Promise<boolean>
  /** The list as the server has it, once loaded (not the phone's copy from last time). */
  latest: () => Promise<InventoryItem[]>
  add: (item: NewItem) => Promise<InventoryItem>
  /** A function gets the food as the server has it now, and returns the change. */
  /** `tap`: the name of a one-tap button whose change counts from the amount there is (lib/noAnswer.ts). */
  update: (id: string, change: ItemPatch | ((now: InventoryItem) => ItemPatch), tap?: string) => Promise<InventoryItem>
  /** One package opened out of several (lib/proposals.ts): `rest` is a change to the closed ones,
   *  `opened` the item it becomes, made from them. The same `newId` for a second try. */
  openOne: (id: string, newId: string, rest: ItemPatch, opened: (closed: InventoryItem) => NewItem) => Promise<void>
  /** `as`: used up or thrown out (counted for the month). */
  remove: (id: string, as?: RemovedAs) => Promise<void>
  /** Removes every item in one place. Returns the ids removed, for undo. */
  clearLocation: (location: ItemLocation) => Promise<string[]>
  /** Removes a food only if it is still as the person saw it. false: another phone changed or removed it. */
  removeSeen: (food: SeenFood, as: RemovedAs) => Promise<boolean>
  /** Returns the foods that are back. */
  restore: (ids: string[]) => Promise<InventoryItem[]>
}

type Cached = { items: InventoryItem[]; syncedAt: string }

/** Hidden longer than this, the list is loaded again when the app comes back. */
const AWAY_MS = 20_000

const InventoryContext = createContext<InventoryContextValue | null>(null)

function apply(items: InventoryItem[], change: InventoryChange): InventoryItem[] {
  if (change.type === 'remove') return items.filter((i) => i.id !== change.id)
  const rest = items.filter((i) => i.id !== change.item.id)
  return [...rest, change.item]
}

export function InventoryProvider({ householdId, children }: { householdId: string; children: ReactNode }) {
  const { inventory } = useServices()
  const online = useOnline()
  const cacheKey = `inventory:${householdId}`
  const [cached] = useState(() => readCache<Cached>(cacheKey))
  const [items, setItems] = useState<InventoryItem[] | null>(cached?.items ?? null)
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(cached ? new Date(cached.syncedAt) : null)
  const [sync, setSync] = useState<SyncState>('syncing')
  // The latest list, for changes that depend on the item as it is (estimated expiry dates).
  const itemsRef = useRef(items)
  useEffect(() => {
    itemsRef.current = items
  }, [items])

  // Live changes that arrive while a full reload is in flight are replayed on top of it,
  // so a slightly older snapshot never hides them.
  const loading = useRef(0)
  const buffered = useRef<InventoryChange[]>([])
  const latestLoad = useRef(0)
  // False while the list is still the phone's copy from last time (see whenLoaded).
  const loaded = useRef(false)
  const waiting = useRef<Array<{ done: () => void; failed: (e: unknown) => void }>>([])

  const markSynced = useCallback(() => {
    setLastSyncedAt(new Date())
    setSync('synced')
  }, [])

  /** `quietly`: a try by itself, which changes what is shown only once it succeeds. */
  const load = useCallback(async (quietly: boolean) => {
    const ticket = ++latestLoad.current
    loading.current++
    if (!quietly) setSync('syncing')
    try {
      const list = await inventory.list(householdId)
      // A newer load is on its way.
      if (ticket !== latestLoad.current) return true
      const now = buffered.current.reduce(apply, list)
      itemsRef.current = now
      setItems(now)
      markSynced()
      loaded.current = true
      waiting.current.splice(0).forEach((w) => w.done())
      return true
    } catch (e) {
      if (ticket !== latestLoad.current) return true
      const network = !navigator.onLine || (e instanceof ServiceError && e.code === 'network')
      setSync(network ? 'offline' : 'error')
      waiting.current.splice(0).forEach((w) => w.failed(e))
      return false
    } finally {
      if (--loading.current === 0) buffered.current = []
    }
  }, [inventory, householdId, markSynced])
  const refresh = useCallback(() => load(false), [load])
  const retry = useCallback(() => load(true), [load])
  useRetry(online && sync === 'offline', retry)

  /** Waits for the first list from the server: a change worked out from the phone's old copy could
   *  undo what another phone changed since (a typed date, an amount). */
  const whenLoaded = useCallback(
    () =>
      loaded.current
        ? Promise.resolve()
        : new Promise<void>((done, failed) => {
            waiting.current.push({ done, failed })
            if (loading.current === 0) void refresh()
          }),
    [refresh],
  )

  const latest = useCallback(() => whenLoaded().then(() => itemsRef.current ?? []), [whenLoaded])

  // Save what we show, for the next offline start.
  useEffect(() => {
    if (items && lastSyncedAt) writeCache<Cached>(cacheKey, { items, syncedAt: lastSyncedAt.toISOString() })
  }, [cacheKey, items, lastSyncedAt])

  // Live feed. Every (re)connection reloads the list to catch changes missed meanwhile.
  useEffect(() => {
    return inventory.subscribe(
      householdId,
      (change) => {
        if (loading.current > 0) buffered.current.push(change)
        setItems((prev) => apply(prev ?? [], change))
        markSynced()
      },
      (status) => {
        if (status === 'live') void refresh()
        else setSync(navigator.onLine ? 'syncing' : 'offline')
      },
    )
  }, [inventory, householdId, refresh, markSynced])

  // First load, and again whenever the connection comes back.
  useEffect(() => {
    // refresh() talks to the server, then sets state with the result.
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

  const shownSync: SyncState = online ? sync : 'offline'
  const allowed = useCan().editInventory
  const canEdit = shownSync !== 'offline' && allowed

  const guard = useCallback(() => {
    if (!navigator.onLine) throw new ServiceError('network')
  }, [])

  const add = useCallback(
    async (item: NewItem) => {
      guard()
      const created = await sameTry(['food', householdId, item], 1, ([id]) =>
        inventory.add(householdId, { ...item, ...expiryForNew(item) }, id).catch(async (e: unknown) => {
          const there = (await lookAgain(e, () => inventory.list(householdId))).find((i) => i.id === id)
          if (!there) throw e
          return there
        }),
      )
      setItems((prev) => apply(prev ?? [], { type: 'upsert', item: created }))
      return created
    },
    [guard, inventory, householdId],
  )

  const update = useCallback(
    async (id: string, change: ItemPatch | ((now: InventoryItem) => ItemPatch), tap?: string) => {
      guard()
      await whenLoaded()
      const what = `${tap}:${id}`
      const now = itemsRef.current?.find((i) => i.id === id)
      const current = now && tap ? beforeTap(what, now) : now
      if (!current && typeof change === 'function') throw new ServiceError('item_gone')
      const patch = typeof change === 'function' ? change(current!) : change
      // An earlier tap was saved, its dates too: only the amount again, a date typed since stays.
      const full = current !== now ? { quantity: patch.quantity } : current ? { ...patch, ...expiryForChange(current, patch) } : patch
      const updated = await inventory.update(id, full).catch(async (e: unknown) => {
        // Removed on another phone meanwhile: drop it here too, then say so.
        if (e instanceof ServiceError && e.code === 'item_gone') setItems((prev) => apply(prev ?? [], { type: 'remove', id }))
        const list = await lookAgain(e, () => inventory.list(householdId)).catch((err: unknown) => {
          if (tap && current && full.quantity != null && err instanceof ServiceError && err.unsure) noteTap(what, current, full.quantity)
          throw err
        })
        const there = list.find((i) => i.id === id)
        // Read, and not saved: neither was any earlier tap.
        if (tap) forgetTap(what)
        if (!there || !hasPatch(there, full)) throw e
        return there
      })
      if (tap) forgetTap(what)
      setItems((prev) => apply(prev ?? [], { type: 'upsert', item: updated }))
      return updated
    },
    [guard, inventory, householdId, whenLoaded],
  )

  const openOne = useCallback(
    async (id: string, newId: string, rest: ItemPatch, opened: (closed: InventoryItem) => NewItem) => {
      guard()
      await whenLoaded()
      const now = itemsRef.current?.find((i) => i.id === id)
      if (!now) throw new ServiceError('item_gone')
      const closed = { ...rest, ...expiryForChange(now, rest) }
      const one = opened({ ...now, ...closed })
      const pair = await inventory.openOne(id, newId, closed, { ...one, ...expiryForNew(one) }).catch(async (e: unknown) => {
        const list = await lookAgain(e, () => inventory.list(householdId))
        const [left, there] = [list.find((i) => i.id === id), list.find((i) => i.id === newId)]
        // Being there isn't enough: a second try may carry a correction that wasn't saved.
        const details = { ...one, ...expiryForNew(one), addedAt: undefined, quantity: undefined, daysLeft: undefined }
        const wanted = { ...closed, quantity: closed.quantity == null ? undefined : closed.quantity - 1 }
        if (!left || !there || !hasPatch(there, details) || !hasPatch(left, wanted)) throw e
        return [left, there]
      })
      setItems((prev) => pair.reduce<InventoryItem[]>((all, item) => apply(all, { type: 'upsert', item }), prev ?? []))
    },
    [guard, inventory, householdId, whenLoaded],
  )

  const remove = useCallback(
    async (id: string, as?: RemovedAs) => {
      guard()
      await inventory.remove(id, as)
      setItems((prev) => apply(prev ?? [], { type: 'remove', id }))
    },
    [guard, inventory],
  )

  const removeSeen = useCallback(
    async (food: SeenFood, as: RemovedAs) => {
      guard()
      const removed = await inventory.removeSeen(food, as).catch(async (e: unknown) => {
        // No answer: gone from the list now, so it was saved.
        if ((await lookAgain(e, () => inventory.list(householdId))).some((i) => i.id === food.id)) throw e
        return true
      })
      if (removed) setItems((prev) => apply(prev ?? [], { type: 'remove', id: food.id }))
      return removed
    },
    [guard, inventory, householdId],
  )

  const clearLocation = useCallback(
    async (location: ItemLocation) => {
      guard()
      const ids = await inventory.clearLocation(householdId, location)
      const gone = new Set(ids)
      setItems((prev) => (prev ?? []).filter((i) => !gone.has(i.id)))
      return ids
    },
    [guard, inventory, householdId],
  )

  const restore = useCallback(
    async (ids: string[]) => {
      guard()
      try {
        const back = await inventory.restore(ids)
        setItems((prev) => back.reduce((list, item) => apply(list, { type: 'upsert', item }), prev ?? []))
        return back
      } catch (e) {
        // Part of a big Undo may be back already: reload the list so it matches the database.
        const list = await inventory.list(householdId).catch(() => null)
        if (list) setItems(list)
        // Only the answer was lost: they are all back.
        const back = list?.filter((i) => ids.includes(i.id)) ?? []
        if (back.length > 0 && back.length === new Set(ids).size) return back
        throw e
      }
    },
    [guard, inventory, householdId],
  )

  const value = useMemo(
    () => ({ items, sync: shownSync, lastSyncedAt, canEdit, allowed, refresh, latest, add, update, openOne, remove, removeSeen, clearLocation, restore }),
    [items, shownSync, lastSyncedAt, canEdit, allowed, refresh, latest, add, update, openOne, remove, removeSeen, clearLocation, restore],
  )
  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>
}

export function useInventory(): InventoryContextValue {
  const v = useContext(InventoryContext)
  if (!v) throw new Error('useInventory must be used inside <InventoryProvider>')
  return v
}
