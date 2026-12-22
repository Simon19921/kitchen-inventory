import { useCallback } from 'react'
import type { Operation } from '../lib/proposals'
import { ServiceError } from '../services/types'
import { useInventory } from './inventory'

/** Saving stopped partway: `saved` lists the review entries already saved (not to save twice). */
export class ApplyError extends Error {
  readonly saved: string[]
  readonly reason: ServiceError
  constructor(saved: string[], reason: ServiceError) {
    super(reason.message)
    this.saved = saved
    this.reason = reason
  }
}

/** Saves confirmed AI proposals one by one. Throws ApplyError at the first failure. */
export function useApplyOperations() {
  const { add, update, remove } = useInventory()
  return useCallback(
    async (ops: Operation[]): Promise<void> => {
      const saved: string[] = []
      for (const op of ops) {
        try {
          if (op.kind === 'add') await add(op.item)
          // Seen again with nothing new to say about it: nothing to save.
          else if (op.kind === 'update') {
            if (Object.keys(op.patch).length > 0) await update(op.id, op.patch)
          }
          else await remove(op.id, op.as)
        } catch (e) {
          throw new ApplyError(saved, e instanceof ServiceError ? e : new ServiceError('unknown'))
        }
        saved.push(op.source)
      }
    },
    [add, update, remove],
  )
}
