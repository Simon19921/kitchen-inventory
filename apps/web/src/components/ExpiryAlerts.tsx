import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useOnline } from '../lib/online'
import { inAndroidApp } from '../lib/install'
import { androidAlerts } from '../lib/androidAlerts'
import { deviceTimeZone } from '../lib/push'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type ProfilePatch } from '../services/types'
import { useCan, useHousehold, useMyProfile } from '../state/household'
import { AlertSetupError, usePushAlerts, type AlertsStatus } from '../state/pushAlerts'
import type { TFunction } from 'i18next'
import { useInventory } from '../state/inventory'
import { EAT_TIMES, formatTime } from '../lib/eaten'
import { BellIcon, CloseIcon } from './icons'
import { Button, Card, SelectField, Spinner } from './ui'

const PROMPT_DISMISSED = 'alertPromptDismissed'
const DAYS_BEFORE = [0, 1, 2, 3, 5, 7]

/** Every half hour from 05:00 to 21:00 (the database allows 05:00–21:00). */
const TIMES = Array.from({ length: 33 }, (_, i) => {
  const minutes = 5 * 60 + i * 30
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
})


type Message = { ok: boolean; text: string; detail?: string } | null

function Note({ message }: { message: Message }) {
  const { t } = useTranslation()
  if (!message) return null
  return (
    <div role={message.ok ? 'status' : 'alert'} className="flex flex-col gap-1 text-sm">
      <p className={message.ok ? 'text-ok' : 'text-warn'}>{message.text}</p>
      {message.detail && <p className="break-words text-muted">{t('alerts.details', { detail: message.detail })}</p>}
    </div>
  )
}

/** A short technical note (error code and message), so the owner can report what failed. */
function detailOf(e: unknown): string {
  const inner = e instanceof AlertSetupError ? e.original : e
  const text =
    inner instanceof ServiceError
      ? inner.message && inner.message !== inner.code
        ? `${inner.code}: ${inner.message}`
        : inner.code
      : inner instanceof Error
        ? `${inner.name}: ${inner.message}`
        : String(inner)
  return text.slice(0, 160)
}

/**
 * Why turning alerts on (or a test) failed. "No connection" only when the phone is offline: a
 * server that fails can look like a lost connection to the browser.
 */
function explain(e: unknown, t: TFunction, kind: 'on' | 'test'): Message {
  const inner = e instanceof AlertSetupError ? e.original : e
  const code = inner instanceof ServiceError ? inner.code : null
  if (!navigator.onLine) return { ok: false, text: t('errors.network') }
  if (code === 'no_subscription') return { ok: false, text: t('alerts.testGone') }
  if (code === 'invalid_endpoint') return { ok: false, text: t('alerts.unsupported') }
  if (e instanceof AlertSetupError && e.step === 'phone') return { ok: false, text: t('alerts.failedPhone'), detail: detailOf(e) }
  return { ok: false, text: t(kind === 'test' ? 'alerts.testFailed' : 'alerts.failedServer'), detail: detailOf(e) }
}

