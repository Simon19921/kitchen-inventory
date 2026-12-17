import { useCallback } from 'react'
import type { Operation } from '../lib/proposals'
import { useInventory } from './inventory'

/** Saves confirmed AI proposals one by one. Returns how many were saved before any failure. */
export function useApplyOperations() {
  const { add, update, remove } = useInventory()
  return useCallback(
    async (ops: Operation[]): Promise<number> => {
      let done = 0
      for (const op of ops) {
        if (op.kind === 'add') await add(op.item)
        else if (op.kind === 'update') await update(op.id, op.patch)
        else await remove(op.id)
        done++
      }
      return done
    },
    [add, update, remove],
  )
}
