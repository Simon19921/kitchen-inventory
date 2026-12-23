// "Anything to update?" (the evening reminder, owner request 2026-12-19; docs/PLANS-LEFTOVERS.md
// part 2): what to show first, what the picked food becomes, and the Home line.
import type { InventoryItem, Profile } from '../services/types'
import type { Operation } from './proposals'
import { matchesSearch, parseQuantity, sortFood, todayIso } from './inventory'

/** On this phone: the last local day the screen was opened (the Home line stays away until tomorrow). */
export const EAT_SEEN = 'eat:seen'
/** On this phone: the offer to turn the reminder on was shown (once, after "I made it"). */
export const EAT_OFFERED = 'eat:offered'

/** Every half hour from 16:00 to 23:00 for the reminder (the database allows 12:00–23:00). */
export const EAT_TIMES = Array.from({ length: 15 }, (_, i) => {
  const minutes = 16 * 60 + i * 30
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
})

/** An HH:MM time as the phone's language writes it (7:30 PM, 19 h 30). */
export function formatTime(hhmm: string, locale: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, h, m))
}

/** Leftovers first, then the fridge, then the other places; what expires soon first in each, then by name. */
export function eatenOrder(items: readonly InventoryItem[], query: string, locale = 'en'): InventoryItem[] {
  const rank = (i: InventoryItem) => (i.category === 'leftovers' ? 0 : i.location === 'fridge' ? 1 : 2)
  const left = items.filter((i) => i.status !== 'used_up' && matchesSearch(i, query))
  return sortFood(left, locale).sort((a, b) => rank(a) - rank(b))
}

/** One picked item: all of it eaten, or the amount left as typed (empty: nothing to change). */
export type EatenChoice = { item: InventoryItem; all: boolean; leftText: string }

/** Typed text that is not an amount (empty is fine). */
export const badLeft = (text: string) => Number.isNaN(parseQuantity(text) ?? 0)

/**
 * The saves for the picked food: all of it is removed as used up; an amount left updates the
 * item (0 removes it). An item removed on another phone meanwhile is left alone.
 */
export function eatenOperations(choices: readonly EatenChoice[], inventory: readonly InventoryItem[]): Operation[] {
  const ops: Operation[] = []
  for (const c of choices) {
    const current = inventory.find((i) => i.id === c.item.id && i.status !== 'used_up')
    if (!current) continue
    if (c.all) {
      ops.push({ kind: 'remove', source: current.id, id: current.id, as: 'used' })
      continue
    }
    const left = parseQuantity(c.leftText, c.item.unit)
    if (left === null || Number.isNaN(left) || left === current.quantity) continue
    if (left <= 0) ops.push({ kind: 'remove', source: current.id, id: current.id, as: 'used' })
    else ops.push({ kind: 'update', source: current.id, id: current.id, patch: { quantity: left } })
  }
  return ops
}

/** Minutes since midnight of an HH:MM time. */
const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** The Home line: the reminder is on, its time has passed today, and the screen wasn't opened today. */
export function eatLineDue(profile: Pick<Profile, 'eatReminder' | 'eatReminderTime'> | null, seen: string | null, now = new Date()): boolean {
  if (!profile?.eatReminder) return false
  if (seen === todayIso(now)) return false
  return now.getHours() * 60 + now.getMinutes() >= minutesOf(profile.eatReminderTime)
}

export function readEatSeen(): string | null {
  try {
    return localStorage.getItem(EAT_SEEN)
  } catch {
    return null
  }
}

export function markEatSeen(now = new Date()) {
  try {
    localStorage.setItem(EAT_SEEN, todayIso(now))
  } catch {
    // Private mode: the Home line simply stays.
  }
}
