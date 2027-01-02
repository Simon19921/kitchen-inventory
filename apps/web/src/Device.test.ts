// The phone-facing code that only runs in a real browser: push subscription and the install
// prompt. Browser features are replaced by small stand-ins so each path is checked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browserPushDevice, deviceTimeZone } from './lib/push'
import { captureInstallPrompt, detectPlatform, isStandalone, promptInstall } from './lib/install'

const KEY = 'BAECAwQ' // base64url of bytes 4,1,2,3,4
const keyBytes = new Uint8Array([4, 1, 2, 3, 4])

function fakeSubscription(endpoint: string, key: Uint8Array) {
  return {
    endpoint,
    options: { applicationServerKey: key.buffer.slice(0) },
    toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }),
    unsubscribe: vi.fn(async () => true),
  }
}

function installBrowser(opts: { existing?: ReturnType<typeof fakeSubscription> | null; registered?: boolean; permission?: NotificationPermission }) {
  let current = opts.existing ?? null
  const pushManager = {
    getSubscription: vi.fn(async () => current),
    subscribe: vi.fn(async () => {
      current = fakeSubscription('https://push.example/new', keyBytes)
      return current
    }),
  }
  const reg = { pushManager }
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: async () => (opts.registered === false ? undefined : reg), ready: Promise.resolve(reg) },
  })
  ;(window as unknown as Record<string, unknown>).PushManager = function PushManager() {}
  ;(window as unknown as Record<string, unknown>).Notification = {
    permission: opts.permission ?? 'default',
    requestPermission: vi.fn(async () => 'granted'),
  }
  return pushManager
}

afterEach(() => {
  delete (navigator as unknown as Record<string, unknown>).serviceWorker
  delete (window as unknown as Record<string, unknown>).PushManager
  delete (window as unknown as Record<string, unknown>).Notification
  vi.restoreAllMocks()
})

describe('push on this phone', () => {
  it('without the browser features: unsupported, no address, nothing to remove', async () => {
    expect(browserPushDevice.support()).toBe('unsupported')
    expect(browserPushDevice.permission()).toBe('default')
    expect(await browserPushDevice.current()).toBeNull()
    expect(await browserPushDevice.unsubscribe()).toBeNull()
  })

  it('an iPhone in Safari (not added to the Home Screen) is told to install first', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')
    expect(browserPushDevice.support()).toBe('ios_needs_install')
  })

  it('asks for permission and subscribes with the server key', async () => {
    const pm = installBrowser({ permission: 'default' })
    expect(browserPushDevice.support()).toBe('ok')
    expect(await browserPushDevice.requestPermission()).toBe('granted')
    expect(await browserPushDevice.current()).toBeNull()
    const address = await browserPushDevice.subscribe(KEY)
    expect(address).toEqual({ endpoint: 'https://push.example/new', p256dh: 'p', auth: 'a' })
    const sent = pm.subscribe.mock.calls[0] as unknown as [{ applicationServerKey: Uint8Array; userVisibleOnly: boolean }]
    expect(Array.from(sent[0].applicationServerKey)).toEqual([4, 1, 2, 3, 4])
    expect(sent[0].userVisibleOnly).toBe(true)
  })

  it('keeps a subscription made with the same key; replaces one made with another key', async () => {
    const same = fakeSubscription('https://push.example/same', keyBytes)
    const pm = installBrowser({ existing: same })
    expect((await browserPushDevice.subscribe(KEY)).endpoint).toBe('https://push.example/same')
    expect(pm.subscribe).not.toHaveBeenCalled()

    const old = fakeSubscription('https://push.example/old', new Uint8Array([9, 9]))
    installBrowser({ existing: old })
    expect((await browserPushDevice.subscribe(KEY)).endpoint).toBe('https://push.example/new')
    expect(old.unsubscribe).toHaveBeenCalled()
  })

  it('unsubscribes and says which address went away', async () => {
    const sub = fakeSubscription('https://push.example/me', keyBytes)
    installBrowser({ existing: sub })
    expect(await browserPushDevice.current()).toEqual({ endpoint: 'https://push.example/me', p256dh: 'p', auth: 'a' })
    expect(await browserPushDevice.unsubscribe()).toBe('https://push.example/me')
    expect(sub.unsubscribe).toHaveBeenCalled()
  })

  it('subscribing without a service worker (dev server) fails clearly', async () => {
    installBrowser({ registered: false })
    await expect(browserPushDevice.subscribe(KEY)).rejects.toThrow('no service worker')
  })

  it('hears permission changes made in the phone’s settings, and stops', async () => {
    const status = new EventTarget()
    Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => status } })
    const cb = vi.fn()
    const stop = browserPushDevice.onPermissionChange(cb)
    await Promise.resolve()
    await Promise.resolve()
    status.dispatchEvent(new Event('change'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(cb).toHaveBeenCalledTimes(2)
    stop()
    status.dispatchEvent(new Event('change'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(cb).toHaveBeenCalledTimes(2)
    delete (navigator as unknown as Record<string, unknown>).permissions
  })

  it('knows the phone’s time zone', () => {
    expect(deviceTimeZone()).toBeTruthy()
  })
})

