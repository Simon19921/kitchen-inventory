import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { catchUncaught, cleanCode, crashDetail, MAX_LINES_PER_LOAD, recentCodes, reportCrash, reportRequestError, resetErrorLog, screenOf, setErrorSink, type ErrorLine } from './lib/errorLog'
import { platform } from './lib/platform'
import { sendAndroidCrash } from './lib/androidCrash'
import { ServiceError } from './services/types'
import { toServiceError } from './services/supabase'
import './i18n'

let lines: ErrorLine[]

beforeEach(() => {
  resetErrorLog()
  lines = []
  setErrorSink(async (line) => {
    lines.push(line)
    return true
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
    expect(lines).toEqual([{ kind: 'request', code: 'db:23505', screen: 'recipes', version: '0.1.0+abc1234', platform: 'browser-computer' }])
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
      return true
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

const UA = {
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36',
}

function setStandalone(on: boolean) {
  window.matchMedia = ((q: string) => ({ matches: on && q.includes('standalone') })) as unknown as typeof window.matchMedia
}

describe('platform', () => {
  afterEach(() => {
    delete (window as { KitchenAndroid?: unknown }).KitchenAndroid
    delete (navigator as { maxTouchPoints?: number }).maxTouchPoints
    setStandalone(false)
  })

  it('tells the Android app, installed apps and browser tabs apart, on each kind of device', () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get')
    let points = 0
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => points })
    setStandalone(false)
    ua.mockReturnValue(UA.android)
    expect(platform()).toBe('browser-android')
    ua.mockReturnValue(UA.iphone)
    expect(platform()).toBe('browser-iphone')
    ua.mockReturnValue(UA.windows)
    expect(platform()).toBe('browser-computer')
    ua.mockReturnValue(UA.mac)
    expect(platform()).toBe('browser-computer')
    points = 5 // iPadOS says Macintosh
    expect(platform()).toBe('browser-iphone')
    setStandalone(true)
    expect(platform()).toBe('installed-iphone')
    ua.mockReturnValue(UA.android)
    expect(platform()).toBe('installed-android')
    ;(window as { KitchenAndroid?: unknown }).KitchenAndroid = {}
    expect(platform()).toBe('android-app')
  })

  it('never throws', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockImplementation(() => {
      throw new Error('no')
    })
    expect(platform()).toMatch(/^[a-z-]{1,24}$/)
  })

  it('every line carries it', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(UA.iphone)
    reportRequestError('x')
    reportCrash(new Error('y'))
    expect(lines.map((l) => l.platform)).toEqual(['browser-iphone', 'browser-iphone'])
    for (const l of lines) expect(l.platform).toMatch(/^[a-z-]{1,24}$/)
  })
})

describe('recent codes', () => {
  it('keeps the last 5, also when the line is not sent, and resets', () => {
    for (let i = 1; i <= 7; i++) reportRequestError(`c${i}`)
    expect(recentCodes()).toEqual(['request:c3@recipes', 'request:c4@recipes', 'request:c5@recipes', 'request:c6@recipes', 'request:c7@recipes'])
    reportRequestError('c7') // same line within a minute: not sent, still recorded
    expect(lines).toHaveLength(7)
    expect(recentCodes().at(-1)).toBe('request:c7@recipes')
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    reportRequestError('off')
    expect(lines).toHaveLength(7)
    expect(recentCodes().at(-1)).toBe('request:off@recipes')
    resetErrorLog()
    expect(recentCodes()).toEqual([])
  })

  it('records lines over the per-load cap', () => {
    for (let i = 0; i < MAX_LINES_PER_LOAD + 3; i++) reportRequestError(`n${i}`)
    expect(lines).toHaveLength(MAX_LINES_PER_LOAD)
    expect(recentCodes().at(-1)).toBe(`request:n${MAX_LINES_PER_LOAD + 2}@recipes`)
  })
})

describe('uncaught errors', () => {
  let stop: () => void
  beforeEach(() => {
    stop = catchUncaught()
  })
  afterEach(() => stop())

  const rejection = (reason: unknown) => {
    const e = new Event('unhandledrejection') as Event & { reason: unknown }
    e.reason = reason
    window.dispatchEvent(e)
  }

  it('reports an uncaught error and a rejected Error, with a type and positions only', () => {
    const err = new RangeError('bad “2 L milk for Ann”')
    window.dispatchEvent(new ErrorEvent('error', { error: err, message: 'Uncaught RangeError: bad “2 L milk for Ann”' }))
    rejection(new TypeError('nope milk'))
    expect(lines.map((l) => [l.kind, l.code])).toEqual([['crash', 'RangeError'], ['crash', 'TypeError']])
    expect(JSON.stringify(lines)).not.toMatch(/milk|Ann|bad|nope/)
  })

  it('reports an error once, even when the boundary and the window both see it', () => {
    const err = new TypeError('x')
    reportCrash(err)
    window.dispatchEvent(new ErrorEvent('error', { error: err, message: 'x' }))
    rejection(err)
    expect(lines).toHaveLength(1)
  })

  it('a rejection that is not an Error is only "Rejection", without its content', () => {
    rejection('secret milk for Ann')
    expect(lines).toEqual([expect.objectContaining({ kind: 'crash', code: 'Rejection' })])
    expect(lines[0].detail).toBeUndefined()
    expect(JSON.stringify(lines)).not.toMatch(/secret|milk|Ann/)
    resetErrorLog()
    lines.length = 0
    setErrorSink(async (l) => lines.push(l) > 0)
    rejection(undefined)
    expect(lines.map((l) => l.code)).toEqual(['Rejection'])
  })

  it('skips resource errors, ResizeObserver, aborts, ServiceErrors and cross-origin script errors', () => {
    window.dispatchEvent(new ErrorEvent('error', { message: 'Script error.' }))
    window.dispatchEvent(new Event('error')) // an image or script that did not load
    window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.', error: new Error('r') }))
    window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop limit exceeded' }))
    rejection(new DOMException('aborted', 'AbortError'))
    const abort = new Error('aborted')
    abort.name = 'AbortError'
    rejection(abort)
    rejection(new ServiceError('network'))
    window.dispatchEvent(new ErrorEvent('error', { error: new ServiceError('unknown'), message: 'x' }))
    expect(lines).toEqual([])
  })

  it('stops listening when told to', () => {
    stop()
    rejection(new Error('x'))
    expect(lines).toEqual([])
  })
})

