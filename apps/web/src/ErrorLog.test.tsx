import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { cleanCode, crashDetail, MAX_LINES_PER_LOAD, reportRequestError, resetErrorLog, screenOf, setErrorSink, type ErrorLine } from './lib/errorLog'
import { toServiceError } from './services/supabase'
import './i18n'

let lines: ErrorLine[]

beforeEach(() => {
  resetErrorLog()
  lines = []
  setErrorSink(async (line) => {
    lines.push(line)
  }, '0.1.0+abc1234')
  window.history.replaceState(null, '', '/recipes/link?url=https%3A%2F%2Fexample.com%2Fmilk')
})

afterEach(() => {
  resetErrorLog()
  vi.restoreAllMocks()
})

function Boom(): never {
  throw new TypeError('Cannot read properties of undefined (reading “2 L milk for Ann”)')
}

describe('error log', () => {
  it('a crash sends its type and code positions, never its message', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ kind: 'crash', code: 'TypeError', screen: 'recipes', version: '0.1.0+abc1234' })
    expect(lines[0].detail).toMatch(/^TypeError( at [A-Za-z0-9_.-]+:\d+:\d+( < [A-Za-z0-9_.-]+:\d+:\d+)*)?$/)
    expect(JSON.stringify(lines)).not.toMatch(/milk|Ann|example/)
  })

  it('an unexpected database error sends only its code; known ones and network errors send nothing', () => {
    toServiceError({ message: 'duplicate key value (name)=(milk)', code: '23505' })
    toServiceError({ message: 'Failed to fetch' })
    toServiceError({ message: 'not_in_household' })
    expect(lines).toEqual([{ kind: 'request', code: 'db:23505', screen: 'recipes', version: '0.1.0+abc1234' }])
  })

  it('the same line goes at most once a minute, and at most 20 lines a page load', () => {
    reportRequestError('fn:x:1')
    reportRequestError('fn:x:1')
    expect(lines).toHaveLength(1)
    for (let i = 0; i < 40; i++) reportRequestError(`fn:x:${i + 2}`)
    expect(lines).toHaveLength(MAX_LINES_PER_LOAD)
  })

  it('waits for the server before sending, and sends nothing offline', () => {
    resetErrorLog()
    reportRequestError('early')
    const later: ErrorLine[] = []
    setErrorSink(async (line) => {
      later.push(line)
    })
    expect(later.map((l) => l.code)).toEqual(['early'])
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    reportRequestError('offline')
    expect(later).toHaveLength(1)
  })

  it('keeps only safe characters', () => {
    expect(screenOf('/')).toBe('')
    expect(screenOf('/More/Privacy')).toBe('more')
    expect(cleanCode('fn:suggest-recipes:Ann’s milk!')).toBe('fn:suggest-recipes:Annsmilk')
    expect(crashDetail({ name: 'Weird name!', stack: 'at https://x.dev/assets/index-Ab_1.js:1:23\n at y (react-B2.js:4:5)' })).toBe(
      'Weirdname at index-Ab_1.js:1:23 < react-B2.js:4:5',
    )
  })
})
