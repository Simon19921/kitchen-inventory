import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { SavedRecipeRow } from '../components/SavedRecipeRow'
import { SavedGoneNotice } from '../components/SavedGoneNotice'
import { Button, SelectField, Spinner } from '../components/ui'
import { CloseIcon } from '../components/icons'
import { PlanGenerator } from '../components/PlanGenerator'
import { PLAN_MEALS, ServiceError, type NewShoppingItem, type Recipe, type SavedRecipe } from '../services/types'
import { useServices } from '../services/ServicesContext'
import { useMyHousehold } from '../state/household'
import { useInventory } from '../state/inventory'
import { usePlan } from '../state/plan'
import { useSavedRecipes } from '../state/saved'
import { useShopping } from '../state/shopping'
import { missingForList, withInventory } from '../lib/recipes'
import { dayLabel, nextDays } from '../lib/week'
import { forHousehold } from '../lib/scale'

/**
 * The household's week plan: saved recipes picked for the next 7 days, shared by its members.
 * What the planned meals are missing (checked against the inventory now) goes to the
 * shopping list in one tap, each food once.
 */
export function WeekPlanPage() {
  const { t, i18n } = useTranslation()
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const { items } = useInventory()
  const shopping = useShopping()
  const { saved } = useSavedRecipes()
  const plan = usePlan()
  const words = { today: t('plan.today'), tomorrow: t('plan.tomorrow') }
  const label = (day: string) => dayLabel(day, i18n.language, words)

  const week = nextDays()
  const [recipeId, setRecipeId] = useState('')
  const [day, setDay] = useState(week[0])
  const [busy, setBusy] = useState<'plan' | 'list' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fail = (e: unknown) => setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))

  // Changes made on the other phone show when the page opens.
  const { reload } = plan
  useEffect(() => {
    void reload()
  }, [reload])

  const byId = useMemo(() => new Map((saved ?? []).map((s) => [s.id, s])), [saved])
  // Favorites first, then by title, for the recipe list.
  const choices = useMemo(
    () => [...(saved ?? [])].sort((a, b) => Number(b.starred) - Number(a.starred) || a.recipe.title.localeCompare(b.recipe.title, i18n.language)),
    [saved, i18n.language],
  )
  const chosen = byId.get(recipeId) ?? choices[0]

  // Today and the 6 days after, plus any later day the plan already holds.
  const today = week[0]
  const upcoming = useMemo(
    () =>
      (plan.plan ?? [])
        .filter((p) => p.day >= today && byId.has(p.savedId))
        .sort((a, b) => a.day.localeCompare(b.day) || PLAN_MEALS.indexOf(a.meal) - PLAN_MEALS.indexOf(b.meal)),
    [plan.plan, today, byId],
  )
  const days = [...new Set([...week, ...upcoming.map((p) => p.day)])].sort()

  // Everything the upcoming meals are missing, each food once (by name).
  const missing = useMemo(() => {
    const seen = new Set<string>()
    const out: NewShoppingItem[] = []
    for (const p of upcoming) {
      // Leftovers need nothing more: their supper counted already.
      if (p.leftovers) continue
      const s = byId.get(p.savedId)
      if (!s) continue
      for (const line of missingForList(withInventory(forHousehold(s.recipe, household.defaultServings), items ?? []))) {
        const key = line.name.trim().toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        out.push(line)
      }
    }
    return out
  }, [upcoming, byId, items, household.defaultServings])

  async function add() {
    if (!chosen) return
    setBusy('plan')
    setError(null)
    try {
      await plan.add(chosen.recipe, day)
      setMessage(t('plan.done', { day: label(day) }))
    } catch (e) {
      fail(e)
    } finally {
      setBusy(null)
    }
  }

  async function addMissing() {
    setBusy('list')
    setError(null)
    try {
      await shopping.add(missing)
      setMessage(t('plan.added'))
    } catch (e) {
      fail(e)
    } finally {
      setBusy(null)
    }
  }

  async function remove(id: string, s: SavedRecipe, d: string) {
    setError(null)
    try {
      await plan.remove(id)
      setMessage(t('plan.removed', { title: s.recipe.title, day: label(d) }))
    } catch (e) {
      fail(e)
    }
  }

  async function addOneMissing(recipe: Recipe) {
    await shopping.add(missingForList(recipe))
  }
  async function hide(recipe: Recipe) {
    try {
      await recipes.hide(household.id, recipe.title)
      setMessage(t('recipe.hidden', { title: recipe.title }))
    } catch (e) {
      fail(e)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('plan.title')} back backTo="/recipes" />
      <p className="text-muted">{t('plan.intro')}</p>
      <SavedGoneNotice />

      {saved === null || plan.plan === null ? (
        <Spinner className="self-center text-accent" />
      ) : (
        <>
          <PlanGenerator
            onMessage={(text) => {
              setError(null)
              setMessage(text)
            }}
            onError={fail}
          />
          {choices.length === 0 ? (
            <p className="rounded-card bg-card p-4 text-muted">{t('plan.noSaved')}</p>
          ) : (
            <form
              className="flex flex-col gap-3 rounded-card bg-card p-4"
              onSubmit={(e) => {
                e.preventDefault()
                void add()
              }}
            >
              <SelectField
                id="plan-recipe"
                label={t('plan.recipe')}
                value={chosen?.id ?? ''}
                onChange={(e) => setRecipeId(e.target.value)}
                options={choices.map((s) => ({ value: s.id, label: (s.starred ? '★ ' : '') + s.recipe.title }))}
                className="w-full"
              />
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <SelectField
                    id="plan-day"
                    label={t('plan.day')}
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                    options={week.map((d) => ({ value: d, label: label(d) }))}
                    className="w-full"
                  />
                </div>
                <Button type="submit" busy={busy === 'plan'} disabled={!plan.canEdit} className="shrink-0">
                  {t('plan.add')}
                </Button>
              </div>
            </form>
          )}

          {message && (
            <p role="status" className="rounded-card bg-card p-3 text-sm">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-warn">
              {error}
            </p>
          )}

          {upcoming.length > 0 &&
            (missing.length > 0 ? (
              <Button variant="secondary" busy={busy === 'list'} disabled={!shopping.canEdit} onClick={() => void addMissing()} className="text-center">
                {t('plan.addMissing', { count: missing.length })}
              </Button>
            ) : (
              <p className="text-center text-sm text-ok">{t('plan.allThere')}</p>
            ))}

          {days.map((d) => {
            const lines = upcoming.filter((p) => p.day === d)
            return (
              <section key={d} aria-labelledby={`day-${d}`} className="flex flex-col gap-2">
                <h2 id={`day-${d}`} className="font-semibold first-letter:uppercase">
                  {label(d)}
                </h2>
                {lines.length === 0 ? (
                  <p className="text-sm text-muted">{t('plan.nothing')}</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {lines.map((p) => {
                      const s = byId.get(p.savedId)!
                      return (
                        <SavedRecipeRow
                          freezer={!p.leftovers}
                          key={p.id}
                          label={t(`recipes.meal.${p.meal}`) + (p.leftovers ? ` · ${t('plan.leftovers')}` : '')}
                          saved={s}
                          onAddMissing={addOneMissing}
                          onHide={(r) => void hide(r)}
                          disabled={!shopping.canEdit}
                          trailing={
                            <button
                              type="button"
                              aria-label={t('plan.remove', { title: s.recipe.title, day: label(d) })}
                              disabled={!plan.canEdit}
                              onClick={() => void remove(p.id, s, d)}
                              className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted disabled:opacity-50"
                            >
                              <CloseIcon width={20} height={20} />
                            </button>
                          }
                        />
                      )
                    })}
                  </ul>
                )}
              </section>
            )
          })}
        </>
      )}
    </div>
  )
}
