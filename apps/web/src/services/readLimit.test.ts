import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { fetchWithReadLimit, READ_LIMIT_MS } from './readLimit'
import { toServiceError } from './supabase'

/** A server that never answers, but lets go of a request that is cut off, like a browser. */
const silent = vi.fn(
  (_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_, fail) => init?.signal?.addEventListener('abort', () => fail(new DOMException('signal is aborted without reason', 'AbortError')))),
)
const client = () => createClient('http://localhost:54321', 'key', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fetchWithReadLimit } })
/** What became of it once far more time than the limit has gone by. */
async function after(ms: number, request: PromiseLike<{ error: unknown }>) {
  let answer: unknown = 'waiting'
  void request.then((r) => (answer = r.error))
  await vi.advanceTimersByTimeAsync(ms)
  return answer
}

beforeEach(() => {
  vi.useFakeTimers()
  silent.mockClear()
  vi.stubGlobal('fetch', silent)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('a read without an answer ends as no connection, asked only once', async () => {
  const read = () => client().from('inventory_items').select('id')
  expect(await after(READ_LIMIT_MS - 1000, read())).toBe('waiting')
  silent.mockClear()
  expect(toServiceError(await after(READ_LIMIT_MS * 4, read()))).toMatchObject({ code: 'network' })
  expect(silent).toHaveBeenCalledTimes(1)
})

it('a save, a database function and the sign-in are never cut off', async () => {
  const sb = client()
  expect(await after(READ_LIMIT_MS * 4, sb.from('inventory_items').insert({ name: 'Milk' }))).toBe('waiting')
  expect(await after(READ_LIMIT_MS * 4, sb.rpc('anything'))).toBe('waiting')
  expect(await after(READ_LIMIT_MS * 4, sb.auth.refreshSession({ refresh_token: 'r' }))).toBe('waiting')
  expect(silent).toHaveBeenCalledTimes(3)
})

it('an answer in time is passed on', async () => {
  vi.stubGlobal('fetch', async () => new Response('[{"id":"1"}]', { status: 200 }))
  const { data } = await client().from('inventory_items').select('id')
  await vi.advanceTimersByTimeAsync(READ_LIMIT_MS * 2)
  expect(data).toEqual([{ id: '1' }])
})
