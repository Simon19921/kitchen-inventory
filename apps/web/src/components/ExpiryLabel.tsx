import { useTranslation } from 'react-i18next'
import { daysUntil, EXPIRING_SOON_DAYS } from '../lib/inventory'
import { roughDuration } from '../lib/shelfLife'

/** "Expires in 5 days", "Expires in 6 months" (from two months on), "Expires today", "Maybe gone bad" (past the date), or "No date". */
export function ExpiryLabel({ expiresOn }: { expiresOn: string | null }) {
  const { t } = useTranslation()
  if (!expiresOn) return <span className="text-muted">{t('expiry.none')}</span>
  const days = daysUntil(expiresOn)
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
