import { describe, expect, it } from 'vitest'
import { RecipeStreamParser, SseDecoder } from './stream.ts'

const recipe = (title: string) => ({ title, ingredients: [{ name: 'Œufs "bio" {frais}' }], steps: ['Battre \\ cuire [2 min] }.', 'Servir à é.'] })
const answer = { note: 'x } ] "recipes": [', recipes: [recipe('Pâté « chinois » 🍲'), recipe('B}{'), recipe('C')], extra: { recipes: [{ title: 'no' }] } }
const text = JSON.stringify(answer)

const run = (pieces: string[]) => {
  const p = new RecipeStreamParser()
  return { got: pieces.flatMap((x) => p.push(x)), parser: p }
}

describe('RecipeStreamParser', () => {
  it('gives each recipe once, whatever place the text is cut at', () => {
    for (const source of [text, JSON.stringify(answer, null, 2), '```json\n' + text + '\n```', text.replace('é', '\\u00e9')]) {
      for (let i = 0; i <= source.length; i++) {
        const { got, parser } = run([source.slice(0, i), source.slice(i)])
        expect(got).toEqual(answer.recipes)
        expect(parser.closed).toBe(true)
      }
      expect(run([...source]).got).toEqual(answer.recipes)
    }
  })

  it('gives a recipe as soon as its closing brace is there', () => {
    const p = new RecipeStreamParser()
    const end = text.indexOf('},{"title":"B') + 1
    expect(p.push(text.slice(0, end - 1))).toEqual([])
    expect(p.push('}')).toEqual([answer.recipes[0]])
    expect(p.closed).toBe(false)
  })

  it('stops at 10 recipes and at too much text', () => {
    const many = run([JSON.stringify({ recipes: Array.from({ length: 13 }, (_, i) => ({ i })) })])
    expect(many.got).toHaveLength(10)
    expect(many.parser.closed).toBe(true)
    const long = run(['{"recipes":[{"a":"', 'x'.repeat(200_000), '"}]}'])
    expect(long.got).toEqual([])
    expect(long.parser.tooLong).toBe(true)
  })

  it('counts an element that is not readable, and goes on', () => {
    const { got, parser } = run(['{"recipes":[{"a":}, {"b":1}]}'])
    expect(got).toEqual([{ b: 1 }])
    expect(parser.unreadable).toBe(1)
  })
})

describe('SseDecoder', () => {
  const bytes = (s: string) => new TextEncoder().encode(s)

  it('reads events cut anywhere, with \\n or \\r\\n, the last one without a blank line', () => {
    const source = 'data: {"a":"é🍲"}\r\n\r\n: ping\n\ndata:{"b":2}\n\ndata: [DONE]\n\ndata: {"c":3}'
    const all = bytes(source)
    for (let i = 0; i <= all.length; i++) {
      const d = new SseDecoder()
      expect([...d.push(all.slice(0, i)), ...d.push(all.slice(i)), ...d.end()]).toEqual(['{"a":"é🍲"}', '{"b":2}', '{"c":3}'])
      expect(d.errorCode()).toBeNull()
    }
  })

  it('finds the status of a plain JSON error body in place of events', () => {
    const d = new SseDecoder()
    expect(d.push(bytes('data: {}\n\n{\n  "error": {\n    "code": 503,\n'))).toEqual(['{}'])
    expect(d.errorCode()).toBe(503)
  })
})
