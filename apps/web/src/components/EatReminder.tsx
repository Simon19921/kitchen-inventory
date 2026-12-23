import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { EAT_OFFERED, eatLineDue, formatTime, readEatSeen } from '../lib/eaten'
import { useOnline } from '../lib/online'
import { useServices } from '../services/ServicesContext'
import { useCan, useHousehold, useMyProfile } from '../state/household'
import { usePushAlerts } from '../state/pushAlerts'
import { ChevronRightIcon, ListIcon } from './icons'
import { Button } from './ui'

/** Home: after the reminder time, until the screen is opened that day (the evening reminder is on). */
export function EatLine() {
  const { t } = useTranslation()
  const profile = useMyProfile()
  if (!eatLineDue(profile, readEatSeen())) return null
  return (
    <Link to="/eaten" className="flex min-h-touch items-center gap-3 rounded-card bg-card px-4 py-3 active:bg-card-raised">
      <ListIcon className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1">{t('eaten.line')}</span>
      <span className="flex shrink-0 items-center gap-1 font-semibold text-accent">
        {t('eaten.lineAction')}
        <ChevronRightIcon width={18} height={18} />
      </span>
    </Link>
  )
}

const offered = () => {
  try {
    return localStorage.getItem(EAT_OFFERED) === '1'
  } catch {
    return true
  }
}

/**
 * After "I made it": offers the evening reminder once on this phone, when its alerts are on and
 * the reminder is off (it is off by default).
 */
export function EatOffer() {
  const { t, i18n } = useTranslation()
  const { profiles } = useServices()
  const { patch } = useHousehold()
  const profile = useMyProfile()
  const alerts = usePushAlerts()
  const online = useOnline()
  const { editInventory } = useCan()
  // Decided once: the offer stays while the panel is open, and never comes back.
  const [show] = useState(() => !offered())
  const [state, setState] = useState<'ask' | 'on' | 'no' | 'failed'>('ask')
  const [busy, setBusy] = useState(false)
  const shown = show && editInventory && alerts.status === 'on' && profile !== null && (!profile.eatReminder || state === 'on')

  useEffect(() => {
    if (!shown) return
    try {
      localStorage.setItem(EAT_OFFERED, '1')
    } catch {
      // Private mode: it may be offered again.
    }
  }, [shown])

  if (!shown || state === 'no' || !profile) return null
  if (state === 'on') {
    return (
      <p role="status" className="text-sm">
        {t('eaten.offerDone', { time: formatTime(profile.eatReminderTime, i18n.resolvedLanguage ?? 'en') })}
      </p>
    )
  }

  async function turnOn() {
    setBusy(true)
    try {
      await profiles.update({ eatReminder: true })
      patch({ profile: { eatReminder: true } })
      setState('on')
    } catch {
      setState('failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-2">
      <p className="font-medium">{t('eaten.offer')}</p>
      {state === 'failed' && (
        <p role="alert" className="text-sm text-warn">
          {t('alerts.saveFailed')}
        </p>
      )}
      <Button variant="secondary" busy={busy} disabled={!online} onClick={() => void turnOn()}>
        {t('eaten.offerOn')}
      </Button>
      <Button variant="ghost" disabled={busy} onClick={() => setState('no')}>
        {t('eaten.offerNo')}
      </Button>
    </div>
  )
}
