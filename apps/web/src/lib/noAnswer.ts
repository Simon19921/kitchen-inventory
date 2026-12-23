import { ServiceError, type InventoryItem, type ItemPatch } from '../services/types'

/** How long to wait before looking a second time, in ms (short in tests). */
export const pause = { ms: 2000 }

/**
 * No answer came back from a save: the server may have saved all the same. Looks at what it has
 * now. Without a connection to look with, the error is `unsure`: only then can a new try repeat
 * something saved. Any other error is a real refusal and goes on as it is.
 */
export async function lookAgain<T>(e: unknown, look: () => Promise<T>): Promise<T> {
  if (!(e instanceof ServiceError) || e.code !== 'network') throw e
  for (let n = 0; n < 2 && navigator.onLine; n++) {
    if (n > 0) await new Promise((done) => setTimeout(done, pause.ms))
    try {
      return await look()
    } catch {
      // Still no connection.
    }
  }
  throw new ServiceError('network', e.message, true)
}

/** The database keeps two decimals of an amount. */
export const sameAmount = (a: number | null | undefined, b: number | null | undefined) =>
  a == null || b == null ? (a ?? null) === (b ?? null) : Math.abs(a - b) < 0.0051

const plain = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() || null : (v ?? null))

/** The item has everything this change was to give it. */
export function hasPatch(item: InventoryItem, patch: ItemPatch): boolean {
  return (Object.keys(patch) as (keyof ItemPatch)[]).every((k) => {
    if (patch[k] === undefined) return true
    return k === 'quantity' ? sameAmount(item.quantity, patch.quantity) : plain(item[k]) === plain(patch[k])
  })
}
