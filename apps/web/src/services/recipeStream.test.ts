// The app's recipe request against a function that streams, or one that does not.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseServices } from './supabase'
import type { Recipe } from './types'
import { fakeRecipe } from '../test/fakeServices'

vi.mock('../lib/errorLog', () => ({ reportRequestError: () => undefined }))
afterEach(() => vi.unstubAllGlobals())

const one = fakeRecipe({ title: 'One' })
const two = fakeRecipe({ title: 'Two' })
const events = (...list: unknown[]) => list.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')
const sse = (text: string, broken = false) => {
  const chunks = [new TextEncoder().encode(text)]
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      const next = chunks.shift()
      if (next) c.enqueue(next)
      else if (broken) c.error(new TypeError('lost'))
      else c.close()
    },
  })
  return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } })
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

async function suggest(answer: Response, streamed = true) {
  const sent: Record<string, unknown>[] = []
  vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string))
    return answer
  })
  const got: Recipe[] = []
  const services = createSupabaseServices('http://localhost:54321', 'key')
  const result = await services.recipes.suggest('h', { mode: 'suggest', mealType: 'supper' }, 'en', streamed ? (r) => void got.push(r) : undefined)
  return { result, got, sent: sent[0] }
}

describe('recipes.suggest, streamed', () => {
  it('hands over each recipe, then gives the whole answer', async () => {
    const r = await suggest(sse(events({ recipe: one }, { recipe: two }, { done: true, cached: false, used: 3, limit: 40, complete: true })))
    expect(r.sent.stream).toBe(true)
    expect(r.got).toEqual([one, two])
    expect(r.result).toEqual({ recipes: [one, two], cached: false, usage: { used: 3, limit: 40 }, searchSuggestionsHtml: null, fallback: null })
  })

  it('marks an answer that stopped early as partial', async () => {
    for (const answer of [
      sse(events({ recipe: one }, { done: true, used: 1, limit: 40, complete: false })),
      sse(events({ recipe: one })),
      sse(events({ recipe: one }), true),
    ]) {
      const r = await suggest(answer)
      expect(r.result).toMatchObject({ recipes: [one], partial: true })
    }
  })

  it('a stream with no recipe and no end is a network error', async () => {
    await expect(suggest(sse(''))).rejects.toMatchObject({ code: 'network' })
    await expect(suggest(sse('garbage', true))).rejects.toMatchObject({ code: 'network' })
  })

  it('takes a JSON answer (kept, or a server without streaming), and its errors', async () => {
    const r = await suggest(json({ recipes: [one], cached: true }))
    expect(r.got).toEqual([])
    expect(r.result).toMatchObject({ recipes: [one], cached: true, usage: null })
    await expect(suggest(json({ error: 'ai_busy' }, 429))).rejects.toMatchObject({ code: 'ai_busy' })
  })

  it('asks for no stream without a listener', async () => {
    const r = await suggest(json({ recipes: [], cached: false }), false)
    expect(r.sent).not.toHaveProperty('stream')
  })
})
