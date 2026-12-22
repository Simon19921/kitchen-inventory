// The Android app catches its own crashes (Java, not the web page) and keeps the last one until
// the page has sent it: lastCrash(key) gives "" or JSON like {"code":"NullPointerException",
// "detail":"NullPointerException at MainActivity.java:120 < Alerts.java:33","version":"1.42",
// "screen":""}, and clearCrash(key) forgets it. Older apps have neither method.
import { cleanCode, type ErrorLine } from './errorLog'

type Bridge = { lastCrash?: (key: string) => string; clearCrash?: (key: string) => void }

let sending = false

/**
 * Sends the app's last crash, if any, as a "native" line, and tells the app to forget it once the
 * server has it. If the server did not take it (nobody signed in, or refused) it stays for the
 * next try. Never throws.
 */
export async function sendAndroidCrash(logError: (line: ErrorLine) => Promise<boolean>): Promise<void> {
  if (sending) return
  sending = true
  try {
    const app = window as { KitchenAndroid?: Bridge; KitchenAndroidKey?: string }
    const bridge = app.KitchenAndroid
    const key = app.KitchenAndroidKey ?? ''
    if (!key || typeof bridge?.lastCrash !== 'function' || typeof bridge.clearCrash !== 'function') return
    const clear = () => {
      try {
        bridge.clearCrash?.(key)
      } catch {
        // ignored
      }
    }
    const raw = bridge.lastCrash(key)
    if (typeof raw !== 'string' || raw === '') return
    const line = toLine(raw)
    // Unreadable: clear it so it can't be stuck forever.
    if (!line) return clear()
    if (await logError(line)) clear()
  } catch {
    // The log must never cause an error of its own.
  } finally {
    sending = false
  }
}

function toLine(raw: string): ErrorLine | null {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null
  const d = data as Record<string, unknown>
  const text = (v: unknown) => (typeof v === 'string' ? v : '')
  const detail = text(d.detail).replace(/[^A-Za-z0-9_.:$@/ ()<>-]/g, '').slice(0, 300)
  const version = text(d.version).replace(/[^A-Za-z0-9_.+-]/g, '').slice(0, 32) || 'unknown'
  const line: ErrorLine = { kind: 'native', code: cleanCode(text(d.code)), screen: '', version: `android-${version}`, platform: 'android-app' }
  if (detail) line.detail = detail
  return line
}
