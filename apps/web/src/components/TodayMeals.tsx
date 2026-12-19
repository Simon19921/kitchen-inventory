import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChevronRightIcon } from './icons'
import { missingCount, withInventory } from '../lib/recipes'
import { nextDays } from '../lib/week'
import { PLAN_MEALS } from '../services/types'
import { useInventory } from '../state/inventory'
import { usePlan } from '../state/plan'
import { useSavedRecipes } from '../state/saved'

/** Home: today's meals from the week plan, checked against the inventory as it is now. Nothing
 *  when nothing is planned today. Each opens the week plan. */
export function TodayMeals() {
  const { t } = useTranslation()
  const { plan } = usePlan()
  const { saved } = useSavedRecipes()
  const { items } = useInventory()
  const [today] = nextDays(1)
  const meals = useMemo(() => {
    const byId = new Map((saved ?? []).map((s) => [s.id, s]))
    return (plan ?? [])
      .filter((p) => p.day === today && byId.has(p.savedId))
      .sort((a, b) => PLAN_MEALS.indexOf(a.meal) - PLAN_MEALS.indexOf(b.meal))
      .map((p) => ({ line: p, recipe: withInventory(byId.get(p.savedId)!.recipe, items ?? []) }))
  }, [plan, saved, items, today])
  if (meals.length === 0) return null
  return (
    <section aria-labelledby="today-meals">
      <div className="mb-2 flex items-center justify-between">
        <h2 id="today-meals" className="text-lg font-bold">
          {t('home.today')}
        </h2>
        <Link to="/recipes/week" className="flex min-h-touch items-center gap-1 text-accent">
          {t('home.weekPlan')}
          <ChevronRightIcon width={18} height={18} />
        </Link>
      </div>
      <ul className="flex flex-col gap-2">
        {meals.map(({ line, recipe }) => {
          const missing = missingCount(recipe)
          return (
            <li key={line.id}>
              <Link to="/recipes/week" className="flex min-h-touch flex-col rounded-card bg-card px-4 py-2 active:bg-card-raised">
                <span className="text-sm font-medium text-accent">
                  {t(`recipes.meal.${line.meal}`) + (line.leftovers ? ` · ${t('plan.leftovers')}` : '')}
                </span>{' '}
                <span className="font-semibold wrap-anywhere">{recipe.title}</span>{' '}
                <span className={`text-sm ${missing === 0 ? 'text-ok' : 'text-muted'}`}>
                  {missing === 0 ? t('favorites.haveAll') : t('favorites.missing', { count: missing })}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
