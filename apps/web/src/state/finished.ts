import { useSyncExternalStore } from 'react'
import { onClearMemory } from '../lib/memory'
import type { InventoryItem, RemovedAs } from '../services/types'

/** A food removed from its own page: the screen the person lands on says so, with Undo. */
export type Finished = { item: InventoryItem; as: RemovedAs | 'mistake' }

let finished: Finished | null = null
const watchers = new Set<() => void>()

export function setFinished(next: Finished | null) {
  finished = next
  for (const tell of watchers) tell()
}
export const getFinished = () => finished
onClearMemory(() => setFinished(null))

const watch = (tell: () => void) => {
  watchers.add(tell)
  return () => {
    watchers.delete(tell)
  }
}
export const useFinished = () => useSyncExternalStore(watch, getFinished)
