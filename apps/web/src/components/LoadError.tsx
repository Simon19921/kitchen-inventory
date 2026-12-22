import { useTranslation } from 'react-i18next'
import { ServiceError } from '../services/types'
import { Button } from './ui'

/** Something that could not be loaded, and nothing kept on the phone to show: say why, offer to try again. */
export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-card border border-warn p-4">
      <p>{t(`errors.${error instanceof ServiceError ? error.code : 'unknown'}`)}</p>
      <Button variant="secondary" onClick={onRetry}>
        {t('common.retry')}
      </Button>
    </div>
  )
}
