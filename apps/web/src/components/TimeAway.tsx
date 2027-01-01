import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ExpiryLabel } from './ExpiryLabel'
import { FoodIcon } from './FoodIcon'
import { Button, Card, TextField } from './ui'
import { ChevronRightIcon } from './icons'
import { dayInSentence, dayLabel } from '../lib/week'
import { todayIso } from '../lib/inventory'
import {
  addDays,
  beforeLeaving,
  checkTimeAway,
  daysBetween,
  leavingSoon,
  MAX_DAYS_AWAY,
  MAX_TIMES_AWAY,
  readTimesAway,
  saveTimesAway,
  type TimeAway,
} from '../lib/timeAway'
import { ServiceError, type InventoryItem, type ItemPatch } from '../services/types'
import { useMyHousehold } from '../state/household'
import { useInventory } from '../state/inventory'

/** Shown with the food it would put on the Recipes page, as from an alert. */
const MAX_FOR_RECIPES = 10
const DAY_INPUT = /^\d{4}-\d{2}-\d{2}$/

function useTimesAway() {
  const { household } = useMyHousehold()
  const [times, setTimes] = useState(() => readTimesAway(household.id))
  const change = (next: TimeAway[]) => {
    saveTimesAway(household.id, next)
    setTimes(readTimesAway(household.id))
  }
  return { times, change }
}

/** What the More menu shows for Time away: the next one, or none planned. */
export function useTimeAwaySummary(): string {
  const { t, i18n } = useTranslation()
  const { times } = useTimesAway()
  const next = times[0]
  if (!next) return t('away.none')
  return t('away.summary', { day: dayLabel(next.leavesOn, i18n.language, true), count: daysBetween(next.leavesOn, next.backOn) })
}

