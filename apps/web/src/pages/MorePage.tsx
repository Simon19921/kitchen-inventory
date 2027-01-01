import { useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { formatTime } from '../lib/eaten'
import { PageHeader } from '../components/PageHeader'
import { HouseholdCard, LeaveHousehold } from '../components/HouseholdCard'
import { HouseholdsCard } from '../components/HouseholdsCard'
import { ShareAppCard } from '../components/ShareAppCard'
import { ColorCard } from '../components/ColorCard'
import { AlertSettings } from '../components/ExpiryAlerts'
import { AccountCard } from '../components/AccountCard'
import { DislikedFoodsCard, HiddenRecipesCard, RecipeSitesCard } from '../components/RecipeSettings'
import { StoresCard } from '../components/StoreSettings'
import { PrivacyCards } from '../components/PrivacySettings'
import { HelpCards } from '../components/HelpCards'
import { TranslateNames } from '../components/TranslateNames'
import { TimeAwaySettings, useTimeAwaySummary } from '../components/TimeAway'
import { Button, Card, Segmented, SelectField, TextField } from '../components/ui'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type Units } from '../services/types'
import { useCan, useHousehold, useMyHousehold, useMyProfile } from '../state/household'
import { useSignedInSession } from '../state/session'
import { useStores } from '../state/stores'
import { saveTemperature, useTemperature } from '../state/temperature'
import { usePushAlerts } from '../state/pushAlerts'
import { ACCENTS, savedAccent } from '../lib/theme'
import { BellIcon, CalendarIcon, CartIcon, ChefHatIcon, ChevronRightIcon, GlobeIcon, HelpIcon, HomeIcon, ShieldIcon, UserIcon } from '../components/icons'
import { useOnline } from '../lib/online'
import { ensureLanguage, SUPPORTED_LANGUAGES, type Language } from '../i18n'

const LABEL: Record<Language, 'language.en' | 'language.fr'> = { en: 'language.en', 'fr-CA': 'language.fr' }

/** The settings sections, in the order of the menu (docs/PLANS-M10.md section 6c). */
const SECTIONS = ['household', 'food', 'stores', 'look', 'alerts', 'away', 'help', 'privacy', 'account'] as const
type SectionId = (typeof SECTIONS)[number]
const TITLE: Record<SectionId, string> = {
  household: 'settings.household',
  food: 'more.food',
  stores: 'stores.title',
  look: 'more.look',
  alerts: 'alerts.title',
  away: 'away.title',
  help: 'help.title',
  privacy: 'privacy.title',
  account: 'account.title',
}
const ICON: Record<SectionId, (p: { className?: string }) => ReactNode> = {
  household: HomeIcon,
  food: ChefHatIcon,
  stores: CartIcon,
  look: GlobeIcon,
  alerts: BellIcon,
  away: CalendarIcon,
  help: HelpIcon,
  privacy: ShieldIcon,
  account: UserIcon,
}
const GROUPS: { label: string; rows: SectionId[] }[] = [
  { label: 'more.shared', rows: ['household', 'food', 'stores'] },
  { label: 'more.yours', rows: ['look', 'alerts', 'away'] },
  { label: 'more.account', rows: ['help', 'privacy', 'account'] },
]

function OfflineNotice() {
  const { t } = useTranslation()
  const online = useOnline()
  if (online) return null
  return (
    <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
      {t('settings.offline')}
    </p>
  )
}

