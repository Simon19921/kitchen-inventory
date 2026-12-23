import { ServiceError, type InventoryItem, type ItemPatch } from '../services/types'
import { onClearMemory } from './memory'

/**
 * No answer came back from a save: the server may have saved all the same. Looks at what it has
 * now (a read is tried a few times by itself). Without a connection to look with, the error is
 * `unsure`: only then can a new try repeat something saved. Any other error is a real refusal and
 * goes on as it is.
 */
export async function lookAgain<T>(e: unknown, look: () => Promise<T>): Promise<T> {
  if (!(e instanceof ServiceError) || e.code !== 'network') throw e
  try {
    if (navigator.onLine) return await look()
  } catch {
    // Still no connection.
  }
  throw new ServiceError('network', e.message, true)
}

/** The database keeps two decimals of an amount. */
export const sameAmount = (a: number | null | undefined, b: number | null | undefined) =>
  a == null || b == null ? (a ?? null) === (b ?? null) : Math.abs(a - b) < 0.0051

/** As the database keeps it: no spaces around, nothing for an empty text. */
const plain = (v: unknown) => (typeof v === 'string' ? v.trim() || null : (v ?? null))

/** The item has everything this change was to give it. */
export function hasPatch(item: InventoryItem, patch: ItemPatch): boolean {
  return (Object.keys(patch) as (keyof ItemPatch)[]).every((k) => {
    if (patch[k] === undefined) return true
    if (k === 'quantity') return sameAmount(item.quantity, patch.quantity)
    // The simple name is kept in small letters.
    if (k === 'canonicalName') return plain(item[k]?.toLowerCase()) === plain(patch[k]?.toLowerCase())
    return plain(item[k]) === plain(patch[k])
  })
}

// One-tap changes ("½ left", "ate a portion") count from the amount there is. One that got no
// answer is kept here for a while: when its amount shows up, it was saved, and tapping again starts
// from the food as it was before, so it never counts twice.
const KEEP_MS = 10 * 60_000
const taps = new Map<string, { was: InventoryItem; sent: number; at: number }[]>()
onClearMemory(() => taps.clear())

/** The food to count from for this tap (`what` names the food and the button). */
export function beforeTap(what: string, now: InventoryItem): InventoryItem {
  return taps.get(what)?.filter((x) => Date.now() - x.at < KEEP_MS && sameAmount(x.sent, now.quantity)).at(-1)?.was ?? now
}

/** This tap got no answer: `was` is what it counted from, `sent` the amount it saves. */
export const noteTap = (what: string, was: InventoryItem, sent: number) => void taps.set(what, [...(taps.get(what) ?? []), { was, sent, at: Date.now() }])

export const forgetTap = (what: string) => void taps.delete(what)
