import type { TFunction } from 'i18next'
import { daysUntil, todayIso } from './inventory'

/** "today at 9:24 a.m.", "yesterday at 18:02", or a short date with the time. */
export function formatWhen(date: Date, locale: string, t: TFunction, now: Date = new Date()): string {
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(date)
  const days = daysUntil(todayIso(date), now)
  if (days === 0) return t('when.today', { time })
  if (days === -1) return t('when.yesterday', { time })
  return t('when.date', { date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date), time })
}
