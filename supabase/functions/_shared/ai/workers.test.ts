import { describe, expect, it } from 'vitest'
import { FallbackProvider, type SecondAI } from './fallback.ts'
import { AIError, type AIProvider } from './provider.ts'
import { WorkersAIProvider, workersJson } from './workers.ts'

const ctx = { language: 'en' as const, inventory: [] }
const milk = { name: 'Milk 2%', canonical_name: 'milk', category: 'dairy', location: 'fridge', confidence: 0.9, could_freeze: true, photo: 0 }

function fetchWith(answers: (Response | Error)[], calls: { url: string; body: Record<string, unknown> }[] = []): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) })
    const next = answers.shift()
    if (!next) throw new Error('no more answers')
    if (next instanceof Error) throw next
    return next
  }) as unknown as typeof fetch
}
const ok = (response: unknown) => new Response(JSON.stringify({ success: true, result: { response } }), { status: 200 })
const fail = (status: number, code?: number) => new Response(JSON.stringify({ success: false, errors: code ? [{ code, message: 'x' }] : [] }), { status })

describe('Workers AI', () => {
  it('sends the photo as a data URI with the JSON schema, and reads the answer', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = []
    const ai = new WorkersAIProvider({ accountId: 'acc', apiToken: 'tok', fetch: fetchWith([ok({ items: [milk] })], calls) })
    const r = await ai.detectItems([{ base64Jpeg: 'AAAA', location: 'fridge' }], ctx)
    expect(r.value.map((i) => i.name)).toEqual(['Milk 2%'])
    expect(r.model).toBe('@cf/meta/llama-4-scout-17b-16e-instruct')
    expect(calls[0].url).toBe('https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/meta/llama-4-scout-17b-16e-instruct')
    const messages = calls[0].body.messages as { role: string; content: unknown }[]
    expect(messages[0].role).toBe('system')
    expect(JSON.stringify(messages[1].content)).toContain('"url":"data:image/jpeg;base64,AAAA"')
    expect((calls[0].body.response_format as { type: string }).type).toBe('json_schema')
  })

  it('reads an answer given as text, fenced or not', () => {
    expect(workersJson({ result: { response: '```json\n{"items":[]}\n```' } })).toEqual({ items: [] })
    expect(workersJson({ result: { response: 'Here: {"items":[]}' } })).toEqual({ items: [] })
    expect(workersJson({ result: { response: 'no json' } })).toBeUndefined()
  })

  it('tries the next model on a failure, says "busy" when the free neurons are used up', async () => {
    const ai = new WorkersAIProvider({ accountId: 'acc', apiToken: 'tok', fetch: fetchWith([fail(500), ok({ changes: [] })]) })
    expect((await ai.parseInventoryText('no more milk', ctx)).model).toBe('@cf/meta/llama-3.3-70b-instruct-fp8-fast')
    const spent = new WorkersAIProvider({ accountId: 'acc', apiToken: 'tok', fetch: fetchWith([fail(429, 4006), fail(429, 4006)]) })
    await expect(spent.parseInventoryText('x', ctx)).rejects.toMatchObject({ code: 'ai_busy' })
    const refused = new WorkersAIProvider({ accountId: 'acc', apiToken: 'bad', fetch: fetchWith([fail(401)]) })
    await expect(refused.parseInventoryText('x', ctx)).rejects.toMatchObject({ code: 'ai_unavailable' })
    const wrong = new WorkersAIProvider({ accountId: 'acc', apiToken: 'tok', fetch: fetchWith([ok({ nope: 1 }), ok('not json')]) })
    await expect(wrong.parseInventoryText('x', ctx)).rejects.toMatchObject({ code: 'ai_bad_output' })
  })
})

