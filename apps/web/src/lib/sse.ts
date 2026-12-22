// Server-sent events from a function's answer (recipes arriving one at a time).

/** Nothing for this long: the connection is taken as lost. */
export const IDLE_MS = 60_000

/**
 * Calls `onData` with the parsed JSON of each event, until the stream ends or `onData` returns
 * true. Lines that are not events, and data that is not JSON, are ignored. Rejects when the
 * connection breaks or stays silent for `idleMs`.
 */
export async function readEvents(body: ReadableStream<Uint8Array>, onData: (data: unknown) => boolean | void, idleMs = IDLE_MS): Promise<void> {
  const reader = body.getReader()
  const text = new TextDecoder()
  let rest = ''
  try {
    for (;;) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const chunk = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('stream stalled')), idleMs))),
      ]).finally(() => clearTimeout(timer))
      // At the end, the last event may have no blank line after it.
      rest += chunk.done ? `${text.decode()}\n\n` : text.decode(chunk.value, { stream: true })
      const events = rest.split(/\r?\n\r?\n/)
      rest = events.pop()!
      for (const event of events) {
        const data = event
          .split(/\r?\n/)
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5))
          .join('\n')
        let parsed: unknown
        try {
          parsed = JSON.parse(data)
        } catch {
          continue
        }
        if (onData(parsed)) return
      }
      if (chunk.done) return
    }
  } finally {
    void reader.cancel().catch(() => undefined)
  }
}
