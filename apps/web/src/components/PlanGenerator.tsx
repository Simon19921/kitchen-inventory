import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './ui'
import { aiLanguage } from '../lib/aiLanguage'
import { planAroundHolidays } from '../lib/plan'
import { dayLabel, nextDays, type PlanChoice } from '../lib/week'
import { useServices } from '../services/ServicesContext'
import { PLAN_MEALS, ServiceError, type PlanMeal } from '../services/types'
import { useMyHousehold } from '../state/household'
import { planRuns, usePlan, usePlanRun } from '../state/plan'
import { useSavedRecipes } from '../state/saved'

const CHIP = 'min-h-touch rounded-pill border px-4 font-medium disabled:opacity-50'
const CHIP_ON = 'border-accent bg-accent text-on-accent'
const CHIP_OFF = 'border-border bg-card-raised text-text'

/** The last choice, on this phone (owner choice 2026-12-19): weekdays (0 = Sunday), meals, leftovers. */
const CHOICE_KEY = 'plan:generator'
type Stored = { weekdays: number[]; meals: PlanMeal[]; leftovers: boolean; noCookLunches?: boolean }
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay()
const weekdayShort = (day: string, locale: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' })

// Kept as weekdays, not dates, so a screen left open overnight still shows and plans the right days.
function loadChoice(): Stored {
  try {
    const s = JSON.parse(localStorage.getItem(CHOICE_KEY) ?? 'null') as Stored | null
    if (s && Array.isArray(s.weekdays) && Array.isArray(s.meals)) {
      return { weekdays: s.weekdays, meals: PLAN_MEALS.filter((m) => s.meals.includes(m)), leftovers: s.leftovers === true, noCookLunches: s.noCookLunches === true }
    }
  } catch {
    // A damaged value: start again from the default.
  }
  // First time: suppers for the 7 days, with leftovers for workday lunches.
  return { weekdays: [0, 1, 2, 3, 4, 5, 6], meals: ['supper'], leftovers: true }
}
const onWeek = (s: Stored, week: string[]): PlanChoice => ({ ...s, days: week.filter((d) => s.weekdays.includes(weekday(d))) })

/**
 * The week plan generator (owner request 2026-12-19): the AI fills the chosen days and meals
 * that are still empty, from the inventory, in one request per meal (at most 7 recipes each).
 * The recipes are saved for the week only (removed after their day unless starred).
 */
export function PlanGenerator({ onMessage, onError }: { onMessage: (text: string) => void; onError: (e: unknown) => void }) {
  const { t, i18n } = useTranslation()
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const plan = usePlan()
  const { saved, reload: reloadSaved } = useSavedRecipes()
  const week = nextDays()
  const [stored, setStored] = useState<Stored>(loadChoice)
  const choice = onWeek(stored, week)
  const progress = usePlanRun(household.id)
  // The run tells the page that is open when it ends, not the one that started it.
  useEffect(() => planRuns.listen(household.id, { onMessage, onError }))

  const work = planAroundHolidays(choice, plan.plan ?? [])
  const recipeCount = work.requests.reduce((n, r) => n + r.days.length, 0)

  function change(next: PlanChoice) {
    const kept: Stored = { weekdays: next.days.map(weekday), meals: next.meals, leftovers: next.leftovers, noCookLunches: next.noCookLunches === true }
    setStored(kept)
    localStorage.setItem(CHOICE_KEY, JSON.stringify(kept))
  }
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  async function make() {
    if (planRuns.get(household.id)) return
    // Running from here, so a second tap during the reading does nothing.
    planRuns.set(household.id, { done: 0, total: recipeCount + work.leftovers.length })
    // Read from the server first: the other phone may have planned a meal since this one last read.
    const [current, freshSaved] = await Promise.all([plan.reload(), reloadSaved()])
    if (!current) {
      // Without the plan as it is now, a meal could be planned twice.
      planRuns.reporter(household.id)?.onError(new ServiceError('network'))
      planRuns.set(household.id, null)
      return
    }
    // Worked out again at the tap: the date may have changed since the screen was drawn.
    const now = planAroundHolidays(onWeek(stored, nextDays()), current)
    const total = now.requests.reduce((n, r) => n + r.days.length, 0) + now.leftovers.length
    let done = 0
    let empty = 0
    const setProgress = (done: number) => planRuns.set(household.id, { done, total })
    setProgress(done)
    // What the week has already, and what each request brings, so the week doesn't repeat a recipe.
    const titleOf = new Map((freshSaved ?? saved ?? []).map((s) => [s.id, s.recipe.title]))
    const planned = new Set(current.map((p) => p.savedId && titleOf.get(p.savedId)).filter((x): x is string => !!x))
    try {
      for (const r of now.requests) {
        const answer = await recipes.suggest(
          household.id,
          { mode: 'plan', mealType: r.meal, count: r.days.length, leftovers: r.meal === 'supper' && choice.leftovers, noCook: r.noCook, shownTitles: planned.size ? [...planned] : undefined },
          aiLanguage(i18n.resolvedLanguage),
        )
        empty += Math.max(0, r.days.length - answer.recipes.length)
        for (const [i, day] of r.days.entries()) {
          const recipe = answer.recipes[i]
          if (!recipe) continue
          planned.add(recipe.title)
          await plan.add(recipe, day, { meal: r.meal, generated: true })
          setProgress(++done)
          // Its leftovers lunch right away: a run that stops later keeps it.
          for (const l of r.meal === 'supper' ? now.leftovers : []) {
            if (l.supper !== day) continue
            await plan.add(recipe, l.lunch, { meal: 'lunch', leftovers: true, generated: true })
            setProgress(++done)
          }
        }
      }
      planRuns.reporter(household.id)?.onMessage([t('plan.gen.done', { count: done }), empty > 0 ? t('plan.gen.fewer', { count: empty }) : ''].filter(Boolean).join(' '))
    } catch (e) {
      // What was planned before the error stays; the message says what went wrong.
      // A meal may be on the plan without this phone knowing: read again, or the next try adds a second one.
      await plan.reload().catch(() => undefined)
      planRuns.reporter(household.id)?.onError(e instanceof ServiceError ? e : new ServiceError('unknown'))
    } finally {
      planRuns.set(household.id, null)
    }
  }

  const busy = progress !== null
  const summary = [
    t('plan.gen.recipes', { count: recipeCount }),
    t('plan.gen.requests', { count: work.requests.length }),
    ...(work.leftovers.length > 0 ? [t('plan.gen.lunches', { count: work.leftovers.length })] : []),
  ].join(' · ')

  return (
    <section aria-label={t('plan.gen.title')} className="flex flex-col gap-3">
      <p className="text-sm text-muted">{t('plan.gen.intro')}</p>
      <div role="group" aria-labelledby="plan-gen-days" className="flex flex-col gap-2">
        <h3 id="plan-gen-days" className="font-medium">
          {t('plan.gen.days')}
        </h3>
        {/* One row of seven: a little into the card's padding, so each stays 44 px at 360 px. */}
        <div className="-mx-3 grid grid-cols-7 gap-0.5">
          {week.map((d) => {
            const on = choice.days.includes(d)
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                // The name starts with what is written on the button (voice control).
                aria-label={`${weekdayShort(d, i18n.language)} ${Number(d.slice(8))} (${dayLabel(d, i18n.language)})`}
                disabled={busy}
                onClick={() => change({ ...choice, days: toggle(choice.days, d) })}
                className={`flex min-h-14 min-w-0 flex-col items-center justify-center rounded-card border leading-tight disabled:opacity-50 ${on ? CHIP_ON : CHIP_OFF}`}
              >
                <span className="text-xs">{weekdayShort(d, i18n.language)}</span>{' '}
                <span className="font-semibold">{Number(d.slice(8))}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div role="group" aria-labelledby="plan-gen-meals" className="flex flex-col gap-2">
        <h3 id="plan-gen-meals" className="font-medium">
          {t('plan.gen.meals')}
        </h3>
        <div className="flex flex-wrap gap-2">
          {PLAN_MEALS.map((m) => {
            const on = choice.meals.includes(m)
            return (
              <button
                key={m}
                type="button"
                aria-pressed={on}
                disabled={busy}
                onClick={() => change({ ...choice, meals: toggle(choice.meals, m) })}
                className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
              >
                {t(`recipes.meal.${m}`)}
              </button>
            )
          })}
        </div>
      </div>
      {choice.meals.includes('supper') && (
        <label className="flex min-h-touch items-center gap-3">
          <input
            type="checkbox"
            checked={choice.leftovers}
            disabled={busy}
            onChange={(e) => change({ ...choice, leftovers: e.target.checked })}
            className="size-6 shrink-0 accent-accent"
          />
          <span>{t('plan.gen.leftovers')}</span>
        </label>
      )}
      {choice.meals.includes('lunch') && (
        <label className="flex min-h-touch items-center gap-3">
          <input
            type="checkbox"
            checked={choice.noCookLunches === true}
            disabled={busy}
            onChange={(e) => change({ ...choice, noCookLunches: e.target.checked })}
            className="size-6 shrink-0 accent-accent"
          />
          <span>{t('plan.gen.noCookLunches')}</span>
        </label>
      )}
      {recipeCount === 0 && work.leftovers.length === 0 ? (
        <p className="text-sm text-muted">{t('plan.gen.nothing')}</p>
      ) : (
        <p className="text-sm text-muted">{summary}</p>
      )}
      <Button busy={busy} disabled={busy || !plan.canEdit || (recipeCount === 0 && work.leftovers.length === 0)} onClick={() => void make()}>
        {progress ? t('plan.gen.making', progress) : t('plan.gen.make')}
      </Button>
    </section>
  )
}
