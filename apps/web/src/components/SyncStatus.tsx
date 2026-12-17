import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { CloudOffIcon, RefreshIcon } from './icons'

function subscribe(cb: () => void) {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}

export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true)
}

/**
 * Reflects the real connection state. Until sync exists (M1/M2) there is no
 * "last synchronized" time to show, so it says so instead of inventing one.
 */
export function SyncStatus() {
  const { t } = useTranslation()
  const online = useOnline()
  return (
    <section className="flex items-center gap-3 rounded-card bg-card p-4" aria-live="polite">
      <CloudOffIcon className={online ? 'text-muted' : 'text-warn'} />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{online ? t('sync.notSynced') : t('sync.offline')}</p>
        <p className="text-sm text-muted">{online ? t('sync.onlineHint') : t('sync.offlineHint')}</p>
      </div>
      <button
        type="button"
        disabled
        aria-label={t('sync.refresh')}
        className="flex size-touch items-center justify-center rounded-pill text-accent disabled:opacity-40"
      >
        <RefreshIcon />
      </button>
    </section>
  )
}
