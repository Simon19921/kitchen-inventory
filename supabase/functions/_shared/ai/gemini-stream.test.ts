// The streamed recipe request: GeminiProvider and the fallback to the second AI.
import { describe, expect, it } from 'vitest'
import { FallbackProvider, type SecondAI } from './fallback.ts'
import { GeminiProvider } from './gemini.ts'
import { AIError, type AIProvider, type RecipeInput } from './provider.ts'
import type { RecipeOut } from './recipes/schemas.ts'

const recipe = (title: string) => ({ title, meal_type: 'supper', total_minutes: 20, difficulty: 'easy', servings: 4, ingredients: [{ name: 'Riz', staple: false }], steps: ['Cuire.'] })
const full = JSON.stringify({ recipes: [recipe('Une'), recipe('Deux'), recipe('Trois')] })
/** The text up to the end of the first recipe. */
const firstEnd = full.indexOf('},{"title":"Deux"') + 1

const event = (text: string, finishReason?: string, thought = false) =>
  `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text, ...(thought ? { thought } : {}) }] }, finishReason }] })}\r\n\r\n`
const errorBody = JSON.stringify({ error: { code: 503, message: 'overloaded', status: 'UNAVAILABLE' } }, null, 2)

/** A body sent in small pieces; 'cut' ends it with a connection error, 'hang' never ends it. */
function body(parts: (string | 'cut' | 'hang')[]) {
  const bytes = parts.map((p) => (p === 'cut' || p === 'hang' ? p : new TextEncoder().encode(p)))
  return new ReadableStream<Uint8Array>({
    pull(c) {
      const next = bytes.shift()
      if (next === undefined) return c.close()
      if (next === 'cut') return c.error(new TypeError('connection reset'))
      if (next === 'hang') return new Promise<void>(() => undefined)
      c.enqueue(next)
    },
  })
}
const ok = (chunks = 7) => Array.from({ length: Math.ceil(full.length / chunks) }, (_, i) => event(full.slice(i * chunks, (i + 1) * chunks), (i + 1) * chunks >= full.length ? 'STOP' : undefined))

type Answer = number | (string | 'cut' | 'hang')[]
function provider(script: Record<string, Answer[]>, cfg: { timeoutMs?: number } = {}) {
  const calls: { url: string; body: any }[] = []
  const logs: string[] = []
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(init.body as string) })
    const next = script[url.split('/models/')[1].split(':')[0]]?.shift() ?? 404
    return typeof next === 'number' ? new Response('{}', { status: next }) : new Response(body(next))
  }) as unknown as typeof globalThis.fetch
  const p = new GeminiProvider({ apiKey: 'k', visionModels: ['a', 'b'], textModels: ['a', 'b'], fetch, log: (l) => logs.push(l), minCallMs: 0, ...cfg })
  return { p, calls, logs }
}

const input: RecipeInput = {
  ask: { language: 'fr-CA', foodLanguage: 'fr-CA', count: 3, mealType: 'supper', mealFixed: true, dietaryPreference: null, hiddenTitles: [] },
  inventory: [],
  today: '2026-12-22',
}

async function stream(p: AIProvider) {
  const got: string[] = []
  const result = await p.streamRecipes(input, (r: RecipeOut) => void got.push(r.title))
  return { got, ...result }
}

