import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { HouseholdCard } from '../components/HouseholdCard'
import { HouseholdsCard } from '../components/HouseholdsCard'
import { ShareAppCard } from '../components/ShareAppCard'
import { ColorCard } from '../components/ColorCard'
import { AlertSettings } from '../components/ExpiryAlerts'
import { AccountCard } from '../components/AccountCard'
import { HiddenRecipesCard, RecipeSitesCard } from '../components/RecipeSettings'
import { StoresCard } from '../components/StoreSettings'
import { PrivacyCards } from '../components/PrivacySettings'
import { Button, Card, Segmented, TextField } from '../components/ui'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type Units } from '../services/types'
import { useCan, useHousehold, useMyHousehold, useMyProfile } from '../state/household'
import { useOnline } from '../lib/online'
import { SUPPORTED_LANGUAGES, type Language } from '../i18n'

const LABEL: Record<Language, 'language.en' | 'language.fr'> = { en: 'language.en', 'fr-CA': 'language.fr' }

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  )
}

/** The More tab: settings, household, sharing and account (Spec section 11). */
export function MorePage() {
  const { t } = useTranslation()
  const online = useOnline()
  const { manage } = useCan()
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('pages.settings')} />

      {!online && (
        <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t('settings.offline')}
        </p>
      )}

      <Section title={t('settings.household')}>
        <HouseholdCard />
        <HouseholdsCard />
      </Section>

      <Section title={t('settings.preferences')}>
        <LanguageCard />
        <ColorCard />
        <UnitsCard />
        <DietaryCard />
        <FoodLanguageCard />
      </Section>

      <Section title={t('pages.recipes')}>
        <RecipeSitesCard />
        <HiddenRecipesCard />
      </Section>

      <Section title={t('pages.prices')}>
        <StoresCard />
      </Section>

      <AlertSettings />

      {manage && <ShareAppCard />}

      <Section title={t('privacy.title')}>
        <PrivacyCards />
      </Section>

      <Section title={t('account.title')}>
        <AccountCard />
      </Section>

      <p className="text-center text-sm text-muted">{t('version', { version: __APP_VERSION__ })}</p>
    </div>
  )
}

function LanguageCard() {
  const { t, i18n } = useTranslation()
  const { profiles } = useServices()
  const { patch } = useHousehold()
  const current = (SUPPORTED_LANGUAGES as readonly string[]).includes(i18n.resolvedLanguage ?? '') ? (i18n.resolvedLanguage as Language) : 'en'
  async function choose(lng: Language) {
    await i18n.changeLanguage(lng)
    // Also saved on the profile (used later for notifications). The phone's choice wins.
    profiles
      .update({ preferredLanguage: lng })
      .then(() => patch({ profile: { preferredLanguage: lng } }))
      .catch(() => undefined)
  }
  return (
    <Card className="flex flex-col gap-3">
      <h3 className="font-semibold">{t('language.label')}</h3>
      <Segmented
        label={t('language.label')}
        value={current}
        onChange={(l) => void choose(l)}
        options={SUPPORTED_LANGUAGES.map((l) => ({ value: l, label: t(LABEL[l]), lang: l }))}
      />
    </Card>
  )
}

function UnitsCard() {
  const { t } = useTranslation()
  const { profiles } = useServices()
  const { patch } = useHousehold()
  const profile = useMyProfile()
  const online = useOnline()
  const [error, setError] = useState<string | null>(null)
  async function choose(units: Units) {
    setError(null)
    try {
      await profiles.update({ units })
      patch({ profile: { units } })
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    }
  }
  return (
    <Card className="flex flex-col gap-3">
      <h3 className="font-semibold">{t('settings.units')}</h3>
      <Segmented
        label={t('settings.units')}
        value={profile?.units ?? 'metric'}
        onChange={(u) => void choose(u)}
        disabled={!online || !profile}
        options={[
          { value: 'metric', label: t('settings.metric') },
          { value: 'imperial', label: t('settings.imperial') },
        ]}
      />
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </Card>
  )
}

/** The household's language for the food names the AI writes (shared, saved at once). */
function FoodLanguageCard() {
  const { manage } = useCan()
  const { t } = useTranslation()
  const { households } = useServices()
  const { household } = useMyHousehold()
  const { patch } = useHousehold()
  const online = useOnline()
  const [error, setError] = useState<string | null>(null)
  async function choose(language: Language) {
    setError(null)
    try {
      const updated = await households.update(household.id, { language })
      patch({ data: { household: updated } })
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    }
  }
  return (
    <Card className="flex flex-col gap-3">
      <h3 className="font-semibold">{t('settings.foodLanguage')}</h3>
      <Segmented
        label={t('settings.foodLanguage')}
        value={household.language}
        onChange={(l) => void choose(l)}
        disabled={!online || !manage}
        options={SUPPORTED_LANGUAGES.map((l) => ({ value: l, label: t(LABEL[l]), lang: l }))}
      />
      <p className="text-sm text-muted">{t('settings.foodLanguageHint')}</p>
      {!manage && <p className="text-sm text-muted">{t('roles.managersOnly')}</p>}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </Card>
  )
}

function DietaryCard() {
  const { manage } = useCan()
  const { t } = useTranslation()
  const { households } = useServices()
  const { household } = useMyHousehold()
  const { patch } = useHousehold()
  const online = useOnline()
  const [value, setValue] = useState(household.dietaryPreference ?? '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const changed = value.trim() !== (household.dietaryPreference ?? '')
  async function save() {
    setBusy(true)
    setMessage(null)
    try {
      const updated = await households.update(household.id, { dietaryPreference: value })
      patch({ data: { household: updated } })
      setMessage({ ok: true, text: t('settings.saved') })
    } catch (e) {
      setMessage({ ok: false, text: t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <TextField
          label={t('settings.dietary')}
          value={value}
          maxLength={200}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t('settings.dietaryPlaceholder')}
          hint={t(manage ? 'settings.dietaryHint' : 'roles.managersOnly')}
          disabled={!manage}
        />
        {manage && (
          <Button type="submit" variant="secondary" busy={busy} disabled={!changed || !online}>
            {t('settings.saveDietary')}
          </Button>
        )}
        {message && (
          <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-ok' : 'text-warn'}`}>
            {message.text}
          </p>
        )}
      </form>
    </Card>
  )
}
