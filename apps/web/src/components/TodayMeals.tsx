import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChevronRightIcon } from './icons'
import { frozenIngredients, missingCount, withInventory } from '../lib/recipes'
import { nextDays } from '../lib/week'
import { PLAN_MEALS } from '../services/types'
import { useInventory } from '../state/inventory'
import { usePlan } from '../state/plan'
import { useSavedRecipes } from '../state/saved'

/** Home: today's meals from the week plan, checked against the inventory as it is now, with what
 *  comes from the freezer; and what to take out of the freezer tonight for tomorrow's meals
 *  (owner request 2026-12-19). Nothing when neither applies. Each opens the week plan. */
export function TodayMeals() {
  const { t } = useTranslation()
  const { plan } = usePlan()
  const { saved } = useSavedRecipes()
  const { items } = useInventory()
  const [today, tomorrow] = nextDays(2)
  const { meals, thaw } = useMemo(() => {
    const byId = new Map((saved ?? []).map((s) => [s.id, s]))
    const on = (day: string) =>
      (plan ?? [])
        .filter((p) => p.day === day && byId.has(p.savedId))
        .sort((a, b) => PLAN_MEALS.indexOf(a.meal) - PLAN_MEALS.indexOf(b.meal))
        .map((p) => {
          const recipe = withInventory(byId.get(p.savedId)!.recipe, items ?? [])
          return { line: p, recipe, frozen: frozenIngredients(recipe, items ?? []) }
        })
    // Leftovers are cooked the day before: nothing to take out for them.
    const names = on(tomorrow).filter((m) => !m.line.leftovers).flatMap((m) => m.frozen)
    return { meals: on(today), thaw: [...new Set(names)] }
  }, [plan, saved, items, today, tomorrow])
  if (meals.length === 0 && thaw.length === 0) return null
  return (
    <section aria-labelledby="today-meals">
      <div className="mb-2 flex items-center justify-between">
        <h2 id="today-meals" className="text-lg font-bold">
          {t(meals.length > 0 ? 'home.today' : 'home.tomorrow')}
        </h2>
        <Link to="/recipes/week" className="flex min-h-touch items-center gap-1 text-accent">
          {t('home.weekPlan')}
          <ChevronRightIcon width={18} height={18} />
        </Link>
      </div>
      <ul className={meals.length > 0 ? 'flex flex-col gap-2' : 'hidden'}>
        {meals.map(({ line, recipe, frozen }) => {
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
                {frozen.length > 0 && !line.leftovers && (
                  <>
                    {' '}
                    <span className="text-sm text-warn">{t('recipe.thawTitle', { list: frozen.join(', ') })}</span>
                  </>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
      {thaw.length > 0 && (
        <p className="mt-2 rounded-card bg-card p-3 text-sm">
          <span className="font-semibold">{t('home.thawTomorrow', { list: thaw.join(', ') })}</span>
        </p>
      )}
    </section>
  )
}
