// Reads a streamed answer: the server-sent events of streamGenerateContent, then the JSON text
// they carry, recipe by recipe, before the whole answer is there.

const MAX_TEXT = 200_000
const MAX_RECIPES = 10
/** Lines that are not events (an error body): no more than this is kept. */
const MAX_OTHER = 10_000

/**
 * Takes pieces of the JSON text and returns each element of the top-level "recipes" array as soon
 * as it is complete. Text before the first "{" (a ```json fence) and other keys are skipped.
 */
export class RecipeStreamParser {
  /** The "recipes" array was closed: every recipe has arrived. */
  closed = false
  /** Too much text: the rest is not read. */
  tooLong = false
  /** Elements that were not readable JSON. */
  unreadable = 0

  private total = 0
  private depth = 0
  private inString = false
  private escaped = false
  private inArray = false
  private count = 0
  /** At the top level: the string being read, the last one read, and the key of the value. */
  private string = ''
  private last = ''
  private key = ''
  private element = ''

  push(text: string): unknown[] {
    const out: unknown[] = []
    for (const c of text) {
      if (this.closed || this.tooLong) break
      if (++this.total > MAX_TEXT) {
        this.tooLong = true
        break
      }
      // Before the object starts.
      if (this.depth === 0 && c !== '{') continue
      // Inside an element of the array: kept as it is.
      const inElement = this.inArray && this.depth > 2
      if (inElement) this.element += c
      if (this.inString) {
        if (!inElement && this.depth === 1) this.string += c
        if (this.escaped) this.escaped = false
        else if (c === '\\') this.escaped = true
        else if (c === '"') {
          this.inString = false
          if (this.depth === 1) this.last = unquote(this.string)
        }
        continue
      }
      if (c === '"') {
        this.inString = true
        this.string = c
      } else if (c === '{' || c === '[') {
        if (c === '[' && this.depth === 1 && this.key === 'recipes') this.inArray = true
        else if (this.inArray && this.depth === 2) this.element = c
        this.depth++
      } else if (c === '}' || c === ']') {
        this.depth--
        if (this.inArray && this.depth === 2 && this.count < MAX_RECIPES) {
          this.count++
          try {
            out.push(JSON.parse(this.element))
          } catch {
            this.unreadable++
          }
          this.element = ''
        } else if (this.inArray && this.depth === 1) {
          this.closed = true
        }
      } else if (this.depth === 1 && c === ':') {
        this.key = this.last
      } else if (this.depth === 1 && c === ',') {
        this.key = ''
      }
    }
    return out
  }
}

function unquote(raw: string): string {
  try {
    return JSON.parse(raw) as string
  } catch {
    return ''
  }
}

/**
 * Server-sent events from network chunks: the data of each event. Lines that are not part of the
 * format are kept apart: a stream that breaks ends with a plain JSON error body.
 */
export class SseDecoder {
  private readonly text = new TextDecoder()
  private line = ''
  private data: string[] = []
  private other = ''

  push(chunk: Uint8Array): string[] {
    return this.read(this.text.decode(chunk, { stream: true }))
  }

  /** The stream is over: the last event may have no blank line after it. */
  end(): string[] {
    return this.read(`${this.text.decode()}\n\n`)
  }

  /** The HTTP status in an error body sent in place of events, if any. */
  errorCode(): number | null {
    const code = this.other.includes('"error"') ? this.other.match(/"code"\s*:\s*(\d{3})/) : null
    return code ? Number(code[1]) : null
  }

  private read(text: string): string[] {
    const out: string[] = []
    const lines = (this.line + text).split('\n')
    this.line = lines.pop()!
    for (const raw of lines) {
      const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
      if (line === '') {
        const data = this.data.join('\n')
        this.data = []
        if (data && data !== '[DONE]') out.push(data)
      } else if (line.startsWith('data:')) {
        this.data.push(line.slice(line.startsWith('data: ') ? 6 : 5))
      } else if (!/^(event|id|retry)?:/.test(line) && this.other.length < MAX_OTHER) {
        this.other += `${line}\n`
      }
    }
    return out
  }
}
