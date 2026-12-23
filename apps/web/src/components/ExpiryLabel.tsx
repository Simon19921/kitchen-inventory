import { useTranslation } from 'react-i18next'
import { worthACheck, type DatedFood } from '../lib/bestBefore'
import { daysUntil, EXPIRING_SOON_DAYS } from '../lib/inventory'
import { roughDuration } from '../lib/shelfLife'

/** "Expires in 5 days", "Expires in 6 months" (from two months on), "Expires today", or "No date". Past the date:
 *  "Maybe gone bad", or "Best before passed: check it" for dry and canned food (lib/bestBefore). */
export function ExpiryLabel({ item }: { item: DatedFood }) {
  const { t } = useTranslation()
  const { expiresOn } = item
  if (!expiresOn) return <span className="text-muted">{t('expiry.none')}</span>
  const days = daysUntil(expiresOn)
  if (days < 0 && worthACheck(item)) return <span className="text-warn">{t('expiry.checkIt', { count: -days })}</span>
  if (days < 0) return <span className="font-medium text-warn">{t('expiry.maybeGone', { count: -days })}</span>
  const far = roughDuration(days)
  const text =
    days === 0
      ? t('expiry.today')
      : days === 1
        ? t('expiry.tomorrow')
        : days < 60
          ? t('expiry.inDays', { count: days })
          : t('expiry.in', { duration: t(`item.duration.${far.unit}`, { count: far.count }) })
  return <span className={days <= EXPIRING_SOON_DAYS ? 'text-warn' : 'text-muted'}>{text}</span>
}
