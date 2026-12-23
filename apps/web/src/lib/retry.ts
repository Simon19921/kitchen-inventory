import { useEffect, useRef } from 'react'

/** How often a load that failed is tried again by itself. */
export const RETRY_MS = 15_000

/** Tries again now and then while `failing`: the phone has a connection, but the server didn't answer,
 *  so no event says when it does again. Not while the app is out of sight, nor over a try under way. */
export function useRetry(failing: boolean, again: () => Promise<unknown>) {
  const trying = useRef(false)
  useEffect(() => {
    if (!failing) return
    const timer = setInterval(() => {
      if (trying.current || document.visibilityState !== 'visible') return
      trying.current = true
      void again().finally(() => (trying.current = false))
    }, RETRY_MS)
    return () => clearInterval(timer)
  }, [failing, again])
}
