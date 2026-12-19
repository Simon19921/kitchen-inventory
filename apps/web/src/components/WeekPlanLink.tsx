import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CalendarIcon, ChevronRightIcon } from './icons'
import { nextDays } from '../lib/week'
import { usePlan } from '../state/plan'

/** A full-width row on the Recipes tab that opens the week plan, with how many meals are planned. */
export function WeekPlanLink() {
  const { t } = useTranslation()
  const { plan } = usePlan()
  const today = nextDays(1)[0]
  const count = (plan ?? []).filter((p) => p.day >= today).length
  return (
    <Link to="/recipes/week" className="flex min-h-touch items-center gap-3 rounded-card bg-card px-4 py-2 font-semibold text-accent">
      <CalendarIcon width={20} height={20} className="shrink-0" />
      <span className="flex-1">{count > 0 ? t('plan.link', { count }) : t('plan.linkEmpty')}</span>
      <ChevronRightIcon width={20} height={20} className="shrink-0" />
    </Link>
  )
}
