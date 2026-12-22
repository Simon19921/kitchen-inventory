import { useTranslation } from 'react-i18next'
import { useInventory } from '../state/inventory'
import { formatWhen } from '../lib/when'
import { CheckCircleIcon, CloudOffIcon, RefreshIcon } from './icons'
import { Spinner } from './ui'

/** Real sync state of the household inventory: synced (live), syncing, offline or failed. */
export function SyncStatus() {
  const { t, i18n } = useTranslation()
  const { sync, lastSyncedAt, refresh } = useInventory()
  const when = lastSyncedAt ? formatWhen(lastSyncedAt, i18n.resolvedLanguage ?? 'en', t) : null

  const view = {
    synced: { icon: <CheckCircleIcon width={20} height={20} className="text-ok" />, title: t('sync.synced'), hint: null },
    syncing: { icon: <Spinner className="text-accent" />, title: t('sync.syncing'), hint: when && t('sync.lastSynced', { when }) },
    offline: {
      icon: <CloudOffIcon className="text-warn" />,
      title: t('sync.offline'),
      hint: when ? t('sync.offlineSince', { when }) : t('sync.offlineNoData'),
    },
    error: { icon: <CloudOffIcon className="text-warn" />, title: t('sync.failed'), hint: t('sync.failedHint') },
  }[sync]

  // All well: one quiet line. Updating, offline and failures keep the full card.
  const quiet = sync === 'synced'
  return (
    <section
      className={quiet ? 'flex min-h-touch items-center gap-2 pl-1' : 'flex items-center gap-3 rounded-card bg-card p-4'}
      aria-live="polite"
      aria-label={t('sync.label')}
    >
      <span className="flex size-6 shrink-0 items-center justify-center">{view.icon}</span>
      <div className="min-w-0 flex-1">
        {quiet ? (
          <p className="text-sm text-muted">{when ? t('sync.syncedAt', { when }) : view.title}</p>
        ) : (
          <>
            <p className="font-medium">{view.title}</p>
            {view.hint && <p className="text-sm text-muted">{view.hint}</p>}
          </>
        )}
      </div>
      <button
        type="button"
        onClick={() => void refresh()}
        disabled={sync === 'offline' || sync === 'syncing'}
        aria-label={t('sync.refresh')}
        className="flex size-touch shrink-0 items-center justify-center rounded-pill text-accent disabled:opacity-40"
      >
        <RefreshIcon />
      </button>
    </section>
  )
}