/** What each row shows as set now, so most questions are answered from the menu. */
function useSummaries(): Partial<Record<SectionId, string>> {
  const { t, i18n } = useTranslation()
  const { household, members } = useMyHousehold()
  const profile = useMyProfile()
  const session = useSignedInSession()
  const { stores } = useStores(household.id)
  const alerts = usePushAlerts()
  const accent = savedAccent()
  const away = useTimeAwaySummary()
  const temperature = useTemperature()
  const preset = ACCENTS.find((a) => a.hex === accent)
  const language = (l: string) => t(LABEL[(SUPPORTED_LANGUAGES as readonly string[]).includes(l) ? (l as Language) : 'fr-CA'])
  return {
    household: [household.name, t('household.memberCount', { count: members.length })].join(' · '),
    food: [
      t('more.foodNames', { language: language(household.language) }),
      household.dietaryPreference,
      household.defaultServings ? t('recipe.servings', { count: household.defaultServings }) : null,
    ]
      .filter(Boolean)
      .join(' · '),
    stores: stores === null ? undefined : stores.length ? t('more.storeCount', { count: stores.length }) : t('more.noStores'),
    look: [language(i18n.language), preset ? t(`theme.${preset.id}`) : t('more.ownColor'), t(profile?.units === 'imperial' ? 'more.imperial' : 'more.metric'), t(temperature === 'f' ? 'more.fahrenheit' : 'more.celsius')].join(' · '),
    alerts:
      alerts.status === 'on'
        ? [
            t('more.alertsOn'),
            profile ? t('more.morningAt', { time: formatTime(profile.notifyTime, i18n.language) }) : null,
            profile?.eatReminder || profile?.thawReminder ? t('more.eveningAt', { time: formatTime(profile.eatReminderTime, i18n.language) }) : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : alerts.status === 'off'
          ? t('more.alertsOff')
          : undefined,
    away,
    account: session.anonymous || !session.email ? t('more.guest') : session.email,
  }
}

/** The More tab: a short menu of settings sections (Spec section 11; owner request 2026-12-18). */
export function MorePage() {
  const { t } = useTranslation()
  const summaries = useSummaries()
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('pages.settings')} />
      <OfflineNotice />
      {GROUPS.map((g) => (
        <nav key={g.label} aria-label={t(g.label)} className="flex flex-col gap-2">
          <h2 className="px-1 text-sm font-semibold text-muted">{t(g.label)}</h2>
          <ul className="overflow-hidden rounded-card bg-card">
            {g.rows.map((id, i) => {
              const Icon = ICON[id]
              return (
                <li key={id} className={i > 0 ? 'border-t border-border' : undefined}>
                  <Link to={`/more/${id}`} state={{ fromParent: true }} className="flex min-h-touch items-center gap-4 px-4 py-3">
                    <Icon className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{t(TITLE[id])}</span>{' '}
                      {summaries[id] && <span className="block text-sm break-words text-muted">{summaries[id]}</span>}
                    </span>
                    <ChevronRightIcon width={20} height={20} className="shrink-0 text-muted" />
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      ))}
      <p className="text-center text-sm text-muted">{t('version', { version: __APP_VERSION__ })}</p>
    </div>
  )
}

/** One settings section on its own page; the back arrow returns to the menu. */
export function SettingsSectionPage() {
  const { t } = useTranslation()
  const { section } = useParams()
  const { manage } = useCan()
  if (!SECTIONS.includes(section as SectionId)) return <Navigate to="/more" replace />
  const id = section as SectionId
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t(TITLE[id])} backTo="/more" />
      <OfflineNotice />
      {id === 'household' && (
        <>
          <HouseholdCard />
          <HouseholdsCard />
          {manage && <ShareAppCard />}
          <LeaveHousehold />
        </>
      )}
      {id === 'food' && (
        <>
          <FoodLanguageCard />
          <DietaryCard />
          <DislikedFoodsCard />
          <ServingsCard />
          <RecipeSitesCard />
          <HiddenRecipesCard />
        </>
      )}
      {id === 'stores' && <StoresCard />}
      {id === 'look' && (
        <>
          <LanguageCard />
          <ColorCard />
          <UnitsCard />
          <TemperatureCard />
        </>
      )}
      {id === 'alerts' && <AlertSettings />}
      {id === 'away' && <TimeAwaySettings />}
      {id === 'help' && <HelpCards />}
      {id === 'privacy' && <PrivacyCards />}
      {id === 'account' && <AccountCard />}
    </div>
  )
}

function LanguageCard() {
  const { t, i18n } = useTranslation()
  const { profiles } = useServices()
  const { patch } = useHousehold()
  const current = (SUPPORTED_LANGUAGES as readonly string[]).includes(i18n.resolvedLanguage ?? '') ? (i18n.resolvedLanguage as Language) : 'en'
  const [failed, setFailed] = useState(false)
  async function choose(lng: Language) {
    const here = await ensureLanguage(lng)
    setFailed(!here)
    if (!here) return
    await i18n.changeLanguage(lng)
    // Also saved on the profile (used later for notifications). The phone's choice wins.
    profiles
      .update({ preferredLanguage: lng })
      .then(() => patch({ profile: { preferredLanguage: lng } }))
      .catch(() => undefined)
  }
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('language.label')}</h2>
      <Segmented
        label={t('language.label')}
        value={current}
        onChange={(l) => void choose(l)}
        options={SUPPORTED_LANGUAGES.map((l) => ({ value: l, label: t(LABEL[l]), lang: l }))}
      />
      {failed && (
        <p role="alert" className="text-sm text-warn">
          {t('errors.network')}
        </p>
      )}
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
      <h2 className="font-semibold">{t('settings.units')}</h2>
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

/** °C or °F for cooking (owner request 2027-01-01): kept on this phone, so it works offline too.
 *  Until chosen, it follows the units above. */
function TemperatureCard() {
  const { t } = useTranslation()
  const temperature = useTemperature()
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('settings.temperature')}</h2>
      <Segmented
        label={t('settings.temperature')}
        value={temperature}
        onChange={saveTemperature}
        options={[
          { value: 'c', label: t('settings.celsius') },
          { value: 'f', label: t('settings.fahrenheit') },
        ]}
      />
      <p className="text-sm text-muted">{t('settings.temperatureHint')}</p>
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
  /** After a change: offer to translate the names already saved (owner answer of 2026-12-18). */
  const [offer, setOffer] = useState(false)
  async function choose(language: Language) {
    setError(null)
    setOffer(false)
    try {
      const updated = await households.update(household.id, { language })
      patch({ data: { household: updated } })
      setOffer(updated.language !== household.language)
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    }
  }
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('settings.foodLanguage')}</h2>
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
      {offer && online && (
        <TranslateNames key={household.language} householdId={household.id} language={household.language} onClose={() => setOffer(false)} />
      )}
    </Card>
  )
}

