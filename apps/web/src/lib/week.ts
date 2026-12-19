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
