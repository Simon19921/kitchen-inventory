import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeftIcon } from './icons'

export function PageHeader({ title, back = false }: { title: string; back?: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <header className="mb-4 flex min-h-touch items-center gap-2">
      {back && (
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label={t('pages.back')}
          className="-ml-2 flex size-touch items-center justify-center rounded-pill text-accent"
        >
          <ArrowLeftIcon />
        </button>
      )}
      <h1 className="text-xl font-bold">{title}</h1>
    </header>
  )
}
