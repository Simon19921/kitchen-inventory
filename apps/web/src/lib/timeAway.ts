// Time away (owner request 2026-12-30): the person says ahead of time when they leave and for how
// many days, and from a week before, Home says what to eat and what to freeze before leaving.
// Kept on this phone only, for each household, like the prices (docs/DECISIONS.md, "Time away").

import type { InventoryItem } from '../services/types'
import { readCache, writeCache } from './cache'
import { todayIso } from './inventory'
import { freezesWell } from './shelfLife'

/** Leaving on one day (YYYY-MM-DD), back on another, later one. */
export type TimeAway = { leavesOn: string; backOn: string }

/** At most this many planned at once, and this many days each. */
export const MAX_TIMES_AWAY = 10
export const MAX_DAYS_AWAY = 60
/** Home shows what to do from this many days before leaving. */
export const SHOW_DAYS_BEFORE = 7

const DAY = /^\d{4}-\d{2}-\d{2}$/
const keyFor = (householdId: string) => `away:${householdId}`

/** The day `days` after `day`, as a local calendar date. */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return todayIso(new Date(y, m - 1, d + days))
}

/** Whole days from one calendar date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000)
}

const isTime = (v: unknown): v is TimeAway => {
  if (!v || typeof v !== 'object') return false
  const { leavesOn, backOn } = v as Record<string, unknown>
  return typeof leavesOn === 'string' && typeof backOn === 'string' && DAY.test(leavesOn) && DAY.test(backOn) && backOn > leavesOn
}

/** The times away still to come or under way, the next first. One kept by an older app, or broken, is left out. */
export function readTimesAway(householdId: string, today: string = todayIso()): TimeAway[] {
  const kept = readCache<unknown>(keyFor(householdId))
  if (!Array.isArray(kept)) return []
  return kept
    .filter(isTime)
    .filter((a) => a.backOn >= today)
    .sort((a, b) => a.leavesOn.localeCompare(b.leavesOn) || a.backOn.localeCompare(b.backOn))
}

export function saveTimesAway(householdId: string, times: TimeAway[]) {
  writeCache(keyFor(householdId), times.slice(0, MAX_TIMES_AWAY))
}

/** Why a new time away can't be added, or null when it can. */
export function checkTimeAway(time: TimeAway, planned: TimeAway[], today: string = todayIso()): 'past' | 'days' | 'tooMany' | 'same' | null {
  if (!DAY.test(time.leavesOn) || time.leavesOn < today) return 'past'
  const days = daysBetween(time.leavesOn, time.backOn)
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS_AWAY) return 'days'
  if (planned.some((p) => p.leavesOn === time.leavesOn && p.backOn === time.backOn)) return 'same'
  if (planned.length >= MAX_TIMES_AWAY) return 'tooMany'
  return null
}

/** The next time away that leaves within a week, today included. Not once it has started: the food is left by then. */
export function leavingSoon(times: TimeAway[], today: string = todayIso()): TimeAway | null {
  return times.find((a) => a.leavesOn >= today && daysBetween(today, a.leavesOn) <= SHOW_DAYS_BEFORE) ?? null
}

/**
 * What would go bad while away: food out of the freezer whose date comes before the day back (still good
 * that day: it can be eaten then). Each one is to freeze when it keeps well frozen, else to eat before
 * leaving; the first to go bad first. Food already past its date, or marked maybe spoiled, is left to the
 * usual alerts: freezing doesn't make it good again.
 */
export function beforeLeaving(items: InventoryItem[], time: TimeAway, today: string = todayIso()): { freeze: InventoryItem[]; eat: InventoryItem[] } {
  const atRisk = items
    .filter((i) => i.location !== 'freezer' && i.status === 'ok' && i.expiresOn !== null && i.expiresOn >= today && i.expiresOn < time.backOn)
    .sort((a, b) => a.expiresOn!.localeCompare(b.expiresOn!) || a.name.localeCompare(b.name))
  return { freeze: atRisk.filter((i) => freezesWell(i)), eat: atRisk.filter((i) => !freezesWell(i)) }
}
