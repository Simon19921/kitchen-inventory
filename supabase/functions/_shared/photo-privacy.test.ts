// "No photos are ever stored or logged" (Spec 9): the functions that take photos are run with a
// recording database and a recording log, and the photo's bytes must be in neither.
import { inspect } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeProvider } from './ai/fake.ts'
import { FallbackProvider } from './ai/fallback.ts'
import { GeminiProvider } from './ai/gemini.ts'
import type { AIProvider } from './ai/provider.ts'
import { WorkersAIProvider } from './ai/workers.ts'
import { handleAnalyzePhoto, handleReadFlyer, handleReadList, type Deps, type UserDb } from './handlers.ts'
import type { RecipeDb } from './recipes/handler.ts'
import { handleReadRecipeLink } from './recipes/link.ts'

const MARK = 'PhotoBytes'
/** Valid base64 that is easy to find again. */
const PHOTO = MARK.repeat(20)

let printed: unknown[] = []
beforeEach(() => {
  printed = []
  for (const m of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void printed.push(a))
  }
})
afterEach(() => vi.restoreAllMocks())

/** Every method of `db` notes its arguments. */
function recording<T extends object>(db: T, calls: unknown[]): T {
  return Object.fromEntries(
    Object.entries(db).map(([name, fn]) => [name, (...a: unknown[]) => (calls.push([name, ...a]), (fn as (...x: unknown[]) => unknown)(...a))]),
  ) as T
}

const userDb: UserDb = {
  userId: async () => 'u1',
  useQuota: async () => 1,
  refundQuota: async () => undefined,
  inventory: async () => [],
  foodLanguage: async () => 'en',
}
const recipeDb: RecipeDb = {
  userId: async () => 'u1',
  context: async () => ({ householdId: 'h1', dietaryPreference: null, foodLanguage: 'en', inventory: [], hiddenTitles: [], sites: [], favorites: [] }),
  kept: async () => null,
  keep: async () => undefined,
  useRecipeQuota: async () => 1,
  refundRecipeQuota: async () => undefined,
  useWebSearch: async () => false,
  refundWebSearch: async () => undefined,
}

/** The real providers, with a network that fails the ways the real one can. */
function providers(log: (l: string) => void): Record<string, AIProvider> {
  const answer = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }))
  const gemini = (fetch: typeof globalThis.fetch) =>
    new GeminiProvider({ apiKey: 'k', visionModels: ['gemini-a', 'gemini-b'], textModels: ['gemini-a'], searchModels: [], fetch, log })
  const echo: typeof fetch = async (_url, init) => new Response(String(init?.body), { status: 500 })
  return {
    fake: new FakeProvider(),
    'an HTTP error that repeats the request': gemini(echo),
    'a network error that repeats the request': gemini(async (_url, init) => {
      throw new Error(String(init?.body))
    }),
    'an answer that is not JSON': gemini(async () => answer(`sorry ${PHOTO}`)),
    'both AIs failing': new FallbackProvider(
      gemini(echo),
      new WorkersAIProvider({ accountId: 'a', apiToken: 't', visionModels: ['@cf/x'], textModels: ['@cf/x'], fetch: echo, log }),
      { log },
    ),
  }
}

const request = (body: unknown) =>
  new Request('http://x/fn', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify(body) })

describe('photos are never stored or logged', () => {
  const functions = {
    'analyze-photo': (deps: Deps) => handleAnalyzePhoto(request({ photos: [{ data: PHOTO, location: 'fridge' }], language: 'en' }), deps),
    'read-flyer': (deps: Deps) => handleReadFlyer(request({ pages: [PHOTO], list: ['Milk'], language: 'en' }), deps),
    'read-list': (deps: Deps) => handleReadList(request({ photos: [PHOTO] }), deps),
  }

  it.each(Object.entries(functions))('%s', async (_name, run) => {
    const stored: unknown[] = []
    const logged: string[] = []
    const log = (l: string) => void logged.push(l)
    for (const provider of Object.values(providers(log))) {
      const res = await run({ provider, db: () => recording(userDb, stored), log })
      await res.text()
    }
    expect(stored.length).toBeGreaterThan(0)
    expect(logged.length).toBeGreaterThan(0)
    expect(inspect([stored, logged, printed], { depth: null, maxStringLength: null, maxArrayLength: null })).not.toContain(MARK)
  })

  it('read-recipe-link with a photo of a recipe', async () => {
    const stored: unknown[] = []
    const logged: string[] = []
    const log = (l: string) => void logged.push(l)
    for (const provider of Object.values(providers(log))) {
      const res = await handleReadRecipeLink(request({ photos: [PHOTO], language: 'en' }), { provider, db: () => recording(recipeDb, stored), log })
      expect(await res.text()).not.toContain(MARK)
    }
    expect(stored.length).toBeGreaterThan(0)
    expect(logged.length).toBeGreaterThan(0)
    expect(inspect([stored, logged, printed], { depth: null, maxStringLength: null, maxArrayLength: null })).not.toContain(MARK)
  })
})