/** More → Time away: plan the days away ahead of time, and remove them. Kept on this phone only. */
export function TimeAwaySettings() {
  const { t, i18n } = useTranslation()
  const { times, change } = useTimesAway()
  const today = todayIso()
  const [leavesOn, setLeavesOn] = useState(today)
  const [days, setDays] = useState('2')
  const [error, setError] = useState<string | null>(null)
  const count = Number(days)
  const backOn = DAY_INPUT.test(leavesOn) && Number.isInteger(count) && count >= 1 && count <= MAX_DAYS_AWAY ? addDays(leavesOn, count) : null
  const locale = i18n.language

  const add = () => {
    const time = { leavesOn, backOn: backOn ?? leavesOn }
    const why = checkTimeAway(time, times, todayIso())
    if (why) {
      setError(t(`away.error.${why}`, { max: why === 'days' ? MAX_DAYS_AWAY : MAX_TIMES_AWAY }))
      return
    }
    setError(null)
    change([...times, time])
  }

  return (
    <>
      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">{t('away.planTitle')}</h2>
        <p className="text-sm text-muted">{t('away.intro')}</p>
        <TextField
          label={t('away.leaves')}
          id="away-leaves"
          type="date"
          min={today}
          value={leavesOn}
          onChange={(e) => {
            setLeavesOn(e.target.value)
            setError(null)
          }}
        />
        <TextField
          label={t('away.days')}
          id="away-days"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_DAYS_AWAY}
          value={days}
          hint={backOn ? t('away.backOn', { day: dayInSentence(backOn, locale) }) : undefined}
          onChange={(e) => {
            setDays(e.target.value)
            setError(null)
          }}
        />
        <Button onClick={add}>{t('away.add')}</Button>
        {error && (
          <p role="alert" className="text-sm text-warn">
            {error}
          </p>
        )}
      </Card>
      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">{t('away.planned')}</h2>
        {times.length === 0 ? (
          <p className="text-sm text-muted">{t('away.none')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {times.map((time) => {
              const range = { from: dayLabel(time.leavesOn, locale, true), to: dayLabel(time.backOn, locale, true), count: daysBetween(time.leavesOn, time.backOn) }
              return (
                <li key={`${time.leavesOn}:${time.backOn}`} className="flex items-center gap-3 rounded-card bg-card-raised py-1 pr-1 pl-3">
                  <span className="min-w-0 flex-1 wrap-anywhere">{t('away.range', range)}</span>
                  <Button variant="ghost" className="shrink-0 px-3" aria-label={t('away.removeLabel', range)} onClick={() => change(times.filter((x) => x !== time))}>
                    {t('away.remove')}
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </>
  )
}


/**
 * Home, from a week before leaving: what would go bad while away, to put in the freezer (one tap, with
 * Undo) or to eat before leaving (with recipes for it). Hidden when nothing is planned that soon.
 */
export function TimeAwaySoon() {
  const { t, i18n } = useTranslation()
  const { times } = useTimesAway()
  const { items, update, canEdit, allowed } = useInventory()
  const time = leavingSoon(times)
  const today = todayIso()
  const { freeze, eat } = useMemo(() => (time ? beforeLeaving(items ?? [], time, today) : { freeze: [], eat: [] }), [items, time, today])
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [undo, setUndo] = useState<(() => Promise<unknown>) | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (!time || items === null) return null
  const locale = i18n.language
  const fail = (err: unknown) => setError(t(`errors.${err instanceof ServiceError ? err.code : 'unknown'}`))

  const toFreezer = async (item: InventoryItem) => {
    setBusy(item.id)
    setError(null)
    setMessage(null)
    setUndo(null)
    try {
      let was: ItemPatch = {}
      // From the item as it is now: another phone may have changed it meanwhile.
      await update(item.id, (now) => {
        was = { location: now.location, expiresOn: now.expiresOn, expiryEstimated: now.expiryEstimated, daysLeft: now.daysLeft ?? null }
        return { location: 'freezer' }
      })
      setMessage(t('away.frozen', { name: item.name }))
      setUndo(() => () => update(item.id, was))
    } catch (err) {
      fail(err)
    } finally {
      setBusy(null)
    }
  }

  const takeBack = async () => {
    setError(null)
    setBusy('undo')
    try {
      await undo!()
      setMessage(null)
      setUndo(null)
    } catch (err) {
      fail(err)
    } finally {
      setBusy(null)
    }
  }

  const row = (item: InventoryItem, freezing: boolean) => (
    <li key={item.id} className="flex items-center gap-3 rounded-card bg-card-raised p-2 pr-3">
      <Link to={`/inventory/${item.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <FoodIcon category={item.category} name={item.name} canonicalName={item.canonicalName} size={32} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-medium wrap-anywhere">{item.name}</span>
          <span className="block text-sm">
            <ExpiryLabel item={item} />
          </span>
        </span>
      </Link>
      {/* The "recipes and list" level only reads the inventory. */}
      {freezing && allowed && (
        <Button
          variant="secondary"
          className="shrink-0 px-3 whitespace-nowrap"
          busy={busy === item.id}
          disabled={!canEdit || (busy !== null && busy !== item.id)}
          onClick={() => void toFreezer(item)}
          aria-label={t('away.freezeLabel', { name: item.name })}
        >
          {t('away.freeze')}
        </Button>
      )}
    </li>
  )

  const days = daysBetween(time.leavesOn, time.backOn)
  return (
    <section aria-labelledby="away-soon-title" className="flex flex-col gap-3 rounded-card bg-card p-4">
      <div>
        <h2 id="away-soon-title" className="text-lg font-semibold">
          {time.leavesOn === today ? t('away.soonToday') : t('away.soonTitle', { day: dayInSentence(time.leavesOn, locale) })}
        </h2>
        <p className="text-sm text-muted">{t('away.soonBack', { count: days, day: dayInSentence(time.backOn, locale) })}</p>
      </div>
      {freeze.length === 0 && eat.length === 0 && <p className="text-sm">{t('away.nothing')}</p>}
      {freeze.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 id="away-freeze" className="font-semibold">
            {t('away.freezeTitle')}
          </h3>
          <ul aria-labelledby="away-freeze" className="flex flex-col gap-2">
            {freeze.map((item) => row(item, true))}
          </ul>
        </div>
      )}
      {eat.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 id="away-eat" className="font-semibold">
            {t('away.eatTitle')}
          </h3>
          <ul aria-labelledby="away-eat" className="flex flex-col gap-2">
            {eat.map((item) => row(item, false))}
          </ul>
          <Link
            to={`/recipes?use=${eat.slice(0, MAX_FOR_RECIPES).map((i) => i.id).join(',')}`}
            className="flex min-h-touch items-center justify-center rounded-pill border border-accent px-4 font-semibold text-accent"
          >
            {t('away.recipes')}
          </Link>
        </div>
      )}
      {message && (
        <div className="flex items-center justify-between gap-2">
          <p role="status" className="min-w-0 text-sm">
            {message}
          </p>
          {undo && (
            <Button variant="ghost" className="shrink-0 px-3" disabled={busy !== null} onClick={() => void takeBack()}>
              {t('clear.undo')}
            </Button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
      <Link to="/more/away" className="flex min-h-touch items-center gap-1 self-start text-accent">
        {t('away.change')}
        <ChevronRightIcon width={18} height={18} />
      </Link>
    </section>
  )
}
