import { PLAN_MEALS, type PlanMeal } from '../services/types'

/** Days as the database counts them for the week plan: yyyy-mm-dd in Québec time. */
export function quebecDay(date: Date = new Date()): string {
  return date.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
}

/** Today and the days after it, `count` in all (Québec time). */
export function nextDays(count = 7, now: Date = new Date()): string[] {
  const [y, m, d] = quebecDay(now).split('-').map(Number)
  // Noon UTC on each calendar day: no daylight-saving change can move it to another date.
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(y, m - 1, d + i, 12)).toISOString().slice(0, 10))
}

/** "Today", "Tomorrow", else the weekday and date ("Monday, Dec 21" / "lundi 21 déc."); short: "Mon, Dec 21" / "lun. 21 déc.". */
export function dayLabel(day: string, locale: string, words: { today: string; tomorrow: string }, now: Date = new Date(), short = false): string {
  const [today, tomorrow] = nextDays(2, now)
  if (day === today) return words.today
  if (day === tomorrow) return words.tomorrow
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString(locale, { weekday: short ? 'short' : 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n, 12)).toISOString().slice(0, 10)
}
/** Monday to Friday. */
export const isWorkday = (day: string) => {
  const w = new Date(`${day}T12:00:00Z`).getUTCDay()
  return w >= 1 && w <= 5
}

/** What the week plan generator is asked for (remembered on the phone, owner choice 2026-12-19). */
/** noCookLunches: workday lunches the leftovers don't cover are asked with no cooking (2026-12-20). */
export type PlanChoice = { days: string[]; meals: PlanMeal[]; leftovers: boolean; noCookLunches?: boolean }
/** One AI request per meal (at most 7 days each), and the leftovers lunches that follow suppers. */
export type PlanWork = { requests: { meal: PlanMeal; days: string[]; noCook?: boolean }[]; leftovers: { supper: string; lunch: string }[] }

/**
 * The empty slots to fill: each chosen meal on each chosen day that has nothing planned for it.
 * With leftovers, a supper's extra portions become the next day's lunch when that day is a
 * workday with no lunch planned; those lunches need no recipe of their own.
 */
export function planWork(choice: PlanChoice, planned: { day: string; meal: PlanMeal }[]): PlanWork {
  const taken = new Set(planned.map((p) => `${p.day}:${p.meal}`))
  const days = [...new Set(choice.days)].sort()
  const free = (meal: PlanMeal) => days.filter((d) => !taken.has(`${d}:${meal}`))
  const suppers = choice.meals.includes('supper') ? free('supper') : []
  const leftovers = choice.leftovers
    ? suppers.map((d) => ({ supper: d, lunch: addDays(d, 1) })).filter((l) => isWorkday(l.lunch) && !taken.has(`${l.lunch}:lunch`))
    : []
  const fed = new Set(leftovers.map((l) => l.lunch))
  const requests = PLAN_MEALS.filter((m) => choice.meals.includes(m))
    .flatMap((meal): PlanWork['requests'] => {
      const days = meal === 'supper' ? suppers : free(meal).filter((d) => meal !== 'lunch' || !fed.has(d))
      // Workday lunches with no cooking: their own request; weekend lunches as usual.
      if (meal !== 'lunch' || !choice.noCookLunches) return [{ meal, days }]
      return [{ meal, days: days.filter(isWorkday), noCook: true }, { meal, days: days.filter((d) => !isWorkday(d)) }]
    })
    .filter((r) => r.days.length > 0)
  return { requests, leftovers }
}
