import { onClearMemory } from './memory'

// An answer can get lost on a bad connection although the server saved. What is added gets its
// numbers (ids) here, and the same thing sent again soon after a failure gets the same ones: the
// server then sees that it has it already, instead of adding it twice.
const KEEP_MS = 10 * 60_000
const failed = new Map<string, { ids: string[]; at: number }>()
onClearMemory(() => failed.clear())

/** Sends `count` new entries; `what` says what they are, so that only the very same is a new try. */
export async function sameTry<T>(what: unknown, count: number, send: (ids: string[]) => Promise<T>): Promise<T> {
  const key = JSON.stringify(what)
  const before = failed.get(key)
  const ids = before && Date.now() - before.at < KEEP_MS ? before.ids : Array.from({ length: count }, () => crypto.randomUUID())
  failed.delete(key)
  try {
    return await send(ids)
  } catch (e) {
    failed.set(key, { ids, at: Date.now() })
    throw e
  }
}
