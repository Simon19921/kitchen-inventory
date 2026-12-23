import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type MyHousehold, type Profile, type Role } from '../services/types'
import { clearAndroidPlan } from '../lib/androidAlerts'
import { closeShownAlerts } from '../lib/push'
import { cacheKeys, clearAllCaches, clearCache, readCache, writeCache } from '../lib/cache'
import { useSignedInSession } from './session'

type Ready = { status: 'ready'; data: MyHousehold; profile: Profile | null; fromCache: boolean }

type HouseholdState = { status: 'loading' } | { status: 'none' } | Ready | { status: 'error'; error: ServiceError }

type HouseholdContextValue = {
  state: HouseholdState
  reload: () => Promise<void>
  /** Opens another of the person's households on this phone (needs the connection). Throws a
   *  ServiceError and keeps the current one when it fails. */
  switchTo: (householdId: string) => Promise<void>
  /** Applies a change already saved on the server (no reload needed). */
  patch: (change: { data?: Partial<MyHousehold>; profile?: Partial<Profile> }) => void
}

type Cached = { data: MyHousehold; profile: Profile | null }

/** Households the person is no longer in: their food, list and prices leave this phone. */
function forgetLeft(before: Cached | null, now: MyHousehold) {
  for (const { id } of before?.data.all ?? []) {
    if (!now.all.some((h) => h.id === id)) cacheKeys('').filter((k) => k.includes(id)).forEach(clearCache)
  }
}

/** Back in front: the server is asked again (members, levels, settings), at most this often. */
const CATCH_UP_MS = 60_000

const HouseholdContext = createContext<HouseholdContextValue | null>(null)

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const { households, profiles } = useServices()
  const { userId } = useSignedInSession()
  const cacheKey = `household:${userId}`
  /** Which household this phone opens, for a person in several (M10). */
  const choiceKey = `household-choice:${userId}`
  // The household last shown on this phone appears at once, while the server is asked.
  const [state, setState] = useState<HouseholdState>(() => {
    const cached = readCache<Cached>(cacheKey)
    return cached ? { status: 'ready', ...cached, fromCache: true } : { status: 'loading' }
  })
  // Only the newest load counts: an older answer must not undo a later switch or change.
  const latestLoad = useRef(0)
  const loading = useRef(false)
  const askedAt = useRef(0)

  const show = useCallback(
    (data: MyHousehold, profile: Profile | null) => {
      forgetLeft(readCache<Cached>(cacheKey), data)
      writeCache<Cached>(cacheKey, { data, profile })
      writeCache<string>(choiceKey, data.household.id)
      // An unchanged answer keeps the same state: nothing on screen draws again.
      setState((prev) =>
        prev.status === 'ready' && !prev.fromCache && JSON.stringify([prev.data, prev.profile]) === JSON.stringify([data, profile])
          ? prev
          : { status: 'ready', data, profile, fromCache: false },
      )
    },
    [cacheKey, choiceKey],
  )

  // The profile could not be read this time: the one this phone knows stays (units, alert time).
  const keptProfile = useCallback(() => readCache<Cached>(cacheKey)?.profile ?? null, [cacheKey])

  /** `quiet`: a catch-up while the app is in use; a failure changes nothing. */
  const load = useCallback(async (quiet: boolean) => {
    // No connection: open straight from the cache instead of waiting for requests to fail.
    const offlineCache = navigator.onLine ? null : readCache<Cached>(cacheKey)
    if (offlineCache) {
      setState({ status: 'ready', ...offlineCache, fromCache: true })
      return
    }
    const ticket = ++latestLoad.current
    loading.current = true
    askedAt.current = Date.now()
    try {
      const [data, profile] = await Promise.all([households.getMine(readCache<string>(choiceKey)), profiles.getMine().catch(() => null)])
      if (ticket !== latestLoad.current) return
      loading.current = false
      if (data) {
        show(data, profile ?? keptProfile())
      } else {
        // In no household (any more): nothing of it stays on this phone.
        clearAllCaches()
        clearAndroidPlan()
        void closeShownAlerts()
        setState({ status: 'none' })
      }
    } catch (e) {
      if (ticket !== latestLoad.current) return
      loading.current = false
      if (quiet) return
      const error = e instanceof ServiceError ? e : new ServiceError('unknown')
      // Offline: open with the last saved household (read-only).
      const cached = error.code === 'network' ? readCache<Cached>(cacheKey) : null
      if (cached) {
        setState({ status: 'ready', ...cached, fromCache: true })
        return
      }
      // Never fall through to "no household" on an error: that would offer to create a
      // second one. Show the error with a retry instead, unless a screen is in use already.
      setState((prev) => (prev.status === 'ready' ? prev : { status: 'error', error }))
    }
  }, [households, profiles, cacheKey, choiceKey, show, keptProfile])
  const reload = useCallback(() => load(false), [load])

  const switchTo = useCallback(
    async (householdId: string) => {
      const [data, profile] = await Promise.all([households.getMine(householdId), profiles.getMine().catch(() => null)])
      if (!data) throw new ServiceError('not_in_household')
      latestLoad.current++
      loading.current = false
      show(data, profile ?? keptProfile())
    },
    [households, profiles, show, keptProfile],
  )

  const patch = useCallback<HouseholdContextValue['patch']>(
    (change) => {
      setState((prev) => {
        if (prev.status !== 'ready') return prev
        // Another household was opened before this save answered: its own load brings the change.
        if (change.data?.household && change.data.household.id !== prev.data.household.id) return prev
        const next: Ready = {
          ...prev,
          data: { ...prev.data, ...change.data },
          profile: prev.profile && change.profile ? { ...prev.profile, ...change.profile } : prev.profile,
        }
        writeCache<Cached>(cacheKey, { data: next.data, profile: next.profile })
        return next
      })
      // A load still under way may have read the server before this change: ask again.
      if (loading.current) void reload()
    },
    [cacheKey, reload],
  )

  useEffect(() => {
    // Initial load: online, reload() only sets state after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload()
  }, [reload])

  // Opened from the cache without an answer: ask again once the connection is back, and now and
  // then (a phone on weak signal can say it is online).
  const fromCache = state.status === 'ready' && state.fromCache
  useEffect(() => {
    if (!fromCache) return
    const onOnline = () => void reload()
    const again = setInterval(() => {
      if (navigator.onLine && !loading.current) void reload()
    }, 30_000)
    window.addEventListener('online', onOnline)
    return () => {
      clearInterval(again)
      window.removeEventListener('online', onOnline)
    }
  }, [fromCache, reload])

  // The app can stay open for days: see new or removed members and changed levels.
  const ready = state.status === 'ready'
  useEffect(() => {
    if (!ready) return
    const catchUp = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return
      if (!loading.current && Date.now() - askedAt.current >= CATCH_UP_MS) void load(true)
    }
    document.addEventListener('visibilitychange', catchUp)
    return () => document.removeEventListener('visibilitychange', catchUp)
  }, [ready, load])

  return <HouseholdContext.Provider value={{ state, reload, switchTo, patch }}>{children}</HouseholdContext.Provider>
}

