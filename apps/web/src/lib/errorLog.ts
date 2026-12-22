/**
 * The error log for debugging (owner answer 2026-12-18). When a screen crashes or a request fails
 * for an unexpected reason, one line goes to the server: the kind, an error code, the screen (the
 * first part of the address), the app version and, for a crash, the error's type and where it
 * happened in the app's code. Never a message, a name, food, a photo or an email: messages can
 * hold what the person typed, so only codes and code positions are kept.
 */
import { platform } from './platform'
import { ServiceError } from '../services/types'

export type ErrorLine = { kind: 'crash' | 'request' | 'native'; code: string; screen: string; version: string; detail?: string; platform?: string }

/** True once the server has the line (false: nobody signed in, or refused). */
type Sink = (line: ErrorLine) => Promise<boolean>

let sink: Sink | null = null
const waiting: ErrorLine[] = []
const lastSent = new Map<string, number>()
let sentThisLoad = 0
const recent: string[] = []
/** Errors already reported (an error can reach us twice: the ErrorBoundary and the window). */
let reported = new WeakSet<object>()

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
  if (typeof error === 'object' && error !== null) {
    if (reported.has(error)) return
    reported.add(error)
  }
  report({ kind: 'crash', code: cleanCode(crashDetail(error).split(' ')[0]), detail: crashDetail(error) })
}

export function reportRequestError(code: string) {
  report({ kind: 'request', code: cleanCode(code) })
}

/**
 * Errors nothing else caught (window 'error' and 'unhandledrejection'): call once, from main.tsx.
 * Returns a function that stops listening. Skipped on purpose: resource load errors, the harmless
 * ResizeObserver notice, cancelled requests, ServiceErrors (normal request failures, handled where
 * they happen) and cross-origin "Script error." (no error object). Never the message.
 */
export function catchUncaught(): () => void {
  const skip = (e: unknown) => e instanceof ServiceError || (e as { name?: unknown } | null)?.name === 'AbortError'
  const onError = (event: ErrorEvent) => {
    if (typeof event.message === 'string' && event.message.includes('ResizeObserver loop')) return
    if (!event.error || skip(event.error)) return
    reportCrash(event.error)
  }
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason: unknown = event.reason
    if (skip(reason)) return
    if (reason instanceof Error) reportCrash(reason)
    // A string or nothing: its content could be anything, so only the fact is logged.
    else report({ kind: 'crash', code: 'Rejection' })
  }
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}

function report(part: Omit<ErrorLine, 'screen' | 'version' | 'platform'>) {
  const screen = typeof window !== 'undefined' ? screenOf(window.location.pathname) : ''
  // Remembered even when the line is not sent (offline, or too many), for the feedback details.
  recent.push(`${part.kind}:${part.code}@${screen}`)
  if (recent.length > 5) recent.shift()
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  const line: ErrorLine = { ...part, screen, version, platform: platform() }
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
  try {
    sink?.(line).catch(() => {})
  } catch {
    // ignored
  }
}

/** Tests only. */
export function resetErrorLog() {
  sink = null
  version = 'dev'
  waiting.length = 0
  lastSent.clear()
  sentThisLoad = 0
  recent.length = 0
  reported = new WeakSet()
}

/** The last error codes of this page load, newest last (for "technical details" in feedback). */
export function recentCodes(): string[] {
  return [...recent]
}
