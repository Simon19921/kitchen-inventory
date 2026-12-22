import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useServices } from '../services/ServicesContext'
import { ServiceError } from '../services/types'
import { stopAndroidAlerts } from '../lib/androidAlerts'
import { usePushDevice } from '../lib/push'
import { forgetThisPhone } from './pushAlerts'

/** Signing out, the same way from every screen: this phone stops getting this person's alerts too. */
export function useSignOut() {
  const { t } = useTranslation()
  const { auth, push, profiles } = useServices()
  const device = usePushDevice()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState<string | null>(null)

  async function signOut() {
    setSigningOut(true)
    setSignOutError(null)
    try {
      // The alerts can't be put back once forgotten: first make sure the server answers.
      await reachable(() => profiles.getMine())
      // The next person to sign in on this phone decides about alerts for themselves.
      await forgetThisPhone(device, push)
      stopAndroidAlerts()
      await auth.signOut()
    } catch (e) {
      setSignOutError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
      setSigningOut(false)
    }
  }

  return { signOut, signingOut, signOutError }
}

/** Throws the network error when offline or the server doesn't answer; other answers count as reached. */
async function reachable(ask: () => Promise<unknown>) {
  if (!navigator.onLine) throw new ServiceError('network')
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([ask(), new Promise((_, reject) => (timer = setTimeout(() => reject(new ServiceError('network')), 8000)))])
  } catch (e) {
    if (e instanceof ServiceError && e.code === 'network') throw e
  } finally {
    clearTimeout(timer)
  }
}
