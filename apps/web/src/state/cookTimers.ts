import { useSyncExternalStore } from 'react'
import { clearCache, readCache, writeCache } from '../lib/cache'
import type { StepTimer } from '../lib/cookTimers'
import { onClearMemory } from '../lib/memory'
import type { Recipe } from '../services/types'

// The step timers, kept outside cooking mode so they go on after leaving it (owner decision
// 2026-12-22). They count down from their end time, so they are right after the phone sleeps or
// the page reloads. On this phone only.

/** What cooking mode needs to open again from a timer. */
export type Dish = { recipe: Recipe; version: string }
export type CookTimer = { id: number; recipe: string; dish?: Dish; step: number; label: string; left: number; endsAt: number | null }
type State = { timers: CookTimer[]; rang: CookTimer | null }

const KEY = 'cookTimers'
/** Ended this long ago: not worth telling any more after a reload. */
const STALE_MS = 3600_000
/** Paused and forgotten: gone the next day. */
const FORGOTTEN_MS = 12 * 3600_000

let state: State = { timers: restore(), rang: null }
let ticking: number | null = null
const listeners = new Set<() => void>()

function restore(): CookTimer[] {
  const kept = readCache<{ at: number; timers: CookTimer[] }>(KEY)
  if (!Array.isArray(kept?.timers)) return []
  const now = Date.now()
  // One that rang stays shown: the page may have reloaded before anyone looked.
  return kept.timers.filter((x) => (x.endsAt === null ? now - kept.at < (x.left > 0 ? FORGOTTEN_MS : STALE_MS) : now - x.endsAt < STALE_MS))
}

/** A short ring and a buzz when a timer ends (the app must be open). */
function ring() {
  try {
    navigator.vibrate?.([300, 150, 300, 150, 300])
  } catch {
    // Not every phone can vibrate.
  }
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = 880
      gain.gain.value = 0.2
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + i * 0.5)
      osc.stop(ctx.currentTime + i * 0.5 + 0.3)
    }
    window.setTimeout(() => void ctx.close().catch(() => {}), 2000)
  } catch {
    // No sound: the message and the buzz still show it.
  }
}

const isRunning = (x: CookTimer) => x.endsAt !== null

function set(next: State) {
  state = next
  const runs = next.timers.some(isRunning)
  if (runs && ticking === null) ticking = window.setInterval(tick, 250)
  if (!runs && ticking !== null) {
    window.clearInterval(ticking)
    ticking = null
  }
  for (const listener of listeners) listener()
}

/** A change to keep on the phone too (not each second that passes). */
function save(next: State) {
  set(next)
  if (next.timers.length) writeCache(KEY, { at: Date.now(), timers: next.timers })
  else clearCache(KEY)
}

function tick() {
  const now = Date.now()
  let rang: CookTimer | null = null
  let shown = false
  const timers = state.timers.map((x) => {
    if (x.endsAt === null) return x
    const left = (x.endsAt - now) / 1000
    if (left > 0) {
      if (Math.ceil(left) !== Math.ceil(x.left)) shown = true
      return { ...x, left }
    }
    rang = { ...x, left: 0, endsAt: null }
    return rang
  })
  if (rang) {
    ring()
    save({ timers, rang })
  } else if (shown) set({ ...state, timers })
}

export function startTimer(recipe: string, step: number, timer: StepTimer, dish?: Dish) {
  const id = Math.max(0, ...state.timers.map((x) => x.id)) + 1
  save({ ...state, timers: [...state.timers, { id, recipe, dish, step, label: timer.label, left: timer.seconds, endsAt: Date.now() + timer.seconds * 1000 }] })
}

/** Pauses a running timer, or lets a paused one go on. */
export function pauseTimer(id: number) {
  const now = Date.now()
  save({
    ...state,
    timers: state.timers.map((x) => {
      if (x.id !== id) return x
      return x.endsAt === null ? { ...x, endsAt: now + x.left * 1000 } : { ...x, left: Math.max(0, (x.endsAt - now) / 1000), endsAt: null }
    }),
  })
}

export function removeTimer(id: number) {
  save({ timers: state.timers.filter((x) => x.id !== id), rang: state.rang?.id === id ? null : state.rang })
}

/** The dish is made: its timers that rang have nothing more to say. */
export function clearRung(recipe: string) {
  if (!state.timers.some((x) => x.recipe === recipe && x.left <= 0)) return
  save({ timers: state.timers.filter((x) => x.recipe !== recipe || x.left > 0), rang: state.rang?.recipe === recipe ? null : state.rang })
}

// Signed out: the next person on this phone sees no timer.
onClearMemory(() => save({ timers: [], rang: null }))

function subscribe(listener: () => void) {
  listeners.add(listener)
  // Kept from before a reload: they go on once a screen shows them.
  if (ticking === null && state.timers.some(isRunning)) ticking = window.setInterval(tick, 250)
  return () => void listeners.delete(listener)
}

export const useCookTimers = () => useSyncExternalStore(subscribe, () => state)