describe('GeminiProvider.streamRecipes', () => {
  it('streams the same request as suggestRecipes and hands over each recipe', async () => {
    const s = provider({ a: [ok()] })
    expect(await stream(s.p)).toEqual({ got: ['Une', 'Deux', 'Trois'], model: 'a', complete: true })
    expect(s.calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/a:streamGenerateContent?alt=sse')
    const plain = provider({ a: [] })
    await plain.p.suggestRecipes(input).catch(() => undefined)
    expect(s.calls[0].body).toEqual(plain.calls[0].body)
    expect(s.logs.join()).toMatch(/^ai ok model=a ms=\d+ first_ms=\d+ recipes=3$/)
  })

  it('skips thought parts and an element that is not a recipe (counted only)', async () => {
    const text = JSON.stringify({ recipes: [{ title: 'Secret title' }, recipe('Deux')] })
    const s = provider({ a: [[event('{"recipes":[{"title":"no"}', undefined, true), event(text, 'STOP')]] })
    expect(await stream(s.p)).toEqual({ got: ['Deux'], model: 'a', complete: true })
    expect(s.logs[0]).toMatch(/recipes=1 skipped=1$/)
    expect(s.logs.join()).not.toContain('Secret')
  })

  it('an empty list is an answer', async () => {
    const s = provider({ a: [[event('{"recipes":[]}', 'STOP')]] })
    expect(await stream(s.p)).toEqual({ got: [], model: 'a', complete: true })
  })

  it('goes to the next model when nothing was handed over: 429, an error body, a cut, an empty stream', async () => {
    for (const bad of [429, [errorBody], [event('{"recipes":['), errorBody], [event('{"rec'), 'cut'], []] as Answer[]) {
      const s = provider({ a: [bad], b: [ok()] })
      expect(await stream(s.p)).toMatchObject({ got: ['Une', 'Deux', 'Trois'], model: 'b', complete: true })
      expect(s.calls).toHaveLength(2)
    }
  })

  it('retries a bad answer once on the same model (MAX_TOKENS, SAFETY, bad elements)', async () => {
    const short = [event('{"recipes":[{"title":"x', 'MAX_TOKENS')]
    const blocked = [`data: ${JSON.stringify({ candidates: [{ finishReason: 'SAFETY' }] })}\n\n`]
    const s = provider({ a: [short, ok()] })
    expect((await stream(s.p)).model).toBe('a')
    expect(s.calls).toHaveLength(2)
    const both = provider({ a: [blocked, short], b: [[event('{"recipes":[{}]}', 'STOP')], [event('not json', 'STOP')]] })
    await expect(stream(both.p)).rejects.toMatchObject({ code: 'ai_bad_output' })
    expect(both.calls).toHaveLength(4)
  })

  it('gives the same error codes as suggestRecipes', async () => {
    await expect(stream(provider({ a: [429], b: [500] }).p)).rejects.toMatchObject({ code: 'ai_busy' })
    await expect(stream(provider({ a: [[errorBody]], b: [500] }).p)).rejects.toMatchObject({ code: 'ai_unavailable' })
    const refused = provider({ a: [403] })
    await expect(stream(refused.p)).rejects.toMatchObject({ code: 'ai_unavailable' })
    expect(refused.calls).toHaveLength(1)
  })

  it('after a recipe was handed over, a break ends the answer: no other model', async () => {
    const first = event(full.slice(0, firstEnd))
    for (const end of [[errorBody], ['cut'], [event('', 'MAX_TOKENS')], []] as (string | 'cut')[][]) {
      const s = provider({ a: [[first, ...end]], b: [ok()] })
      expect(await stream(s.p)).toEqual({ got: ['Une'], model: 'a', complete: false })
      expect(s.calls).toHaveLength(1)
      expect(s.logs.join()).toMatch(/^ai fail model=a status=\w+ ms=\d+ first_ms=\d+ recipes=1$/)
    }
  })

  it('one time limit for the whole call: before any recipe the next model, after one it ends', async () => {
    const before = provider({ a: [['hang']], b: [ok()] }, { timeoutMs: 30 })
    expect((await stream(before.p)).model).toBe('b')
    expect(before.logs[0]).toContain('status=timeout')
    const after = provider({ a: [[event(full.slice(0, firstEnd)), 'hang']] }, { timeoutMs: 30 })
    expect(await stream(after.p)).toEqual({ got: ['Une'], model: 'a', complete: false })
  })

  it('passes on an error from the caller without trying another model', async () => {
    const s = provider({ a: [ok()] })
    await expect(s.p.streamRecipes(input, () => Promise.reject(new Error('boom')))).rejects.toThrow('boom')
    expect(s.calls).toHaveLength(1)
  })
})

describe('FallbackProvider.streamRecipes', () => {
  const second = (result: 'ok' | AIError) => {
    let asked = 0
    const ai = {
      suggestRecipes: async () => {
        asked++
        if (result !== 'ok') throw result
        return { value: [recipe('W1'), recipe('W2')] as unknown as RecipeOut[], model: 'workers' }
      },
    } as unknown as SecondAI
    return { ai, asked: () => asked }
  }

  it('hands over the second AI’s recipes one after another when the first gave none', async () => {
    const w = second('ok')
    expect(await stream(new FallbackProvider(provider({ a: [429], b: [429] }).p, w.ai))).toEqual({ got: ['W1', 'W2'], model: 'workers', complete: true })
  })

  it('never asks the second after a recipe, or after a bad answer; busy stays busy', async () => {
    const w = second('ok')
    const broke = new FallbackProvider(provider({ a: [[event(full.slice(0, firstEnd)), errorBody]] }).p, w.ai)
    expect(await stream(broke)).toMatchObject({ got: ['Une'], complete: false })
    const bad = [event('nope', 'STOP')]
    await expect(stream(new FallbackProvider(provider({ a: [bad, bad], b: [bad, bad] }).p, w.ai))).rejects.toMatchObject({ code: 'ai_bad_output' })
    expect(w.asked()).toBe(0)
    const both = new FallbackProvider(provider({ a: [429] }).p, second(new AIError('ai_unavailable')).ai)
    await expect(stream(both)).rejects.toMatchObject({ code: 'ai_busy' })
  })
})
