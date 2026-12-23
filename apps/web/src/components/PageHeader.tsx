import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeftIcon } from './icons'

/**
 * A page title, with a back arrow when `back` is set. `backTo` names the page the arrow returns
 * to when this page was opened from a link elsewhere (otherwise the arrow goes back one step).
 */
export function PageHeader({ title, back = false, backTo, action }: { title: string; back?: boolean; backTo?: string; action?: ReactNode }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const fromParent = (location.state as { fromParent?: boolean } | null)?.fromParent === true
  const goBack = () => (backTo && !fromParent ? navigate(backTo, { replace: true }) : navigate(-1))
  return (
    <header className="mb-4 flex min-h-touch flex-wrap items-center gap-2">
      {(back || backTo) && (
        <button
          type="button"
          onClick={goBack}
          aria-label={t('pages.back')}
          className="-ml-2 flex size-touch items-center justify-center rounded-pill text-accent"
        >
          <ArrowLeftIcon />
        </button>
      )}
      {/* In large text the action goes under the title when its longest word leaves no room. */}
      <h1 className="max-w-full min-w-min flex-1 text-xl font-bold">{title}</h1>
      {action && <div className="ml-auto flex items-center">{action}</div>}
    </header>
  )
}
