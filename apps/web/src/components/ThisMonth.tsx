import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useServices } from '../services/ServicesContext'
import type { FoodOutcomes } from '../services/types'
import { useMyHousehold } from '../state/household'
import { useInventory } from '../state/inventory'

/**
 * What we threw away (owner idea, 2026-12-18): this month's food used up and thrown out, to see
 * the app's goal (waste less) at work. Counted when an item is removed with a reason. Hidden when
 * nothing is counted yet or the count can't be read (offline).
 */
const percent = (c: { used: number; thrown: number }) => Math.round((100 * c.used) / (c.used + c.thrown))

export function ThisMonth() {
  const { t } = useTranslation()
  const { inventory } = useServices()
  const { household } = useMyHousehold()
  const { items } = useInventory()
  const [counts, setCounts] = useState<FoodOutcomes | null>(null)
  // Read again when the inventory changes (an item removed here or on another phone).
  const size = items?.length ?? -1

  useEffect(() => {
    let live = true
    inventory
      .outcomes(household.id)
      .then((c) => live && setCounts(c))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [inventory, household.id, size])

  if (!counts || counts.used + counts.thrown === 0) return null
  // Food saved (2026-12-21, after Kitche's "this month"): the share eaten rather than thrown out.
  // A share, not a count, so a new month compares fairly with all of last month. No money: prices
  // stay on the phone and the counts don't say which food it was.
  const share = percent(counts)
  const last = counts.lastMonth ? percent(counts.lastMonth) : null
  return (
    <section aria-labelledby="this-month" className="rounded-card bg-card p-4">
      <h2 id="this-month" className="font-semibold">
        {t('home.thisMonth')}
      </h2>
      <p className="text-muted">
        {t('home.used', { count: counts.used })}
        {', '}
        {t('home.thrown', { count: counts.thrown })}
      </p>
      <p className="text-muted">
        {last === null ? t('home.eatenShare', { percent: share }) : t('home.eatenShareLast', { percent: share, last })}
      </p>
    </section>
  )
}
