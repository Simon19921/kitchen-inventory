import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Disclosure } from './Disclosure'
import { EXPIRING_SOON_DAYS } from '../lib/inventory'
import type { MoneySaved } from '../lib/moneySaved'
import { useServices } from '../services/ServicesContext'
import type { FoodOutcomes } from '../services/types'
import { useMyHousehold } from '../state/household'
import { useInventory } from '../state/inventory'

/**
 * What we threw away (owner idea, 2026-12-18): this month's food used up and thrown out, to see
 * the app's goal (waste less) at work. Counted when an item is removed with a reason. Hidden when
 * the count can't be read (offline), or when nothing is counted yet and there is nothing to list.
 */
const percent = (c: { used: number; thrown: number }) => Math.round((100 * c.used) / (c.used + c.thrown))

export function ThisMonth() {
  const { t } = useTranslation()
  const { inventory } = useServices()
  const { household } = useMyHousehold()
  const { items } = useInventory()
  const [counts, setCounts] = useState<FoodOutcomes | null>(null)
  const [money, setMoney] = useState<(MoneySaved & { history: boolean; month: string }) | null>(null)
  // Read again when the inventory changes (an item removed here or on another phone).
  const size = items?.length ?? -1

  useEffect(() => {
    let live = true
    inventory
      .outcomes(household.id)
      .then((c) => live && setCounts(c))
      .catch(() => {})
    // The estimate and its price table load apart: Home doesn't wait for them.
    Promise.all([import('../lib/moneySaved'), inventory.removed(household.id).catch(() => null)])
      .then(([lib, removed]) => live && setMoney({ ...lib.moneySaved(household.id, removed), month: lib.PRICES_MONTH }))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [inventory, household.id, size])

  if (!counts) return null
  const total = counts.used + counts.thrown
  if (total === 0 && !money?.history) return null
  // Food saved (2026-12-21, after Kitche's "this month"): the share eaten rather than thrown out.
  // A share, not a count, so a new month compares fairly with all of last month.
  const share = total ? percent(counts) : 0
  const last = counts.lastMonth ? percent(counts.lastMonth) : null
  return (
    <section aria-labelledby="this-month" className="rounded-card bg-card p-4">
      <h2 id="this-month" className="font-semibold">
        {t('home.thisMonth')}
      </h2>
      {total === 0 ? (
        <p className="text-muted">{t('home.nothingYet')}</p>
      ) : (
        <>
          <p className="text-muted">
            {t('home.used', { count: counts.used })}
            {', '}
            {t('home.thrown', { count: counts.thrown })}
          </p>
          <p className="text-muted">
            {last === null ? t('home.eatenShare', { percent: share }) : t('home.eatenShareLast', { percent: share, last })}
          </p>
          {money && <Money money={money} total={total} />}
        </>
      )}
      {/* The list behind the amounts, for any dates (owner request 2026-12-24). */}
      {money?.history && (
        <Link to="/money" state={{ fromParent: true }} className="-mb-2 flex min-h-touch items-center font-semibold text-accent">
          {t('home.moneyDetails')}
        </Link>
      )}
    </section>
  )
}

/** The money estimate, and how it is worked out behind a tap. Under 50 cents there is nothing to say. */
function Money({ money, total }: { money: MoneySaved & { month: string }; total: number }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage === 'fr-CA' ? 'fr-CA' : 'en-CA'
  const dollars = (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n)
  const saved = Math.round(money.saved)
  const thrown = Math.round(money.thrown)
  const savedLast = Math.round(money.savedLast)
  if (!saved && !thrown) return null
  const amounts = { saved: dollars(saved), thrown: dollars(thrown) }
  const [y, m] = money.month.split('-').map(Number)
  const month = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1))
  return (
    <Disclosure level={null} className="-mb-2" title={t(saved && thrown ? 'home.moneyBoth' : saved ? 'home.moneySaved' : 'home.moneyThrown', amounts)}>
      <p className="text-sm text-muted">
        {t('home.moneyHow', { days: EXPIRING_SOON_DAYS, month })} {t('home.moneyPriced', { priced: money.priced, total: Math.max(total, money.priced) })}
        {savedLast > 0 && ` ${t('home.moneyLast', { saved: dollars(savedLast) })}`}
      </p>
    </Disclosure>
  )
}
