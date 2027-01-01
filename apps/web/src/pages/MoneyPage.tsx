import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CorrectFood } from '../components/CorrectFood'
import { Disclosure } from '../components/Disclosure'
import { PageHeader } from '../components/PageHeader'
import { Segmented, Spinner, TextField } from '../components/ui'
import { EXPIRING_SOON_DAYS, formatQuantity } from '../lib/inventory'
import { keptLedger, PRICES_MONTH, report, saveCorrection, spanFor, type Correction, type Ledger, type Preset, type Row, type Span } from '../lib/moneySaved'
import { quebecDay } from '../lib/week'
import { useServices } from '../services/ServicesContext'
import { useCan, useMyHousehold } from '../state/household'

const PRESETS = ['month', 'week', 'lastMonth', 'year', 'custom'] as const

/**
 * What makes the saved and thrown-out amounts (owner request 2026-12-24): every food behind each
 * total, why it counts and at what price, for the dates chosen. From this phone's own history.
 * Each food can be corrected after a mistake (owner request 2026-12-31).
 */
export function MoneyPage() {
  const { t, i18n } = useTranslation()
  const { inventory } = useServices()
  const { household } = useMyHousehold()
  const [ledger, setLedger] = useState<Ledger | null>(null)
  // The foods the database still keeps (7 days); null: it couldn't be read.
  const [kept, setKept] = useState<Set<string> | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const can = useCan()
  const [preset, setPreset] = useState<Preset>('month')
  const today = quebecDay()
  const [custom, setCustom] = useState<Span>({ from: `${today.slice(0, 7)}-01`, to: today })

  useEffect(() => {
    let live = true
    inventory
      .removed(household.id)
      .catch(() => null)
      .then((removed) => {
        if (!live) return
        setKept(removed && new Set(removed.map((r) => r.id)))
        setLedger(keptLedger(household.id, removed))
      })
    return () => {
      live = false
    }
  }, [inventory, household.id])

  const locale = i18n.resolvedLanguage === 'fr-CA' ? 'fr-CA' : 'en-CA'
  // Made once, not for each row: the list can hold years of food.
  const dayFormat = useMemo(() => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }), [locale])
  const money = useMemo(() => new Intl.NumberFormat(locale, { style: 'currency', currency: 'CAD' }), [locale])
  const date = (day: string) => dayFormat.format(new Date(`${day}T12:00:00Z`))
  const dollars = (n: number) => money.format(n)
  const [y, m] = PRICES_MONTH.split('-').map(Number)
  const pricesMonth = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))

  const span = useMemo(() => spanFor(preset, new Date(), custom), [preset, custom])
  const data = useMemo(() => ledger && report(ledger, span), [ledger, span])
  const empty = !!data && data.saved.length + data.thrown.length + data.others.length === 0

  // The reason goes to the database while it keeps the food (the month's count moves with it);
  // the amount and the price stay on this phone, like every price.
  async function correct(r: Row, c: Correction) {
    const phoneOnly = c.as ? !(await inventory.changeOutcome(r.id, c.as)) : false
    const removed = await inventory.removed(household.id).catch(() => null)
    saveCorrection(household.id, r.id, c)
    setKept(removed && new Set(removed.map((f) => f.id)))
    setLedger(keptLedger(household.id, removed))
    setEditing(null)
    setNotice(t(phoneOnly ? 'money.fix.savedPhone' : 'money.fix.saved', { name: r.name ?? t('money.unnamed') }))
  }

  const reason = (r: Row) => {
    if (r.as === 'thrown') return t('money.thrownOut')
    if (r.soon) return r.left === 0 ? t('money.usedOnDate') : r.left ? t('money.usedBefore', { count: r.left }) : t('money.usedInTime')
    if (r.left === undefined) return t('money.usedNot')
    if (r.left === null) return t('money.usedNoDate')
    return r.left < 0 ? t('money.usedLate') : t('money.usedEarly', { count: r.left })
  }

  // The price behind a counted amount; a size of "1" is one piece, so the price says it all.
  const priced = (r: Row) => {
    if (r.fix?.value !== undefined) return t('money.fix.typedPrice')
    if (r.price === undefined) return null
    const size = r.size === '1' ? null : r.size
    const own = r.from === 'own'
    return t(size ? (own ? 'money.yourPriceFor' : 'money.averageFor') : own ? 'money.yourPrice' : 'money.average', { price: dollars(r.price), size })
  }

  // Foods in neither total show no amount, so it can't look like part of one.
  const rows = (list: Row[], counted = true) => (
    <ul className="flex flex-col gap-2">
      {list.map((r) => (
        <li key={r.id} className="rounded-card bg-card px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 font-semibold wrap-anywhere">{r.name ?? t('money.unnamed')}</span>
            {counted && r.value !== null && <span className="shrink-0 font-semibold">{dollars(r.value)}</span>}
          </div>
          <p className="text-sm text-muted">{[formatQuantity({ quantity: r.quantity ?? null, unit: r.unit ?? null }, locale), date(r.day)].filter(Boolean).join(' · ')}</p>
          <p className="text-sm text-muted">{reason(r)}</p>
          {counted ? <p className="text-sm text-muted">{priced(r)}</p> : r.value === null && (r.as === 'thrown' || r.soon) && <p className="text-sm text-muted">{t('money.noPrice')}</p>}
          {r.fix?.amount && <p className="text-sm text-muted">{t('money.fix.typedAmount')}</p>}
          {editing === r.id ? (
            <CorrectFood row={r} canChangeReason={can.editInventory} oldFood={!!kept && !kept.has(r.id)} onSave={(c) => correct(r, c)} onCancel={() => setEditing(null)} />
          ) : (
            <button
              type="button"
              aria-label={t('money.fix.open', { name: r.name ?? t('money.unnamed') })}
              onClick={() => {
                setNotice('')
                setEditing(r.id)
              }}
              className="-mb-2 flex min-h-touch items-center font-semibold text-accent"
            >
              {t('money.fix.button')}
            </button>
          )}
        </li>
      ))}
    </ul>
  )

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('money.title')} backTo="/" />
      <Segmented label={t('money.range')} value={preset} onChange={setPreset} options={PRESETS.map((p) => ({ value: p, label: t(`money.preset.${p}`) }))} />
      {preset === 'custom' && (
        <div className="flex flex-wrap gap-3">
          {(['from', 'to'] as const).map((end) => (
            <div key={end} className="min-w-40 flex-1">
              <TextField
                id={`money-${end}`}
                label={t(`money.${end}`)}
                type="date"
                max={today}
                value={custom[end]}
                // Cleared on the phone's date picker: the last date stays.
                onChange={(e) => e.target.value && setCustom((c) => ({ ...c, [end]: e.target.value }))}
                className="w-full"
              />
            </div>
          ))}
        </div>
      )}
      {!data ? (
        <Spinner />
      ) : (
        <>
          <p className="text-muted">{t('money.span', { from: date(span.from), to: date(span.to < today ? span.to : today) })}</p>
          <dl className="grid grid-cols-2 gap-2">
            {(['saved', 'thrown'] as const).map((k) => (
              <div key={k} className="rounded-card bg-card p-4">
                <dt className="text-sm text-muted">{t(`money.total.${k}`)}</dt>
                <dd className="text-xl font-bold">{dollars(k === 'saved' ? data.savedTotal : data.thrownTotal)}</dd>
              </div>
            ))}
          </dl>
          <p role="status" className="text-sm text-muted empty:hidden">
            {notice}
          </p>
          {empty && <p className="text-muted">{t('money.empty')}</p>}
          {data.saved.length > 0 && (
            <section aria-labelledby="money-saved" className="flex flex-col gap-2">
              <h2 id="money-saved" className="font-semibold">
                {t('money.savedList')}
              </h2>
              {rows(data.saved)}
            </section>
          )}
          {data.thrown.length > 0 && (
            <section aria-labelledby="money-thrown" className="flex flex-col gap-2">
              <h2 id="money-thrown" className="font-semibold">
                {t('money.thrownList')}
              </h2>
              {rows(data.thrown)}
            </section>
          )}
          {data.others.length > 0 && <Disclosure title={t('money.others', { count: data.others.length })}>{rows(data.others, false)}</Disclosure>}
          <div className="flex flex-col gap-2 text-sm text-muted">
            <p>{t('home.moneyHow', { days: EXPIRING_SOON_DAYS, month: pricesMonth })}</p>
            <p>{data.since ? t('money.since', { date: date(data.since) }) : t('money.noHistory')}</p>
          </div>
        </>
      )}
    </div>
  )
}
