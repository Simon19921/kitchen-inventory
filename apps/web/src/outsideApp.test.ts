// Files the TypeScript code can't check by itself: the notification script loaded into the
// service worker, and the functions the Android app offers to the web app.
import { describe, expect, it, vi } from 'vitest'
import java from '../../../android/app/src/main/java/app/kitcheninventory/android/MainActivity.java?raw'

// Vite reads the files: the app's own types don't include Node's.
const handler = Object.values(import.meta.glob<string>('../public/push-handler.js', { query: '?raw', import: 'default', eager: true }))[0]
const icons = Object.keys(import.meta.glob('../public/icons/**/*.png', { query: '?url' }))
const code = Object.entries(import.meta.glob<string>('./**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })).filter(([f]) => !f.includes('.test.'))

function worker(windows: unknown[] = []) {
  const on: Record<string, (e: unknown) => void> = {}
  const show = vi.fn(async (title: string, options: { icon: string; body: string; data: { url: string } }) => void [title, options])
  const self = {
    addEventListener: (type: string, f: (e: unknown) => void) => (on[type] = f),
    registration: { showNotification: show },
    location: { origin: 'https://app.test' },
    clients: { matchAll: async () => windows, openWindow: vi.fn(async () => undefined) },
  }
  new Function('self', handler)(self)
  const fire = async (type: string, event: object) => {
    let done: unknown
    on[type]({ ...event, waitUntil: (p: unknown) => (done = p) })
    await done
  }
  return { self, show, fire }
}

describe('notifications (public/push-handler.js)', () => {
  it('shows the alert with an icon that exists, and opens only this app', async () => {
    const { show, fire } = worker()
    await fire('push', { data: { json: () => ({ title: 'Milk', body: 'Tomorrow', url: '//evil.test/x' }) } })
    const [title, options] = show.mock.calls[0]
    expect([title, options.body, options.data.url]).toEqual(['Milk', 'Tomorrow', '/'])
    expect(icons).toContain(`../public${options.icon}`)
  })

  it('an unreadable alert still shows something', async () => {
    const { show, fire } = worker()
    await fire('push', { data: { json: () => { throw new Error('bad') } } })
    expect(show.mock.calls[0][0]).toBe('Kitchen Inventory')
  })

  it('a tap goes to the open app, or opens it', async () => {
    const notification = { close: vi.fn(), data: { url: '/alert?items=m' } }
    const open = { url: 'https://app.test/list', focus: vi.fn(async () => undefined), navigate: vi.fn(async () => undefined), postMessage: vi.fn() }
    const one = worker([open])
    await one.fire('notificationclick', { notification })
    expect(open.focus).toHaveBeenCalled()
    expect(open.navigate).toHaveBeenCalledWith('https://app.test/alert?items=m')
    expect(one.self.clients.openWindow).not.toHaveBeenCalled()
    const none = worker()
    await none.fire('notificationclick', { notification })
    expect(none.self.clients.openWindow).toHaveBeenCalledWith('https://app.test/alert?items=m')
  })
})

describe('the Android app', () => {
  it('offers every function the web app calls', () => {
    const offered = new Set([...java.matchAll(/@JavascriptInterface\s+public \S+ (\w+)\(/g)].map((m) => m[1]))
    const used = new Set<string>()
    for (const [, text] of code) {
      if (!text.includes('KitchenAndroid')) continue
      for (const name of ['share', 'readClipboard', 'keepScreenOn', 'alertsPermission', 'askAlerts', 'setAlerts', 'showAlert', 'lastCrash', 'clearCrash', 'saveFile'])
        if (new RegExp(`\\b${name}\\??[.:(]`).test(text)) used.add(name)
    }
    expect(used.size).toBeGreaterThan(6)
    expect([...used].filter((n) => !offered.has(n))).toEqual([])
  })
})

describe('a tap with the app already open', () => {
  const notification = { close: vi.fn(), data: { url: '/alert?items=m' } }
  const window_ = (postMessage: (data: unknown, ports: MessagePort[]) => void) => ({
    url: 'https://app.test/scan',
    focus: vi.fn(async () => undefined),
    navigate: vi.fn(async () => undefined),
    postMessage: vi.fn(postMessage),
  })

  it('asks the page to go there itself, without reloading it', async () => {
    const open = window_((_, [port]) => port.postMessage('ok'))
    await worker([open]).fire('notificationclick', { notification })
    expect(open.postMessage).toHaveBeenCalledWith({ type: 'open', url: '/alert?items=m' }, expect.any(Array))
    expect(open.navigate).not.toHaveBeenCalled()
  })

  it('an older page that does not answer is navigated as before', async () => {
    const open = window_(() => undefined)
    await worker([open]).fire('notificationclick', { notification })
    expect(open.navigate).toHaveBeenCalledWith('https://app.test/alert?items=m')
  })

  it('a path a browser would read as another site goes home', async () => {
    const none = worker()
    await none.fire('notificationclick', { notification: { close: vi.fn(), data: { url: '/\\evil.test' } } })
    expect(none.self.clients.openWindow).toHaveBeenCalledWith('https://app.test/')
  })
})
