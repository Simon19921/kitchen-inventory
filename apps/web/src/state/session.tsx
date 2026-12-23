import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useServices } from '../services/ServicesContext'
import type { Session } from '../services/types'
import { clearAndroidPlan } from '../lib/androidAlerts'
import { clearAllCaches } from '../lib/cache'
import { closeShownAlerts, usePushDevice } from '../lib/push'

type SessionState = { status: 'loading' } | { status: 'signedOut' } | { status: 'signedIn'; session: Session }

const SessionContext = createContext<SessionState>({ status: 'loading' })

export function SessionProvider({ children }: { children: ReactNode }) {
  const { auth } = useServices()
  const device = usePushDevice()
  // A known person's screens open at once from the phone's cache; an expired sign-in is renewed
  // meanwhile, and one the server refuses goes to the sign-in screen (which clears the cache).
  // The server checks every request, whatever this shows.
  const [state, setState] = useState<SessionState>(() => {
    const known = auth.remembered?.()
    return known ? { status: 'signedIn', session: known } : { status: 'loading' }
  })

  useEffect(() => {
    let active = true
    const apply = (s: Session | null) => {
      if (!active) return
      // Signed out: drop cached household data so the next person on this phone sees nothing.
      if (!s) {
        clearAllCaches()
        clearAndroidPlan()
        void closeShownAlerts()
        // A refused session would otherwise keep getting the household's food by push. Asks
        // nothing of the person; without a session the server drops the address when it fails.
        if (navigator.onLine) void device.unsubscribe().catch(() => null)
      }
      setState((prev) => {
        // Token refreshes re-send the same user: keep the same object to avoid re-renders.
        // (Adding an email to a guest account changes the session: same user, new email.)
        const p = prev.status === 'signedIn' ? prev.session : null
        if (s && p && p.userId === s.userId && p.email === s.email && p.anonymous === s.anonymous) return prev
        return s ? { status: 'signedIn', session: s } : { status: 'signedOut' }
      })
    }
    void auth.getSession().then(apply)
    const unsubscribe = auth.onSessionChange(apply)
    return () => {
      active = false
      unsubscribe()
    }
  }, [auth, device])

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>
}

export function useSession() {
  return useContext(SessionContext)
}

/** The signed-in session. Only use below the sign-in gate. */
export function useSignedInSession(): Session {
  const s = useContext(SessionContext)
  if (s.status !== 'signedIn') throw new Error('useSignedInSession used while signed out')
  return s.session
}