/** Portions the recipes open at (owner request 2026-12-19); shared, saved at once. */
const SERVINGS_CHOICES = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12]

function ServingsCard() {
  const { manage } = useCan()
  const { t } = useTranslation()
  const { households } = useServices()
  const { household } = useMyHousehold()
  const { patch } = useHousehold()
  const online = useOnline()
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  async function choose(value: string) {
    setError(null)
    setSaved(false)
    try {
      const updated = await households.update(household.id, { defaultServings: value ? Number(value) : null })
      patch({ data: { household: updated } })
      setSaved(true)
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    }
  }
  const current = household.defaultServings ?? null
  const choices = current && !SERVINGS_CHOICES.includes(current) ? [...SERVINGS_CHOICES, current].sort((a, b) => a - b) : SERVINGS_CHOICES
  return (
    <Card className="flex flex-col gap-3">
      <SelectField
        id="household-servings"
        label={t('settings.servings')}
        value={current ? String(current) : ''}
        onChange={(e) => void choose(e.target.value)}
        disabled={!online || !manage}
        options={[{ value: '', label: t('settings.servingsAsWritten') }, ...choices.map((n) => ({ value: String(n), label: t('recipe.servings', { count: n }) }))]}
      />
      <p className="text-sm text-muted">{t(manage ? 'settings.servingsHint' : 'roles.managersOnly')}</p>
      {saved && (
        <p role="status" className="text-sm text-ok">
          {t('settings.saved')}
        </p>
      )}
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
  // Until something is typed, follows the household: it may open from the phone's copy, a moment before the server's.
  const [typed, setTyped] = useState<string | null>(null)
  const value = typed ?? household.dietaryPreference ?? ''
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const changed = value.trim() !== (household.dietaryPreference ?? '')
  async function save() {
    setBusy(true)
    setMessage(null)
    try {
      const updated = await households.update(household.id, { dietaryPreference: value })
      patch({ data: { household: updated } })
      setTyped(null)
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
          onChange={(e) => setTyped(e.target.value)}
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
