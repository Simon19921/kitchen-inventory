import { useEffect, useRef, useState } from 'react'

/**
 * A full-screen overlay (cooking mode, the photo viewer) as one history entry, so Android's Back
 * closes it instead of leaving the page. Opening pushes the entry (same address, the router's own
 * state kept); Back closes the overlay; closing any other way takes the entry out again.
 */
export function useBackToClose(onClose: () => void) {
  const [id] = useState(() => `${Date.now()}-${Math.random()}`)
  const close = useRef(onClose)
  const mounts = useRef(0)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    const ours = () => (window.history.state as { overlay?: string } | null)?.overlay === id
    const mine = ++mounts.current
    if (!ours()) window.history.pushState({ ...(window.history.state as object | null), overlay: id }, '')
    const onPop = () => {
      if (!ours()) close.current()
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      // Later, not now: React's StrictMode unmounts and mounts again at once, and the entry stays.
      queueMicrotask(() => {
        // eslint-disable-next-line react-hooks/exhaustive-deps
        if (mounts.current === mine && ours()) window.history.back()
      })
    }
  }, [id])
}