describe('installing the app', () => {
  beforeEach(() => captureInstallPrompt())

  it('keeps Chrome’s install prompt and shows it once', async () => {
    expect(await promptInstall()).toBe(false)
    const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: vi.fn(async () => {}),
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    })
    window.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(true)
    expect(await promptInstall()).toBe(true)
    expect(e.prompt).toHaveBeenCalled()
    expect(await promptInstall()).toBe(false)
  })

  it('forgets the prompt once the app is installed', async () => {
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'dismissed' }) }))
    window.dispatchEvent(new Event('appinstalled'))
    expect(await promptInstall()).toBe(false)
  })

  it('tells iPhone, Android and the rest apart; knows when it runs installed', () => {
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 15; Pixel 9)')).toBe('android')
    expect(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('ios')
    expect(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('other')
    expect(isStandalone()).toBe(false)
    window.matchMedia = ((q: string) => ({ matches: q === '(display-mode: standalone)' })) as unknown as typeof window.matchMedia
    expect(isStandalone()).toBe(true)
  })
})

describe('preparing a photo (resize and JPEG, in memory only)', async () => {
  const { preparePhoto, MAX_SIDE, JPEG_QUALITY } = await vi.importActual<typeof import('./lib/photos')>('./lib/photos')

  function fakeCanvas(encoded: Blob | null) {
    const drawn: number[][] = []
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: (_b: unknown, x: number, y: number, w: number, h: number) => drawn.push([x, y, w, h]) }),
      toBlob: (cb: (b: Blob | null) => void, type: string, quality: number) => {
        expect([type, quality]).toEqual(['image/jpeg', JPEG_QUALITY])
        cb(encoded)
      },
    }
    vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLElement)
    return { canvas, drawn }
  }

  function fakeBitmap(width: number, height: number) {
    const bitmap = { width, height, close: vi.fn() }
    vi.stubGlobal('createImageBitmap', vi.fn(async (_f: Blob, opts: { imageOrientation: string }) => {
      expect(opts.imageOrientation).toBe('from-image')
      return bitmap
    }))
    return bitmap
  }

  afterEach(() => vi.unstubAllGlobals())

  it('shrinks the long side to 1280 px, keeps the shape, and gives base64 JPEG', async () => {
    const bitmap = fakeBitmap(4000, 3000)
    const { canvas, drawn } = fakeCanvas(new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }))
    const out = await preparePhoto(new Blob(['x']), 'freezer')
    expect(drawn).toEqual([[0, 0, MAX_SIDE, 960]])
    expect(out).toEqual({ jpegBase64: '/9j/', location: 'freezer' })
    expect(canvas.width).toBe(0)
    expect(bitmap.close).toHaveBeenCalled()
  })

  it('a receipt keeps 2048 px on its long side: its small print (owner’s yes 2027-01-01)', async () => {
    fakeBitmap(1500, 4000)
    const { drawn } = fakeCanvas(new Blob(['j']))
    const out = await preparePhoto(new Blob(['x']), 'receipt')
    expect(drawn).toEqual([[0, 0, 768, 2048]])
    expect(out.location).toBe('receipt')
    fakeBitmap(1500, 4000)
    const groceries = fakeCanvas(new Blob(['j']))
    await preparePhoto(new Blob(['x']), 'groceries')
    expect(groceries.drawn).toEqual([[0, 0, 480, 1280]])
  })

  it('never enlarges a small photo', async () => {
    fakeBitmap(800, 600)
    const { drawn } = fakeCanvas(new Blob(['j']))
    await preparePhoto(new Blob(['x']), 'pantry')
    expect(drawn).toEqual([[0, 0, 800, 600]])
  })

  it('a photo the phone can’t encode fails, and the memory is still freed', async () => {
    const bitmap = fakeBitmap(2000, 1000)
    const { canvas } = fakeCanvas(null)
    await expect(preparePhoto(new Blob(['x']), 'fridge')).rejects.toThrow('encode failed')
    expect(canvas.width).toBe(0)
    expect(bitmap.close).toHaveBeenCalled()
  })
})