export function useHousehold(): HouseholdContextValue {
  const v = useContext(HouseholdContext)
  if (!v) throw new Error('useHousehold must be used inside <HouseholdProvider>')
  return v
}

function useReady(): Ready {
  const { state } = useHousehold()
  if (state.status !== 'ready') throw new Error('household used before it loaded')
  return state
}

/** The loaded household. Only use below the household gate. */
export function useMyHousehold(): MyHousehold {
  return useReady().data
}

/** My profile, or null when it could not be loaded. */
export function useMyProfile(): Profile | null {
  return useReady().profile
}

/** The signed-in person's display name in their household (falls back to their email). */
export function useMyDisplayName(): string {
  const session = useSignedInSession()
  const { members } = useMyHousehold()
  return members.find((m) => m.userId === session.userId)?.displayName || session.email
}

export function useAmIOwner(): boolean {
  return useMyRole() === 'owner'
}

/** My level in the open household ('recipes' when unknown: the server decides anyway). */
export function useMyRole(): Role {
  const session = useSignedInSession()
  const { members } = useMyHousehold()
  return members.find((m) => m.userId === session.userId)?.role ?? 'recipes'
}

/** What my level lets me do here (the server checks it again). */
export function useCan(): { editInventory: boolean; manage: boolean } {
  const role = useMyRole()
  return { editInventory: role !== 'recipes', manage: role === 'owner' || role === 'manager' }
}

/** For screens outside the household gate: true while unknown. */
export function useCanEditInventoryIfLoaded(): boolean {
  const { state } = useHousehold()
  const session = useSignedInSession()
  if (state.status !== 'ready') return true
  return state.data.members.find((m) => m.userId === session.userId)?.role !== 'recipes'
}
