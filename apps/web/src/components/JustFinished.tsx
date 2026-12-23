import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { FinishedBar } from './InventoryRow'
import { setFinished, useFinished } from '../state/finished'

/** Undo for a food removed from its page, on the screen that opens next (the inventory shows its own). */
export function JustFinished() {
  const { pathname } = useLocation()
  const finished = useFinished()
  const away = finished !== null && pathname !== `/inventory/${finished.item.id}`
  const shownOn = useRef<string | null>(null)
  useEffect(() => {
    if (!away) shownOn.current = null
    else if (shownOn.current === null) shownOn.current = pathname
    // One screen further: it has been seen.
    else if (shownOn.current !== pathname) setFinished(null)
  }, [away, pathname])
  if (!away || pathname === '/inventory') return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+12px)] z-10 flex justify-center px-page">
      <FinishedBar key={finished.item.id} item={finished.item} done={{ as: finished.as }} onUndone={() => {}} onClose={() => setFinished(null)} />
    </div>
  )
}
