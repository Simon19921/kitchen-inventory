import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { ServiceError } from '../services/types'

/** Explains an AI failure and always offers manual entry (Spec section 6). */
export function AIErrorMessage({ error }: { error: ServiceError }) {
  const { t } = useTranslation()
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-card border border-warn p-4">
      <p>{t(`errors.${error.code}`)}</p>
      <Link to="/inventory/new" className="font-semibold text-accent">
        {t('scan.addByHand')}
      </Link>
    </div>
  )
}
