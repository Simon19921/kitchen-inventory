import { describe, expect, it } from 'vitest'
import { extractJsonText, GeminiProvider, modelList } from './gemini.ts'
import { AIError } from './provider.ts'

type Call = { url: string; body: any; headers: Record<string, string> }

/** fetch stand-in: answers per model from a script; records every call. */
function fakeFetch(script: Record<string, Array<number | string>>) {
  const calls: Call[] = []
  const fn = (async (url: string, init: RequestInit) => {
    const model = decodeURIComponent(url.split('/models/')[1].split(':')[0])
    calls.push({ url, body: JSON.parse(init.body as string), headers: init.headers as Record<string, string> })
    const next = script[model]?.shift() ?? 404
    if (typeof next === 'number') return new Response('{}', { status: next })
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'thinking…', thought: true }, { text: next }] } }] }))
  }) as unknown as typeof fetch
  return { fn, calls }
}

const goodText = JSON.stringify({ changes: [{ action: 'add', name: 'Milk', canonical_name: 'milk', category: 'dairy', confidence: 0.9 }] })
const goodItems = JSON.stringify({
  items: [{ name: 'Milk', canonical_name: 'milk', category: 'dairy', location: 'fridge', confidence: 0.9, could_freeze: true, photo: 0 }],
})
const ctx = { language: 'en' as const, inventory: [] }

function provider(script: Record<string, Array<number | string>>, models = ['a', 'b']) {
  const f = fakeFetch(script)
  return { p: new GeminiProvider({ apiKey: 'k', visionModels: models, textModels: models, fetch: f.fn }), calls: f.calls }
}

describe('GeminiProvider', () => {
  it('sends the key in a header, asks for JSON against the schema, and labels each photo', async () => {
    const { p, calls } = provider({ a: [goodItems] })
    const r = await p.detectItems(
      [{ base64Jpeg: 'AAAA', location: 'fridge' }, { base64Jpeg: 'BBBB', location: 'pantry' }],
      ctx,
    )
    expect(r).toEqual({ model: 'a', value: [expect.objectContaining({ name: 'Milk', location: 'fridge' })] })
    const c = calls[0]
    expect(c.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/a:generateContent')
    expect(c.url).not.toContain('k')
    expect(c.headers['x-goog-api-key']).toBe('k')
    expect(c.body.generationConfig).toMatchObject({ responseMimeType: 'application/json', mediaResolution: 'MEDIA_RESOLUTION_HIGH' })
    expect(c.body.generationConfig.responseJsonSchema.required).toEqual(['items'])
    const parts = c.body.contents[0].parts
    expect(parts.map((x: any) => x.text ?? `<${x.inlineData.data}>`)).toEqual([
      expect.stringContaining('Current inventory'),
      'Photo 0 (fridge):',
      '<AAAA>',
      'Photo 1 (pantry):',
      '<BBBB>',
    ])
    expect(c.body.systemInstruction.parts[0].text).toContain('List every distinct food')
    expect(c.body.systemInstruction.parts[0].text).not.toContain('groceries')
  })

  it('adds the groceries rules only for a photo of groceries', async () => {
    const { p, calls } = provider({ a: [goodItems] })
    await p.detectItems([{ base64Jpeg: 'AAAA', location: 'groceries' }], ctx)
    const c = calls[0]
    expect(c.body.contents[0].parts[1].text).toBe('Photo 0 (groceries):')
    expect(c.body.systemInstruction.parts[0].text).toContain('labelled "groceries"')
    expect(c.body.systemInstruction.parts[0].text).toContain('in any place')
  })

  it('moves to the next model when one is at its limit or unknown', async () => {
    const { p, calls } = provider({ a: [429], b: [goodText] })
    expect((await p.parseInventoryText('add milk', ctx)).model).toBe('b')
    expect(calls.map((c) => c.url.split('/models/')[1])).toEqual(['a:generateContent', 'b:generateContent'])
  })

  it('retries once on a bad answer, then moves on', async () => {
    const { p, calls } = provider({ a: ['not json', '{"changes": "nope"}'], b: [goodText] })
    expect((await p.parseInventoryText('add milk', ctx)).model).toBe('b')
    expect(calls).toHaveLength(3)
  })

  it('reports busy when every model is at its limit', async () => {
    const { p } = provider({ a: [429], b: [429] })
    await expect(p.parseInventoryText('add milk', ctx)).rejects.toMatchObject({ code: 'ai_busy' })
  })

  it('stops at once when the key is refused', async () => {
    const { p, calls } = provider({ a: [403], b: [goodText] })
    await expect(p.parseInventoryText('add milk', ctx)).rejects.toMatchObject({ code: 'ai_unavailable' })
    expect(calls).toHaveLength(1)
  })

  it('reports bad output when every model answers garbage', async () => {
    const { p } = provider({ a: ['x', 'y'], b: ['z', 'w'] })
    await expect(p.parseInventoryText('add milk', ctx)).rejects.toBeInstanceOf(AIError)
    await expect(provider({ a: ['x', 'y'], b: ['z', 'w'] }).p.parseInventoryText('add milk', ctx)).rejects.toMatchObject({
      code: 'ai_bad_output',
    })
  })

  it('without a key, says the AI is unavailable without calling anything', async () => {
    const f = fakeFetch({})
    const p = new GeminiProvider({ apiKey: '', visionModels: ['a'], textModels: ['a'], fetch: f.fn })
    await expect(p.parseInventoryText('x', ctx)).rejects.toMatchObject({ code: 'ai_unavailable' })
    expect(f.calls).toHaveLength(0)
  })

  it('sends Gemma models no schema, thinking or system settings', async () => {
    const { p, calls } = provider({ 'gemma-4-31b-it': [goodText] }, ['gemma-4-31b-it'])
    await p.parseInventoryText('add milk', ctx)
    const b = calls[0].body
    expect(b.systemInstruction).toBeUndefined()
    expect(b.generationConfig).toEqual({ responseMimeType: 'application/json' })
    expect(b.contents[0].parts[0].text).toContain('Answer with JSON only.')
  })
})

describe('helpers', () => {
  it('extracts JSON text, skipping thoughts and code fences', () => {
    const body = { candidates: [{ content: { parts: [{ text: 'hmm', thought: true }, { text: '```json\n{"a":1}\n```' }] } }] }
    expect(extractJsonText(body)).toBe('{"a":1}')
    expect(extractJsonText({})).toBeNull()
  })

  it('reads model lists from a secret, with a default', () => {
    expect(modelList(' x , y ,', ['d'])).toEqual(['x', 'y'])
    expect(modelList(undefined, ['d'])).toEqual(['d'])
  })

  it('never starts or runs a call past the overall budget', async () => {
    const seen: number[] = []
    // Every model hangs until its call is cut off.
    const hang = (async (_url: string, init: RequestInit) => {
      const t0 = Date.now()
      return new Promise<Response>((_, reject) =>
        init.signal!.addEventListener('abort', () => {
          seen.push(Date.now() - t0)
          reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' }))
        }),
      )
    }) as unknown as typeof fetch
    const p = new GeminiProvider({ apiKey: 'k', visionModels: [], textModels: ['a', 'b', 'c'], fetch: hang, timeoutMs: 120, budgetMs: 200, minCallMs: 30 })
    const t0 = Date.now()
    await expect(p.parseInventoryText('x', ctx)).rejects.toMatchObject({ code: 'ai_unavailable' })
    expect(Date.now() - t0).toBeLessThan(260)
    // The first call gets its full time, the second only what is left; no third call.
    expect(seen).toHaveLength(2)
    expect(seen[1]).toBeLessThan(110)
  })
})
