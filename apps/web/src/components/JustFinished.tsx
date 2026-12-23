import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { FinishedBar } from './InventoryRow'
import { getFinished, setFinished, tellUndone, useFinished, type Finished } from '../state/finished'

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
  // Undone here: forgotten at once, so no other screen offers it again. Only this one says it is back.
  const [back, setBack] = useState<{ done: Finished; on: string } | null>(null)
  if (back && back.on !== pathname) setBack(null)
  const shown = away ? finished : back?.done
  if (!shown || pathname === '/inventory') return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+12px)] z-10 flex justify-center px-page">
      <FinishedBar
        key={shown.item.id}
        item={shown.item}
        done={{ as: shown.as }}
        onUndone={() => {
          setBack({ done: shown, on: pathname })
          if (getFinished() === shown) setFinished(null)
          tellUndone(shown)
        }}
        onClose={() => {
          setBack(null)
          setFinished(null)
        }}
      />
    </div>
  )
}
