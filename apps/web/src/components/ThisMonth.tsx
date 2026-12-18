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
    </section>
  )
}