describe('Android crash', () => {
  const app = window as { KitchenAndroid?: unknown; KitchenAndroidKey?: string }
  let clear: ReturnType<typeof vi.fn>
  const install = (last: string | (() => string)) => {
    clear = vi.fn()
    app.KitchenAndroidKey = 'k1'
    app.KitchenAndroid = { lastCrash: vi.fn(typeof last === 'function' ? last : () => last), clearCrash: clear }
  }
  afterEach(() => {
    delete app.KitchenAndroid
    delete app.KitchenAndroidKey
  })
  const good = JSON.stringify({ code: 'NullPointerException', detail: 'NullPointerException at MainActivity.java:120 < Alerts.java:33', version: '1.42', screen: '' })

  it('sends a clean native line and clears the crash once the server has it', async () => {
    install(good)
    const log = vi.fn(async () => true)
    await sendAndroidCrash(log)
    expect(log).toHaveBeenCalledWith({
      kind: 'native',
      code: 'NullPointerException',
      detail: 'NullPointerException at MainActivity.java:120 < Alerts.java:33',
      version: 'android-1.42',
      screen: '',
      platform: 'android-app',
    })
    expect(clear).toHaveBeenCalledWith('k1')
    expect(lines).toEqual([]) // straight to the function given, not the per-minute log
  })

  it('keeps the crash when the server did not take it, or the call fails', async () => {
    install(good)
    await sendAndroidCrash(async () => false)
    await sendAndroidCrash(async () => {
      throw new Error('offline')
    })
    expect(clear).not.toHaveBeenCalled()
  })

  it('sanitises every field to what the database accepts', async () => {
    install(JSON.stringify({ code: 'Weird code! ' + 'x'.repeat(100), detail: 'Err “milk”; at A.java:1\n' + 'y'.repeat(400), version: '1.4 2/beta' + 'z'.repeat(60), screen: 'recipes' }))
    const log = vi.fn<(l: ErrorLine) => Promise<boolean>>(async () => true)
    await sendAndroidCrash(log)
    const line = log.mock.calls[0][0]
    expect(line.code).toMatch(/^[A-Za-z0-9_.:-]{1,60}$/)
    expect(line.detail).toMatch(/^[A-Za-z0-9_.:$@/ ()<>-]{1,300}$/)
    expect(line.version).toMatch(/^android-[A-Za-z0-9_.+-]{1,32}$/)
    expect(line.screen).toBe('')
    expect(line.platform).toBe('android-app')
  })

  it('does nothing without a crash, a key or the methods', async () => {
    const log = vi.fn(async () => true)
    install('')
    await sendAndroidCrash(log)
    install(good)
    app.KitchenAndroidKey = ''
    await sendAndroidCrash(log)
    app.KitchenAndroid = { alertsPermission: () => '' }
    await sendAndroidCrash(log)
    delete app.KitchenAndroid
    await sendAndroidCrash(log)
    expect(log).not.toHaveBeenCalled()
  })

  it('clears unreadable crashes so they cannot be stuck, and never throws', async () => {
    for (const bad of ['not json', 'null', '[1]', '42']) {
      install(bad)
      const log = vi.fn(async () => true)
      await expect(sendAndroidCrash(log)).resolves.toBeUndefined()
      expect(log).not.toHaveBeenCalled()
      expect(clear).toHaveBeenCalledWith('k1')
    }
    install(() => {
      throw new Error('bridge')
    })
    await expect(sendAndroidCrash(async () => true)).resolves.toBeUndefined()
  })

  it('a missing detail or version still gives an accepted line', async () => {
    install('{"code":7}')
    const log = vi.fn<(l: ErrorLine) => Promise<boolean>>(async () => true)
    await sendAndroidCrash(log)
    expect(log.mock.calls[0][0]).toMatchObject({ code: 'none', version: 'android-unknown' })
    expect(log.mock.calls[0][0].detail).toBeUndefined()
  })
})