/** Settings → Expiry alerts: on/off for this phone, the morning time, days before, and a test. */
/** Expiry alerts settings, on the Expiry alerts page (its title is the page's). */
export function AlertSettings() {
  const { t } = useTranslation()
  const alerts = usePushAlerts()
  const online = useOnline()
  const [busy, setBusy] = useState<'on' | 'off' | 'test' | null>(null)
  const [message, setMessage] = useState<Message>(null)

  async function run(kind: 'on' | 'off' | 'test') {
    setBusy(kind)
    setMessage(null)
    try {
      if (kind === 'on') {
        const result = await alerts.turnOn()
        if (result === 'unanswered') setMessage({ ok: false, text: t('alerts.unanswered') })
      } else if (kind === 'off') {
        await alerts.turnOff()
      } else {
        const r = await alerts.sendTest()
        setMessage(r.sent > 0 ? { ok: true, text: t('alerts.testSent') } : { ok: false, text: t(r.gone > 0 ? 'alerts.testGone' : 'alerts.testFailed') })
      }
    } catch (e) {
      setMessage(explain(e, t, kind === 'test' ? 'test' : 'on'))
      if (e instanceof ServiceError && e.code === 'no_subscription') void alerts.refresh()
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-label={t('alerts.title')}>
      <Card className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <BellIcon className="text-accent" />
          {t('alerts.onThisPhone')}
        </h2>
        <StatusText status={alerts.status} />
        {alerts.status === 'on' && androidAlerts() && <p className="text-sm text-muted">{t('alerts.androidNote')}</p>}
        {alerts.status === 'off' && (
          <Button busy={busy === 'on'} disabled={!online || busy !== null} onClick={() => void run('on')}>
            {t('alerts.turnOn')}
          </Button>
        )}
        {alerts.status === 'on' && (
          <>
            <Button variant="secondary" busy={busy === 'test'} disabled={!online || busy !== null} onClick={() => void run('test')}>
              {t('alerts.test')}
            </Button>
            <Button variant="ghost" busy={busy === 'off'} disabled={busy !== null} onClick={() => void run('off')}>
              {t('alerts.turnOff')}
            </Button>
          </>
        )}
        <Note message={message} />
      </Card>
      {alerts.status === 'on' && <AlertTiming />}
      {alerts.status === 'on' && <EveningSetting />}
    </section>
  )
}

function StatusText({ status }: { status: AlertsStatus }) {
  const { t } = useTranslation()
  switch (status) {
    case 'loading':
      return <Spinner className="size-5 text-accent" />
    case 'on':
      return <p className="text-muted">{t('alerts.statusOn')}</p>
    case 'off':
      return <p className="text-muted">{t('alerts.statusOff')}</p>
    case 'blocked':
      return (
        <>
          <p className="font-medium text-warn">{t('alerts.blocked')}</p>
          <p className="text-muted">{t('alerts.blockedHowTo')}</p>
        </>
      )
    case 'ios_needs_install':
      return <p className="text-muted">{t('alerts.iosInstall')}</p>
    case 'unsupported':
      return <p className="text-muted">{t(inAndroidApp() ? 'alerts.androidApp' : 'alerts.unsupported')}</p>
  }
}

/** The morning time and how many days ahead (saved on the profile, for all the person's phones). */
function AlertTiming() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { profiles } = useServices()
  const { patch } = useHousehold()
  const profile = useMyProfile()
  const online = useOnline()
  const [message, setMessage] = useState<Message>(null)
  if (!profile) return null

  async function save(change: ProfilePatch) {
    setMessage(null)
    try {
      await profiles.update(change)
      patch({ profile: change })
      setMessage({ ok: true, text: t('settings.saved') })
    } catch {
      setMessage({ ok: false, text: t('alerts.saveFailed') })
    }
  }
  const days = DAYS_BEFORE.includes(profile.notifyDaysBefore) ? DAYS_BEFORE : [...DAYS_BEFORE, profile.notifyDaysBefore].sort((a, b) => a - b)
  const times = TIMES.includes(profile.notifyTime) ? TIMES : [...TIMES, profile.notifyTime].sort()

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <SelectField
          label={t('alerts.time')}
          value={profile.notifyTime}
          disabled={!online}
          aria-describedby="alerts-time-hint"
          onChange={(e) => void save({ notifyTime: e.target.value })}
          options={times.map((v) => ({ value: v, label: formatTime(v, locale) }))}
        />
        <p id="alerts-time-hint" className="text-sm text-muted">
          {t('alerts.timeHint', { zone: (deviceTimeZone() ?? profile.timeZone).replace(/_/g, ' ') })}
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <SelectField
          label={t('alerts.daysBefore')}
          value={String(profile.notifyDaysBefore)}
          disabled={!online}
          aria-describedby="alerts-days-hint"
          onChange={(e) => void save({ notifyDaysBefore: Number(e.target.value) })}
          options={days.map((d) => ({ value: String(d), label: d === 0 ? t('alerts.sameDay') : t('alerts.daysBefore', { count: d }) }))}
        />
        <p id="alerts-days-hint" className="text-sm text-muted">
          {t('alerts.daysBeforeHint')}
        </p>
      </div>
      <Note message={message} />
    </Card>
  )
}

/** The evening notifications (owner requests 2026-12-19 and 2026-12-23): "anything eaten from
 *  the inventory?" and what to take out of the freezer for tomorrow, each on or off, at one time. */
