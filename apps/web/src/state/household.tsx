import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type MyHousehold } from '../services/types'
import { useSignedInSession } from './session'

type HouseholdState =
  | { status: 'loading' }
  | { status: 'none' }
  | { status: 'ready'; data: MyHousehold }
  | { status: 'error'; error: ServiceError }

type HouseholdContextValue = { state: HouseholdState; reload: () => Promise<void> }

const HouseholdContext = createContext<HouseholdContextValue | null>(null)

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const { households } = useServices()
  const [state, setState] = useState<HouseholdState>({ status: 'loading' })

  const reload = useCallback(async () => {
    try {
      const data = await households.getMine()
      setState(data ? { status: 'ready', data } : { status: 'none' })
    } catch (e) {
      // Never fall through to "no household" on an error: that would offer to create a
      // second one. Show the error with a retry instead.
      setState({ status: 'error', error: e instanceof ServiceError ? e : new ServiceError('unknown') })
    }
  }, [households])

  useEffect(() => {
    // Initial load: reload() only sets state after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload()
  }, [reload])

  return <HouseholdContext.Provider value={{ state, reload }}>{children}</HouseholdContext.Provider>
}

export function useHousehold(): HouseholdContextValue {
  const v = useContext(HouseholdContext)
  if (!v) throw new Error('useHousehold must be used inside <HouseholdProvider>')
  return v
}

/** The loaded household. Only use below the household gate. */
export function useMyHousehold(): MyHousehold {
  const { state } = useHousehold()
  if (state.status !== 'ready') throw new Error('useMyHousehold used before the household loaded')
  return state.data
}

/** The signed-in person's display name in their household (falls back to their email). */
export function useMyDisplayName(): string {
  const session = useSignedInSession()
  const { members } = useMyHousehold()
  return members.find((m) => m.userId === session.userId)?.displayName || session.email
}