describe('second AI after Gemini', () => {
  const second = (calls: string[]): SecondAI => ({
    detectItems: async (_p, _c, ms) => (calls.push(`photo:${ms}`), { value: [], model: 'workers' }),
    parseInventoryText: async () => (calls.push('text'), { value: { changes: [], recipe: null, cooked: [] }, model: 'workers' }),
    translateNames: async () => (calls.push('translate'), { value: [], model: 'workers' }),
    checkItem: async () => (calls.push('check'), { value: { category: 'other' as const, quantity_ok: true }, model: 'workers' }),
    suggestRecipes: async () => (calls.push('recipes'), { value: [], model: 'workers' }),
    askRecipe: async () => (calls.push('ask'), { value: 'ok', model: 'workers' }),
    editRecipe: async () => (calls.push('edit'), { value: { recipe: null, changes: [], reason: 'no' }, model: 'workers' }),
    readFlyer: async () => (calls.push('flyer'), { value: [], model: 'workers' }),
    readList: async () => (calls.push('list'), { value: [], model: 'workers' }),
  })
  const first = (error: AIError | null): AIProvider =>
    ({
      canSearch: true,
      detectItems: async () => { if (error) throw error; return { value: [], model: 'gemini' } },
      parseInventoryText: async () => { if (error) throw error; return { value: { changes: [], recipe: null, cooked: [] }, model: 'gemini' } },
      translateNames: async () => { if (error) throw error; return { value: [], model: 'gemini' } },
      checkItem: async () => { if (error) throw error; return { value: { category: 'other' as const, quantity_ok: true }, model: 'gemini' } },
      suggestRecipes: async () => { if (error) throw error; return { value: [], model: 'gemini' } },
      askRecipe: async () => { if (error) throw error; return { value: 'ok', model: 'gemini' } },
      editRecipe: async () => { if (error) throw error; return { value: { recipe: null, changes: [], reason: 'no' }, model: 'gemini' } },
      streamRecipes: async () => { if (error) throw error; return { model: 'gemini', complete: true } },
      readFlyer: async () => { if (error) throw error; return { value: [], model: 'gemini' } },
      readList: async () => { if (error) throw error; return { value: [], model: 'gemini' } },
      searchRecipe: async () => { throw error ?? new Error('x') },
      readRecipePage: async () => { throw error ?? new Error('x') },
      readCopiedRecipe: async () => { throw error ?? new Error('x') },
    }) as AIProvider

  it('uses Gemini when it answers, and the second AI when Gemini is busy or down, with the time left', async () => {
    const calls: string[] = []
    expect((await new FallbackProvider(first(null), second(calls)).detectItems([], ctx)).model).toBe('gemini')
    expect(calls).toEqual([])
    let t = 0
    const busy = new FallbackProvider(first(new AIError('ai_busy')), second(calls), { now: () => (t += 50_000) - 50_000, totalMs: 140_000 })
    expect((await busy.detectItems([], ctx)).model).toBe('workers')
    expect(calls).toEqual(['photo:90000'])
    expect((await new FallbackProvider(first(new AIError('ai_unavailable')), second(calls)).translateNames(['x'], 'fr-CA')).model).toBe('workers')
    expect((await new FallbackProvider(first(new AIError('ai_busy')), second(calls)).readList(['x'])).model).toBe('workers')
  })

  it('never after a bad answer, without enough time, or for Google Search and shared links', async () => {
    const calls: string[] = []
    await expect(new FallbackProvider(first(new AIError('ai_bad_output')), second(calls)).parseInventoryText('x', ctx)).rejects.toMatchObject({ code: 'ai_bad_output' })
    let t = 0
    const late = new FallbackProvider(first(new AIError('ai_busy')), second(calls), { now: () => (t += 130_000) - 130_000 })
    await expect(late.suggestRecipes({} as never)).rejects.toMatchObject({ code: 'ai_busy' })
    await expect(new FallbackProvider(first(new AIError('ai_busy')), second(calls)).searchRecipe({} as never, {} as never)).rejects.toMatchObject({ code: 'ai_busy' })
    expect(calls).toEqual([])
  })

  it('both failing: "busy" when Gemini was busy', async () => {
    const failing: SecondAI = { ...second([]), parseInventoryText: async () => { throw new AIError('ai_unavailable') } }
    await expect(new FallbackProvider(first(new AIError('ai_busy')), failing).parseInventoryText('x', ctx)).rejects.toMatchObject({ code: 'ai_busy' })
  })
})