function EveningSetting() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { profiles } = useServices()
  const { patch } = useHousehold()
  const profile = useMyProfile()
  const online = useOnline()
  const [message, setMessage] = useState<Message>(null)
  // A box ticks at once; it goes back if the change can't be saved.
  const [ticked, setTicked] = useState<Pick<ProfilePatch, 'eatReminder' | 'thawReminder'>>({})
  const { editInventory } = useCan()
  if (!profile) return null
  const eat = ticked.eatReminder ?? profile.eatReminder
  // A profile kept on the phone from before has no thaw setting: off.
  const thaw = ticked.thawReminder ?? profile.thawReminder === true
  // "Recipes and list" can't note what was eaten: not offered, but one already on can be turned off.
  const offerEat = editInventory || profile.eatReminder

  async function save(change: ProfilePatch) {
    setMessage(null)
    setTicked((now) => ({ ...now, ...change }))
    try {
      await profiles.update(change)
      patch({ profile: change })
      setMessage({ ok: true, text: t('settings.saved') })
    } catch {
      setMessage({ ok: false, text: t('alerts.saveFailed') })
    } finally {
      setTicked((now) => Object.fromEntries(Object.entries(now).filter(([key]) => !(key in change))))
    }
  }
  const times = EAT_TIMES.includes(profile.eatReminderTime) ? EAT_TIMES : [...EAT_TIMES, profile.eatReminderTime].sort()
  const box = (checked: boolean, change: (on: boolean) => ProfilePatch, label: string, hint: string, id: string) => (
    <>
      <label className="flex min-h-touch items-center gap-3">
        <input
          type="checkbox"
          checked={checked}
          disabled={!online}
          aria-describedby={id}
          onChange={(e) => void save(change(e.target.checked))}
          className="size-6 shrink-0 accent-[var(--color-accent)]"
        />
        <span>{label}</span>
      </label>
      <p id={id} className="text-sm text-muted">
        {hint}
      </p>
    </>
  )

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('eaten.setting')}</h2>
      {offerEat && box(eat, (on) => ({ eatReminder: on }), t('eaten.settingLabel'), t('eaten.settingHint'), 'eat-reminder-hint')}
      {box(thaw, (on) => ({ thawReminder: on }), t('eaten.thawLabel'), t('eaten.thawHint'), 'thaw-reminder-hint')}
      {((offerEat && eat) || thaw) && (
        <SelectField
          label={t('eaten.time')}
          value={profile.eatReminderTime}
          disabled={!online}
          onChange={(e) => void save({ eatReminderTime: e.target.value })}
          options={times.map((v) => ({ value: v, label: formatTime(v, locale) }))}
        />
      )}
      <Note message={message} />
    </Card>
  )
}

/**
 * The permission question at a sensible moment (Spec M4): on the Inventory once there is food
 * with a date, until the person answers or says "Not now" on this phone.
 */
export function AlertPrompt() {
  const { t } = useTranslation()
  const alerts = usePushAlerts()
  const { items } = useInventory()
  const online = useOnline()
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(PROMPT_DISMISSED) === '1')
  const [justTurnedOn, setJustTurnedOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message>(null)

  if (justTurnedOn) {
    return (
      <p role="status" className="rounded-card border border-ok px-4 py-3 text-sm">
        {t('alerts.promptOn')}
      </p>
    )
  }
  const hasDates = (items ?? []).some((i) => i.expiresOn)
  if (dismissed || alerts.status !== 'off' || !hasDates) return null

  function notNow() {
    localStorage.setItem(PROMPT_DISMISSED, '1')
    setDismissed(true)
  }
  async function turnOn() {
    setBusy(true)
    setMessage(null)
    try {
      const result = await alerts.turnOn()
      if (result === 'on') setJustTurnedOn(true)
      else if (result === 'blocked') notNow()
      else setMessage({ ok: false, text: t('alerts.unanswered') })
    } catch (e) {
      setMessage(explain(e, t, 'on'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-card border border-accent/40 bg-card py-2 pr-1 pl-4" aria-labelledby="alert-prompt-title">
      <BellIcon className="shrink-0 text-accent" />
      <h2 id="alert-prompt-title" className="min-w-0 flex-[1_1_7rem] text-sm font-semibold">
        {t('alerts.promptTitle')}
      </h2>
      <div className="ml-auto flex items-center">
        <Button variant="secondary" busy={busy} disabled={!online} onClick={() => void turnOn()}>
          {t('alerts.promptTurnOn')}
        </Button>
        <button type="button" aria-label={t('alerts.notNow')} disabled={busy} onClick={notNow} className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted disabled:opacity-50">
          <CloseIcon width={20} height={20} />
        </button>
      </div>
      {message && (
        <div className="w-full">
          <Note message={message} />
        </div>
      )}
    </section>
  )
}
