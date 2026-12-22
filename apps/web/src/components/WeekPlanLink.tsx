import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CalendarIcon } from './icons'
import { nextDays } from '../lib/week'
import { usePlan } from '../state/plan'

/** Half a row on the Recipes tab that opens the week plan, with how many meals are planned. */
export function WeekPlanLink() {
  const { t } = useTranslation()
  const { plan } = usePlan()
  const today = nextDays(1)[0]
  const count = (plan ?? []).filter((p) => p.day >= today).length
  return (
    <Link to="/recipes/week" className="flex min-h-touch flex-auto items-center justify-center gap-2 rounded-card bg-card px-2 py-2 text-center text-sm font-semibold text-accent">
      <CalendarIcon width={20} height={20} className="shrink-0" />
      <span>{count > 0 ? t('plan.link', { count }) : t('plan.linkEmpty')}</span>
    </Link>
  )
}
