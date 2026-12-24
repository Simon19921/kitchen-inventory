// A list longer than one answer of the database (1,000 rows), read in several pages.
// The queries themselves run against the real database in supabase/tests/app-services.test.ts.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseServices } from './supabase'

vi.mock('../lib/errorLog', () => ({ reportRequestError: () => undefined }))
afterEach(() => vi.unstubAllGlobals())

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const DATE = '2026-12-23T10:00:00.123456+00:00'
const rows = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: id(from + i), title: `Dish ${from + i}`, name: `Food ${from + i}`, added_at: DATE, created_at: DATE }))
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** The database's answers in order; gives back what each request asked for. */
function database(answers: Response[]) {
  const asked: URLSearchParams[] = []
  vi.stubGlobal('fetch', async (url: unknown) => {
    asked.push(new URL(String(url)).searchParams)
    return answers.shift()!
  })
  return { asked, services: createSupabaseServices('http://localhost:54321', 'key') }
}

describe.each([
  ['the inventory', 'added_at', 'gt', 'added_at.asc,id.asc'],
  ['the hidden recipes', 'created_at', 'lt', 'created_at.desc,id.asc'],
] as const)('%s', (list, column, way, order) => {
  const read = (s: ReturnType<typeof createSupabaseServices>) => (list === 'the inventory' ? s.inventory.list('h') : s.recipes.hidden('h'))

  it('takes one request when it is short', async () => {
    const { asked, services } = database([json(rows(0, 999))])
    expect(await read(services)).toHaveLength(999)
    expect(asked).toHaveLength(1)
    expect(asked[0].get('or')).toBeNull()
  })

  it('starts each page after the last row read, never at a position', async () => {
    const { asked, services } = database([json(rows(0, 1000)), json(rows(1000, 1000)), json(rows(2000, 1))])
    expect((await read(services)).map((r) => r.id)).toEqual(rows(0, 2001).map((r) => r.id))
    const after = (n: number) => `(${column}.${way}."${DATE}",and(${column}.eq."${DATE}",id.gt.${id(n)}))`
    expect(asked.map((q) => q.get('or'))).toEqual([null, after(999), after(1999)])
    expect(asked.map((q) => q.get('offset'))).toEqual([null, null, null])
    expect(asked.map((q) => q.get('order'))).toEqual([order, order, order])
  })

  it('gives no half list when a page fails', async () => {
    const { services } = database([json(rows(0, 1000)), json({ code: 'XX000', message: 'no' }, 400)])
    await expect(read(services)).rejects.toThrow()
  })
})
