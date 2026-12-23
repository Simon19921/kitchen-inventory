// Seasons and Québec holidays for the Recipes tab (M10, owner request 2026-12-17): the current
// season first, then the holidays around today, then the next ones in date order. Dates follow
// the phone's clock, like the meal of the day.
import type { Occasion } from '../services/types'

export type Season = 'winter' | 'spring' | 'summer' | 'fall'
export type Holiday = Exclude<Occasion, Season>

const DAY = 86_400_000
/** Days since 1970 for a calendar date (no time zone involved). */
const dayOf = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / DAY

/** Meteorological seasons: December to February is winter, and so on. */
export function seasonOf(date: Date): Season {
  const m = date.getMonth() + 1
  return m === 12 || m <= 2 ? 'winter' : m <= 5 ? 'spring' : m <= 8 ? 'summer' : 'fall'
}

/** Easter Sunday (Gregorian calendar, the "anonymous" algorithm), as [month, day]. */
export function easter(y: number): [number, number] {
  const a = y % 19
  const b = Math.floor(y / 100)
  const c = y % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  return [month, ((h + l - 7 * m + 114) % 31) + 1]
}

/** Thanksgiving in Canada: the second Monday of October, as a day of October. */
export function thanksgiving(y: number): number {
  const first = new Date(Date.UTC(y, 9, 1)).getUTCDay() // 0 = Sunday
  return 1 + ((8 - first) % 7) + 7
}

/** Québec's statutory holidays (yyyy-mm-dd), when there is no work to bring a lunch to. */
export function isHoliday(day: string): boolean {
  const [y, m, d] = day.split('-').map(Number)
  const date = dayOf(y, m, d)
  const weekdayOf = new Date(date * DAY).getUTCDay()
  const sunday = dayOf(y, ...easter(y))
  return (
    ['1-1', '6-24', '7-1', '12-25'].includes(`${m}-${d}`) ||
    date === sunday - 2 ||
    date === sunday + 1 ||
    // Patriots' Day: the Monday before May 25. Labour Day: the first Monday of September.
    (weekdayOf === 1 && ((m === 5 && d >= 18 && d <= 24) || (m === 9 && d <= 7))) ||
    (m === 10 && d === thanksgiving(y))
  )
}

/** When each holiday's recipes are offered first: [start, end] in days, for the year given. */
function windows(y: number): Record<Holiday, [number, number]> {
  const [em, ed] = easter(y)
  const sunday = dayOf(y, em, ed)
  const tg = dayOf(y, 10, thanksgiving(y))
  return {
    christmas: [dayOf(y, 11, 25), dayOf(y, 12, 25)],
    newyear: [dayOf(y, 12, 26), dayOf(y + 1, 1, 1)],
    valentine: [dayOf(y, 2, 1), dayOf(y, 2, 14)],
    sugar: [dayOf(y, 3, 1), dayOf(y, 4, 30)],
    easter: [sunday - 21, sunday + 1],
    thanksgiving: [tg - 14, tg],
    stjean: [dayOf(y, 6, 10), dayOf(y, 6, 24)],
    bbq: [dayOf(y, 5, 15), dayOf(y, 9, 7)],
    halloween: [dayOf(y, 10, 15), dayOf(y, 10, 31)],
  }
}

export const HOLIDAYS: Holiday[] = ['christmas', 'newyear', 'valentine', 'sugar', 'easter', 'stjean', 'bbq', 'thanksgiving', 'halloween']

/** The season, the holidays happening now, then the coming ones, soonest first. */
export function occasionsFor(date: Date): { key: Occasion; now: boolean }[] {
  const today = dayOf(date.getFullYear(), date.getMonth() + 1, date.getDate())
  const y = date.getFullYear()
  const years = [windows(y - 1), windows(y), windows(y + 1)]
  const holidays = HOLIDAYS.map((key) => {
    const spans = years.map((w) => w[key])
    const now = spans.some(([s, e]) => s <= today && today <= e)
    const next = Math.min(...spans.map(([s]) => s).filter((s) => s > today))
    return { key, now, next }
  }).sort((a, b) => Number(b.now) - Number(a.now) || a.next - b.next)
  return [{ key: seasonOf(date), now: true }, ...holidays.map(({ key, now }) => ({ key, now }))]
}
