import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { fromMemory, keepInMemory } from '../lib/memory'

const KEEP_MS = 2 * 3_600_000

// What was typed on a screen left without saving (an alert or a tab tapped by mistake): Back brings
// it back. By place in the history, so opening the same screen anew starts empty. In memory only.
const useKey = (name: string) => `typed:${useLocation().key}:${name}`

/** What was typed here before the screen was left, to start the form from; else null. */
export function useTypedBefore<T>(name: string): T | null {
  const key = useKey(name)
  const [before] = useState(() => fromMemory<T>(key, KEEP_MS))
  return before
}

/**
 * Keeps the form's values while they differ from what it opened with. `saving`: not kept, so that
 * leaving during a save never offers the same thing again. Gives back what forgets them.
 */
export function useKeepTyped(name: string, values: unknown, saving: boolean) {
  const key = useKey(name)
  const now = JSON.stringify(values)
  const [start] = useState(() => (fromMemory(key, KEEP_MS) ? null : now))
  useEffect(() => {
    keepInMemory(key, !saving && now !== start ? JSON.parse(now) : null)
  }, [key, now, start, saving])
  return () => keepInMemory(key, null)
}
