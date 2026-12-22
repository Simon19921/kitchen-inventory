import { describe, expect, it } from 'vitest'
import { readEvents } from './sse'

const stream = (chunks: Uint8Array[], end: 'close' | 'error' | 'hang' = 'close') =>
  new ReadableStream<Uint8Array>({
    pull(c) {
      const next = chunks.shift()
      if (next) return c.enqueue(next)
      if (end === 'close') return c.close()
      if (end === 'error') return c.error(new TypeError('network'))
      return new Promise<void>(() => undefined)
    },
  })
const bytes = (s: string) => new TextEncoder().encode(s)
async function read(body: ReadableStream<Uint8Array>, idleMs?: number) {
  const got: unknown[] = []
  await readEvents(body, (d) => void got.push(d), idleMs)
  return got
}

describe('readEvents', () => {
  it('reads events cut anywhere, inside a character too, with \\n or \\r\\n', async () => {
    const all = bytes('data: {"a":"é🍲"}\r\n\r\ndata: {"b":2}\n\ndata: {"c":3}')
    for (let i = 0; i <= all.length; i++) {
      expect(await read(stream([all.slice(0, i), all.slice(i)]))).toEqual([{ a: 'é🍲' }, { b: 2 }, { c: 3 }])
    }
  })

  it('ignores other lines and data that is not JSON', async () => {
    expect(await read(stream([bytes(': ping\n\ngarbage\n\ndata: {oops\n\ndata: 1\n\n')]))).toEqual([1])
  })

  it('stops when asked to', async () => {
    const got: unknown[] = []
    await readEvents(stream([bytes('data: 1\n\ndata: 2\n\n')], 'hang'), (d) => (got.push(d), true))
    expect(got).toEqual([1])
  })

  it('rejects when the connection breaks or stays silent', async () => {
    await expect(read(stream([bytes('data: 1\n\n')], 'error'))).rejects.toThrow('network')
    await expect(read(stream([], 'hang'), 20)).rejects.toThrow('stalled')
  })
})
