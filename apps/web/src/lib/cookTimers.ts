// Times written in a recipe step become timer buttons in cooking mode (owner request 2026-12-19):
// "Simmer 20 minutes", "laisser mijoter 1 h 30", "bake 25 to 30 min". A range starts at its
// lower end, so the cook checks early. English and French words; nothing is sent anywhere.
import { twoLetters } from './letters'
import { NUMBER, readNumber } from './scale'

export type StepTimer = { seconds: number; label: string }

const NUM = `(${NUMBER})` // "20", "1,5", "1/2", "1 1/2", "1½", as in amounts
const RANGE = String.raw`(?:\s*(?:-|–|à|to|ou|or)\s*${NUM})?`
const HOURS = String.raw`(?:heures?|hours?|hrs?|h)`
const MINUTES = String.raw`(?:minutes?|mins?|min)`
const SECONDS = String.raw`(?:secondes?|seconds?|secs?|sec|s)`
const HALF_HOUR = String.raw`(?:(?:une\s+)?demi[-\s]?heure|(?:(?:1\/2|½)\s*an|half(?:[-\s]an?)?)[-\s]hour)`
// "half an hour", "une demi-heure"; then "an hour and a half", "1 heure et demie", "1 h 1/2"; then
// "1 h 30", "1 h 30 min" or "1 hour and 30 minutes"; then a number (or a range) and one unit.
const PATTERN = new RegExp(
  String.raw`(?<![\p{L}\d])(?:(${HALF_HOUR})|(?:(${NUMBER}|an|one|une)\s*${HOURS}\s+(?:and\s+a\s+half|et\s+demie?)|${NUM}\s*${HOURS}\s*(?:1\/2|½))|${NUM}\s*${HOURS}(?:\s*(\d{1,2})(?![\d\/½])(?:\s*${MINUTES})?|\s+(?:and|et)\s+(\d{1,2})\s*${MINUTES})|${NUM}${RANGE}\s*(${HOURS}|${MINUTES}|${SECONDS}))(?![\p{L}])`,
  'giu',
)

const MAX = 24 * 3600

function unitSeconds(unit: string): number {
  const u = unit.toLowerCase()
  if (/^(heures?|hours?|hrs?|h)$/.test(u)) return 3600
  if (/^(minutes?|mins?|min)$/.test(u)) return 60
  return 1
}

/** How a timer reads: "20 min", "1 h 30", "45 s". */
export function timerLabel(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h) return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
  if (m) return s ? `${m} min ${s} s` : `${m} min`
  return `${s} s`
}

/** The times in one step, in order, each once. */
export function timersIn(step: string): StepTimer[] {
  const out: StepTimer[] = []
  for (const m of step.matchAll(PATTERN)) {
    const [, halfHour, andHalf, plusHalf, hours, minutes, andMinutes, low, , unit] = m
    const whole = andHalf ?? plusHalf
    const seconds = halfHour
      ? 1800
      : whole
        ? Math.round((/^\p{L}/u.test(whole) ? 1 : readNumber(whole)) * 3600) + 1800
        : hours
          ? Math.round(readNumber(hours) * 3600) + Number(minutes ?? andMinutes) * 60
          : Math.round(readNumber(low) * unitSeconds(unit))
    if (seconds < 1 || seconds > MAX || out.some((t) => t.seconds === seconds)) continue
    out.push({ seconds, label: timerLabel(seconds) })
  }
  return out
}

/** A countdown as the timer bar shows it: 19:59, 1:05:00. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}

const fold = (s: string) => twoLetters(s).toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
const singular = (w: string) => w.replace(/(?<=\p{L}{3})(es|s|x)$/u, '')

/**
 * The ingredients a step mentions, so their amounts show under it (as recipe sites do): the
 * whole name, or one of its words (4 letters or more) among the step’s words, plurals ignored.
 */
export function ingredientsIn<T extends { name: string }>(step: string, ingredients: T[]): T[] {
  const words = new Set(fold(step).split(/[^\p{L}\d]+/u).filter(Boolean).map(singular))
  const text = fold(step)
  return ingredients.filter((g) => {
    const name = fold(g.name)
    if (name.length >= 3 && text.includes(name)) return true
    return name.split(/[^\p{L}\d]+/u).some((w) => w.length >= 4 && words.has(singular(w)))
  })
}
