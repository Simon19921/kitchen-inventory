import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { HouseholdCard } from '../components/HouseholdCard'
import { ShareAppCard } from '../components/ShareAppCard'
import { Button, Card } from '../components/ui'
import { useServices } from '../services/ServicesContext'
import { useSignedInSession } from '../state/session'
import { SUPPORTED_LANGUAGES, type Language } from '../i18n'

const LABEL: Record<Language, 'language.en' | 'language.fr'> = { en: 'language.en', 'fr-CA': 'language.fr' }

export function MorePage() {
  const { t, i18n } = useTranslation()
  const { auth } = useServices()
  const session = useSignedInSession()
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('pages.more')} />

      <HouseholdCard />

      <ShareAppCard />

      <Card>
        <h2 className="mb-3 font-semibold" id="lang-label">
          {t('language.label')}
        </h2>
        <div role="radiogroup" aria-labelledby="lang-label" className="flex flex-wrap gap-2">
          {SUPPORTED_LANGUAGES.map((lng) => {
            const active = i18n.resolvedLanguage === lng
            return (
              <button
                key={lng}
                type="button"
                role="radio"
                aria-checked={active}
                lang={lng}
                onClick={() => void i18n.changeLanguage(lng)}
                className={`min-h-touch rounded-pill px-5 font-medium ${
                  active ? 'bg-accent text-on-accent' : 'bg-card-raised text-text'
                }`}
              >
                {t(LABEL[lng])}
              </button>
            )
          })}
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">{t('account.title')}</h2>
        <p className="break-all text-muted">{t('account.signedInAs', { email: session.email })}</p>
        <Button variant="secondary" onClick={() => void auth.signOut()}>
          {t('account.signOut')}
        </Button>
      </Card>

      <p className="text-center text-sm text-muted">{t('version', { version: __APP_VERSION__ })}</p>
    </div>
  )
}
