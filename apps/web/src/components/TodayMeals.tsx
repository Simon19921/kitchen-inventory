import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChevronRightIcon } from './icons'
import { RecipeIcon } from './FoodIcon'
import { LeftoversPrompt } from './LeftoversPrompt'
import { Button } from './ui'
import { readCache, writeCache } from '../lib/cache'
import { frozenIngredients, missingCount, titleKey, withInventory } from '../lib/recipes'
import { leftoversToEat } from '../lib/leftovers'
import { nextDays } from '../lib/week'
import { PLAN_MEALS, type PlannedMeal } from '../services/types'
import { useInventory } from '../state/inventory'
import { usePlan } from '../state/plan'
import { useSavedRecipes } from '../state/saved'

/** Home: today's meals from the week plan, checked against the inventory as it is now, with what
 *  comes from the freezer; and what to take out of the freezer tonight for tomorrow's meals
 *  (owner request 2026-12-19). Nothing when neither applies. Each opens its recipe in the week plan.
 *  A meal out today (owner answers 2026-12-20) has We're back: did you bring leftovers home? */
export function TodayMeals() {
  const { t } = useTranslation()
  const { plan } = usePlan()
  const { saved } = useSavedRecipes()
  const { items } = useInventory()
  const [today, tomorrow] = nextDays(2)
  const { meals, thaw } = useMemo(() => {
    const byId = new Map((saved ?? []).map((s) => [s.id, s]))
    // A leftovers lunch (part 4): the leftovers item kept after that supper, if any.
    const kept = leftoversToEat(items ?? [])
    const keptFor = (title: string) => kept.find((i) => titleKey(i.name).includes(titleKey(title))) ?? null
    const on = (day: string) =>
      (plan ?? [])
        .filter((p) => p.day === day && (p.restaurant || (p.savedId !== null && byId.has(p.savedId))))
        .sort((a, b) => PLAN_MEALS.indexOf(a.meal) - PLAN_MEALS.indexOf(b.meal))
        .map((p) => {
          if (!p.savedId) return { line: p, recipe: null, frozen: [], leftovers: null }
          const recipe = withInventory(byId.get(p.savedId)!.recipe, items ?? [])
          return { line: p, recipe, frozen: frozenIngredients(recipe, items ?? []), leftovers: p.leftovers ? keptFor(recipe.title) : null }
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
        {meals.map(({ line, recipe, frozen, leftovers }) => {
          if (!recipe) return <MealOut key={line.id} line={line} />
          const missing = missingCount(recipe)
          return (
            <li key={line.id}>
              <Link to="/recipes/week" state={{ meal: line.id }} className="flex min-h-touch items-center gap-3 rounded-card bg-card px-4 py-2 active:bg-card-raised">
                <RecipeIcon title={recipe.title} ingredients={recipe.ingredients.map((g) => g.name)} />
                <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-medium text-accent">
                  {t(`recipes.meal.${line.meal}`) + (line.leftovers ? ` · ${t('plan.leftovers')}` : '')}
                </span>{' '}
                <span className="font-semibold wrap-anywhere">{recipe.title}</span>{' '}
                {line.leftovers ? (
                  // Nothing to buy for leftovers: are they in the fridge?
                  <span className={`text-sm ${leftovers ? 'text-ok' : 'text-muted'}`}>
                    {leftovers ? t('home.leftoversKept', { count: leftovers.quantity ?? 1 }) : t('home.noLeftovers')}
                  </span>
                ) : (
                  <span className={`text-sm ${missing === 0 ? 'text-ok' : 'text-muted'}`}>
                    {missing === 0 ? t('favorites.haveAll') : t('favorites.missing', { count: missing })}
                  </span>
                )}
                {frozen.length > 0 && !line.leftovers && (
                  <>
                    {' '}
                    <span className="text-sm text-warn">{t('recipe.thawTitle', { list: frozen.join(', ') })}</span>
                  </>
                )}
                </span>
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

/** The plan lines answered after a meal out, on this phone (the most recent 20). */
const BACK_KEY = 'plan:restaurantBack'

function MealOut({ line }: { line: PlannedMeal }) {
  const { t } = useTranslation()
  const [answered, setAnswered] = useState(() => (readCache<string[]>(BACK_KEY) ?? []).includes(line.id))
  const [open, setOpen] = useState(false)
  const mark = (yes: boolean) => {
    const rest = (readCache<string[]>(BACK_KEY) ?? []).filter((id) => id !== line.id)
    writeCache(BACK_KEY, yes ? [...rest, line.id].slice(-20) : rest)
    setAnswered(yes)
  }
  return (
    <li className="flex flex-col gap-2 rounded-card bg-card px-4 py-2">
      <div className="flex items-center gap-3">
        <RecipeIcon title={line.name ?? ''} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium text-accent">{`${t(`recipes.meal.${line.meal}`)} · ${t('plan.outShort')}`}</span>
          <span className="font-semibold wrap-anywhere">{line.name || t('plan.out')}</span>
        </span>
      </div>
      {open ? (
        <LeftoversPrompt
          title={line.name ?? ''}
          restaurant={{
            onAnswered: (answer) => {
              mark(answer !== 'undone')
              // No leftovers: the question closes. Added ones stay shown, with Undo.
              if (answer === 'none') setOpen(false)
            },
          }}
        />
      ) : (
        !answered && (
          <Button variant="secondary" onClick={() => setOpen(true)}>
            {t('plan.back')}
          </Button>
        )
      )}
    </li>
  )
}
