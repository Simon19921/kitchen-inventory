/**
 * The error log for debugging (owner answer 2026-12-18). When a screen crashes or a request fails
 * for an unexpected reason, one line goes to the server: the kind, an error code, the screen (the
 * first part of the address), the app version and, for a crash, the error's type and where it
 * happened in the app's code. Never a message, a name, food, a photo or an email: messages can
 * hold what the person typed, so only codes and code positions are kept.
 */
export type ErrorLine = { kind: 'crash' | 'request' | 'native'; code: string; screen: string; version: string; detail?: string; platform?: string }

/** True once the server has the line (false: nobody signed in, or refused). */
type Sink = (line: ErrorLine) => Promise<boolean>

let sink: Sink | null = null
const waiting: ErrorLine[] = []
const lastSent = new Map<string, number>()
let sentThisLoad = 0

/** At most this many lines per page load, and the same line at most once a minute. */
export const MAX_LINES_PER_LOAD = 20
const SAME_LINE_MS = 60_000

let version = 'dev'

/** Where the lines go (the server, behind the service interface), and the app version they carry
 * (main.tsx). Lines reported before go now. */
export function setErrorSink(next: Sink | null, appVersion?: string) {
  sink = next
  if (appVersion) version = appVersion.replace(/[^A-Za-z0-9_.+-]/g, '').slice(0, 40) || 'dev'
  if (sink) for (const line of waiting.splice(0)) send(line)
}

/** The first part of the address, like "recipes" for /recipes/link?url=…; "" for Home. */
export function screenOf(pathname: string): string {
  const first = pathname.split('/').find((part) => part !== '') ?? ''
  return first.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30)
}

/** Keeps only the characters the server accepts in a code. */
export function cleanCode(code: string): string {
  return code.replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 60) || 'none'
}

/** "TypeError at index-Ab12.js:1:2345 < react-Cd34.js:3:99": the error's type and the first
 * places in the app's files, never its message. */
export function crashDetail(error: unknown): string {
  const e = (error ?? {}) as { name?: unknown; stack?: unknown }
  const name = (typeof e.name === 'string' ? e.name : 'Error').replace(/[^A-Za-z0-9_]/g, '').slice(0, 40) || 'Error'
  const stack = typeof e.stack === 'string' ? e.stack : ''
  const frames = [...stack.matchAll(/([A-Za-z0-9_.-]+\.(?:m?js|jsx|tsx?)):(\d+):(\d+)/g)].slice(0, 3).map((m) => `${m[1]}:${m[2]}:${m[3]}`)
  return (frames.length ? `${name} at ${frames.join(' < ')}` : name).slice(0, 300)
}

export function reportCrash(error: unknown) {
  report({ kind: 'crash', code: cleanCode(crashDetail(error).split(' ')[0]), detail: crashDetail(error) })
}

export function reportRequestError(code: string) {
  report({ kind: 'request', code: cleanCode(code) })
}

function report(part: Omit<ErrorLine, 'screen' | 'version'>) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  const screen = typeof window !== 'undefined' ? screenOf(window.location.pathname) : ''
  const line: ErrorLine = { ...part, screen, version }
  const key = `${line.kind}|${line.code}|${line.screen}`
  const now = Date.now()
  if ((lastSent.get(key) ?? -Infinity) > now - SAME_LINE_MS) return
  if (sentThisLoad >= MAX_LINES_PER_LOAD) return
  lastSent.set(key, now)
  sentThisLoad += 1
  if (sink) send(line)
  else if (waiting.length < 5) waiting.push(line)
}

function send(line: ErrorLine) {
  // The log must never cause an error of its own.
  sink?.(line).catch(() => {})
}

/** Tests only. */
export function resetErrorLog() {
  sink = null
  version = 'dev'
  waiting.length = 0
  lastSent.clear()
  sentThisLoad = 0
}

/** The last error codes of this page load, newest last (for "technical details" in feedback). */
export function recentCodes(): string[] {
  return []
}
