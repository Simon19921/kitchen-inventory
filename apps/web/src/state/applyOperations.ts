import { useCallback } from 'react'
import type { Operation } from '../lib/proposals'
import { ServiceError } from '../services/types'
import { useInventory } from './inventory'

/**
 * Saving stopped partway: `saved` lists the review entries already saved (not to save twice), and
 * `half` those with a change saved and another still to do.
 */
export class ApplyError extends Error {
  readonly saved: string[]
  readonly half: string[]
  readonly reason: ServiceError
  /** What was being saved: without an answer, it may be saved all the same. */
  readonly failed: Operation
  constructor(saved: string[], half: string[], reason: ServiceError, failed: Operation) {
    super(reason.message)
    this.saved = saved
    this.half = half
    this.reason = reason
    this.failed = failed
  }
}

/** Saves confirmed AI proposals one by one. Throws ApplyError at the first failure. */
export function useApplyOperations() {
  const { add, update, remove } = useInventory()
  return useCallback(
    async (ops: Operation[]): Promise<void> => {
      const saved: string[] = []
      for (const [n, op] of ops.entries()) {
        try {
          if (op.kind === 'add') await add(op.item)
          // Seen again with nothing new to say about it: nothing to save.
          else if (op.kind === 'update') {
            if (Object.keys(op.patch).length > 0) await update(op.id, op.patch)
          }
          else await remove(op.id, op.as)
        } catch (e) {
          const left = new Set(ops.slice(n).map((o) => o.source))
          throw new ApplyError(saved.filter((s) => !left.has(s)), saved.filter((s) => left.has(s)), e instanceof ServiceError ? e : new ServiceError('unknown'), op)
        }
        saved.push(op.source, ...(op.kind === 'add' ? (op.also ?? []) : []))
      }
    },
    [add, update, remove],
  )
}
