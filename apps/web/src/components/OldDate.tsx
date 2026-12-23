import { useTranslation } from 'react-i18next'
import { daysUntil } from '../lib/inventory'
import type { InventoryItem } from '../services/types'

/** The item is past its date: new food added to it would show as gone bad (2026-12-22). */
export const pastItsDate = (item: InventoryItem | undefined): item is InventoryItem => Boolean(item?.expiresOn && daysUntil(item.expiresOn) < 0)

/** Food that tops up or updates an item past its date: says so, and one tap replaces the old one. */
export function OldDate({ item, replaced, onChange, className = '' }: { item: InventoryItem; replaced: boolean; onChange: (replaced: boolean) => void; className?: string }) {
  const { t, i18n } = useTranslation()
  const [y, m, d] = item.expiresOn!.split('-').map(Number)
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, { month: 'short', day: 'numeric' }).format(new Date(y, m - 1, d))
  return (
    <div role="group" aria-label={t('oldDate.label', { name: item.name })} className={`flex flex-col items-start gap-2 ${className}`}>
      <p className={`text-sm ${replaced ? 'text-ok' : 'text-warn'}`}>{replaced ? t('oldDate.replaced', { name: item.name }) : t('oldDate.past', { date })}</p>
      <button
        type="button"
        aria-pressed={replaced}
        onClick={() => onChange(!replaced)}
        className={`min-h-touch rounded-pill px-4 text-sm ${replaced ? 'bg-accent font-semibold text-on-accent' : 'bg-card-raised'}`}
      >
        {t('oldDate.gone')}
      </button>
    </div>
  )
}
