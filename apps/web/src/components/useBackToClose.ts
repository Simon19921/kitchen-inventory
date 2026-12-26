import { useEffect, useRef, useState } from 'react'

const overlayNow = () => (window.history.state as { overlay?: string } | null)?.overlay
/** Overlays that are gone for good. Two closed at once leave the lower one's entry behind. */
const gone = new Set<string>()
/** Takes out the entry on top, and any closed overlay's entry found under it. */
function back() {
  window.addEventListener(
    'popstate',
    () => {
      const under = overlayNow()
      if (under && gone.has(under)) back()
    },
    { once: true },
  )
  window.history.back()
}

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
        if (mounts.current !== mine) return
        gone.add(id)
        if (ours()) back()
      })
    }
  }, [id])
}
