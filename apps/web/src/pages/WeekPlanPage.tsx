import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { SavedRecipeRow } from '../components/SavedRecipeRow'
import { SavedGoneNotice } from '../components/SavedGoneNotice'
import { Button, Fold, Segmented, SelectField, Spinner, TextField } from '../components/ui'
import { CloseIcon } from '../components/icons'
import { RecipeIcon } from '../components/FoodIcon'
import { PlanGenerator } from '../components/PlanGenerator'
import { PLAN_MEALS, RESTAURANT_NAME_MAX, ServiceError, type PlanMeal, type PlannedMeal, type Recipe, type SavedRecipe } from '../services/types'
import { useServices } from '../services/ServicesContext'
import { useMyHousehold, useMyProfile } from '../state/household'
import { useInventory } from '../state/inventory'
import { usePlan, usePlanRun } from '../state/plan'
import { useSavedRecipes } from '../state/saved'
import { useShopping } from '../state/shopping'
import { missingForList } from '../lib/recipes'
import { extraPortions, fedLunches, mealFor, weekMissing } from '../lib/plan'
import { dayInSentence, dayLabel, dayRange, nextDays } from '../lib/week'
import { normalizeFoodName } from '../lib/shelfLife'

type Place = 'days' | 'ai' | 'add'

/**
 * The household's week plan: saved recipes picked for the next 7 days, shared by its members.
 * A meal can be a restaurant or takeout instead (owner answers 2026-12-20): it has no recipe and
 * needs nothing from the list; the AI plan leaves it alone.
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
  const label = (day: string) => dayLabel(day, i18n.language)

  // Today's meal tapped on Home: its recipe opens here.
  const openMeal = (useLocation().state as { meal?: string } | null)?.meal
  const week = nextDays()
  const [recipeId, setRecipeId] = useState('')
  // '' until a day is picked. A day that has gone by (the page left open overnight) means today.
  const [pickedDay, setDay] = useState('')
  const day = week.includes(pickedDay) ? pickedDay : week[0]
  // null until the person picks a meal: the recipe's own meal is shown until then.
  const [pickedMeal, setMeal] = useState<PlanMeal | null>(null)
  const [kind, setKind] = useState<'recipe' | 'out'>('recipe')
  const [outName, setOutName] = useState('')
  const [busy, setBusy] = useState<'plan' | 'list' | null>(null)
  // Each message shows beside what was tapped: the days, the AI plan or the form.
  const [note, setNote] = useState<{ at: Place; text: string; failed: boolean; undo?: () => Promise<unknown> } | null>(null)
  const say = (at: Place, text: string, undo?: () => Promise<unknown>) => setNote({ at, text, failed: false, undo })
  const [undoing, setUndoing] = useState(false)
  const fail = (at: Place, e: unknown) => setNote({ at, text: t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`), failed: true })
  // The AI fold starts open when nothing is planned; decided once, when the plan is known.
  const [aiOpen, setAiOpen] = useState<boolean | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  // A plan being made, also one started before the person left the page.
  const generating = usePlanRun(household.id) !== null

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
  // With no saved recipe, only a meal out can be planned.
  const out = kind === 'out' || choices.length === 0
  const meal = pickedMeal ?? (!out && chosen ? mealFor(chosen.recipe) : 'supper')

  // Today and the 6 days after, plus any later day the plan already holds.
  const today = week[0]
  const upcoming = useMemo(
    () =>
      (plan.plan ?? [])
        .filter((p) => p.day >= today && (p.restaurant || (p.savedId !== null && byId.has(p.savedId))))
        .sort((a, b) => a.day.localeCompare(b.day) || PLAN_MEALS.indexOf(a.meal) - PLAN_MEALS.indexOf(b.meal)),
    [plan.plan, today, byId],
  )
  // The meal open full screen stays on the page, with what is typed in it, when the other phone
  // takes it off the plan or the day passes. Counts and missing items follow the real plan.
  // Its recipe too: removed meanwhile (the other phone, the morning clean-up), the card stays
  // and says so.
  const [held, setHeld] = useState<{ line: PlannedMeal; saved: SavedRecipe } | null>(null)
  const latest = held?.line.savedId ? byId.get(held.line.savedId) : undefined
  if (held && latest && latest !== held.saved) setHeld({ line: held.line, saved: latest })
  const rows =
    !held || upcoming.some((p) => p.id === held.line.id)
      ? upcoming
      : [...upcoming, held.line].sort((a, b) => a.day.localeCompare(b.day) || PLAN_MEALS.indexOf(a.meal) - PLAN_MEALS.indexOf(b.meal))
  const days = [...new Set([...week, ...rows.map((p) => p.day)])].sort()
  // A week with nothing in it is said in one line, not seven.
  const weekEmpty = !rows.some((p) => week.includes(p.day))
  const loaded = saved !== null && plan.plan !== null
  if (loaded && aiOpen === null) setAiOpen(upcoming.length === 0)

  // Everything the upcoming meals are missing, each food once (by name), in the person's units.
  const metric = (useMyProfile()?.units ?? 'metric') === 'metric' ? (i18n.resolvedLanguage?.startsWith('fr') ? 'fr' : 'en') : null
  const missing = useMemo(
    () => weekMissing(upcoming, byId, items ?? [], household.defaultServings, metric, today),
    [upcoming, byId, items, household.defaultServings, metric, today],
  )
  // Not what is on the list already (unticked), so a second tap adds nothing twice.
  const listed = new Set((shopping.items ?? []).filter((l) => !l.checked).map((l) => normalizeFoodName(l.name)))
  const toAdd = missing.filter((m) => !listed.has(normalizeFoodName(m.name)))

  async function add() {
    if (!out && !chosen) return
    // Checked again at the tap: the date may have changed since the screen was drawn.
    const now = nextDays()
    const on = now.includes(pickedDay) ? pickedDay : now[0]
    setBusy('plan')
    setNote(null)
    try {
      if (out) {
        await plan.addRestaurant(on, meal, outName.trim() || null, true)
        setOutName('')
      } else {
        await plan.add(chosen!.recipe, on, { meal })
      }
      say('add', t('plan.done', { day: dayInSentence(on, i18n.language) }))
    } catch (e) {
      fail('add', e)
    } finally {
      setBusy(null)
    }
  }

  // The message after Plan, and what comes with it, is brought above the bottom bar.
  const added = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (note?.at === 'add') added.current?.scrollIntoView?.({ block: 'nearest' })
  }, [note])

  async function addMissing(at: Place) {
    setBusy('list')
    setNote(null)
    try {
      await shopping.add(toAdd)
      say(at, t('plan.added'))
    } catch (e) {
      fail(at, e)
    } finally {
      setBusy(null)
    }
  }

  const outTitle = (p: PlannedMeal) => p.name || t('plan.out')
  async function remove(id: string, title: string, d: string) {
    setNote(null)
    const line = plan.plan?.find((p) => p.id === id)
    const lunches = line ? fedLunches(line, plan.plan ?? []) : []
    try {
      await plan.remove(id)
      for (const l of lunches) await plan.remove(l.id)
      const gone = line ? [line, ...lunches] : []
      say('days', t('plan.removed', { title, day: label(d) }), gone.length > 0 ? () => putBack(gone) : undefined)
    } catch (e) {
      fail('days', e)
    }
  }

  /** Undo: the meal and the leftovers lunch that left with it, where they were. */
  async function putBack(lines: PlannedMeal[]) {
    for (const l of lines) {
      const s = l.savedId ? byId.get(l.savedId) : undefined
      if (s) await plan.add(s.recipe, l.day, { meal: l.meal, leftovers: l.leftovers, generated: Boolean(s.plannedUntil) })
      else if (l.restaurant) await plan.addRestaurant(l.day, l.meal, l.name ?? null)
    }
  }
  async function undo(back: () => Promise<unknown>) {
    setUndoing(true)
    try {
      await back()
      setNote(null)
    } catch (e) {
      fail('days', e)
    } finally {
      setUndoing(false)
    }
  }

  async function addOneMissing(recipe: Recipe) {
    await shopping.add(missingForList(recipe))
  }
  async function hide(recipe: Recipe) {
    try {
      await recipes.hide(household.id, recipe.title)
      say('days', t('recipe.hidden', { title: recipe.title }))
    } catch (e) {
      fail('days', e)
    }
  }

  const noteAt = (at: Place) =>
    note?.at === at &&
    (note.failed ? (
      <p role="alert" className="text-sm text-warn">
        {note.text}
      </p>
    ) : (
      <div className="flex items-center justify-between gap-2 rounded-card bg-card px-3 py-1">
        <p role="status" className="min-w-0 py-2 text-sm">
          {note.text}
        </p>
        {note.undo && (
          <Button variant="ghost" className="shrink-0 px-3! font-semibold" busy={undoing} disabled={!plan.canEdit} onClick={() => void undo(note.undo!)}>
            {t('clear.undo')}
          </Button>
        )}
      </div>
    ))

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('plan.title')} back backTo="/recipes" />
      <SavedGoneNotice />

      {saved === null || plan.plan === null ? (
        <Spinner className="self-center text-accent" />
      ) : (
        <>
          {upcoming.length > 0 &&
            (toAdd.length > 0 ? (
              <Button variant="secondary" busy={busy === 'list'} disabled={!shopping.canEdit} onClick={() => void addMissing('days')} className="text-center">
                {t('plan.addMissing', { count: toAdd.length })}
              </Button>
            ) : missing.length > 0 ? (
              <p className="text-center text-sm text-muted">{t('plan.allListed')}</p>
            ) : (
              <p className="text-center text-sm text-ok">{t('plan.allThere')}</p>
            ))}

          {noteAt('days')}

          {weekEmpty && <p className="text-sm text-muted">{t(week[0].slice(0, 7) === week[6].slice(0, 7) ? 'plan.nothingRange' : 'plan.nothingRangeMonths', dayRange(week[0], week[6], i18n.language))}</p>}

          {days.filter((d) => !weekEmpty || !week.includes(d)).map((d) => {
            const lines = rows.filter((p) => p.day === d)
            if (lines.length === 0) {
              return (
                <section key={d} aria-labelledby={`day-${d}`}>
                  <h2 className="text-sm text-muted">
                    <span id={`day-${d}`} className="inline-block font-semibold first-letter:uppercase">
                      {label(d)}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span>{t('plan.nothing')}</span>
                  </h2>
                </section>
              )
            }
            return (
              <section key={d} aria-labelledby={`day-${d}`} className="flex flex-col gap-2">
                <h2 id={`day-${d}`} className="font-semibold first-letter:uppercase">
                  {label(d)}
                </h2>
                  <ul className="flex flex-col gap-2">
                    {lines.map((p) => {
                      if (!p.savedId) {
                        const title = outTitle(p)
                        return (
                          <li key={p.id} className="flex items-center gap-3 rounded-card bg-card py-2 pr-2 pl-4">
                            <RecipeIcon title={p.name ?? ''} />
                            <div className="flex min-w-0 flex-1 flex-col">
                              <span className="text-sm font-medium text-accent">{`${t(`recipes.meal.${p.meal}`)} · ${t('plan.outShort')}`}</span>
                              <span className="font-semibold wrap-anywhere">{title}</span>
                            </div>
                            <button
                              type="button"
                              aria-label={t('plan.remove', { title, day: label(d) })}
                              disabled={!plan.canEdit}
                              onClick={() => void remove(p.id, title, d)}
                              className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted disabled:opacity-50"
                            >
                              <CloseIcon width={20} height={20} />
                            </button>
                          </li>
                        )
                      }
                      // Only a held line can have lost its recipe.
                      const s = byId.get(p.savedId) ?? held!.saved
                      return (
                        <SavedRecipeRow
                          freezer={!p.leftovers}
                          key={p.id}
                          startOpen={p.id === openMeal}
                          onFocusChange={(focused) => setHeld(focused ? { line: p, saved: s } : null)}
                          label={t(`recipes.meal.${p.meal}`) + (p.leftovers ? ` · ${t('plan.leftovers')}` : '')}
                          saved={s}
                          extraServings={extraPortions(p, upcoming)}
                          onAddMissing={addOneMissing}
                          onHide={(r) => void hide(r)}
                          disabled={!shopping.canEdit}
                          trailing={
                            <button
                              type="button"
                              aria-label={t('plan.remove', { title: s.recipe.title, day: label(d) })}
                              disabled={!plan.canEdit}
                              onClick={() => void remove(p.id, s.recipe.title, d)}
                              className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted disabled:opacity-50"
                            >
                              <CloseIcon width={20} height={20} />
                            </button>
                          }
                        />
                      )
                    })}
                  </ul>
              </section>
            )
          })}

          <Fold id="plan-ai" title={t('plan.gen.title')} open={aiOpen === true || generating} onToggle={() => !generating && setAiOpen(!aiOpen)}>
            <PlanGenerator onMessage={(text) => say('ai', text)} onError={(e) => fail('ai', e)} />
          </Fold>
          {noteAt('ai')}
          <Fold id="plan-add" title={t('plan.addMeal')} open={addOpen} onToggle={() => setAddOpen(!addOpen)}>
          {choices.length === 0 && <p className="text-muted">{t('plan.noSaved')}</p>}
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void add()
            }}
          >
            {choices.length > 0 && (
              <Segmented
                label={t('plan.kind')}
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'recipe', label: t('plan.kindRecipe') },
                  { value: 'out', label: t('plan.kindOut') },
                ]}
              />
            )}
            {out ? (
              <TextField
                id="plan-out-name"
                label={t('plan.outName')}
                hint={t('plan.outHint')}
                value={outName}
                maxLength={RESTAURANT_NAME_MAX}
                autoComplete="off"
                onChange={(e) => setOutName(e.target.value)}
              />
            ) : (
              <SelectField
                id="plan-recipe"
                label={t('plan.recipe')}
                value={chosen?.id ?? ''}
                onChange={(e) => setRecipeId(e.target.value)}
                options={choices.map((s) => ({ value: s.id, label: (s.starred ? '★ ' : '') + s.recipe.title }))}
                className="w-full"
              />
            )}
            {/* Side by side when both fit, else one under the other. */}
            <div className="flex flex-wrap gap-2">
              <div className="min-w-0 flex-[3_1_10rem]">
                <SelectField
                  id="plan-day"
                  label={t('plan.day')}
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                  options={week.map((d) => ({ value: d, label: label(d) }))}
                  className="w-full px-3!"
                />
              </div>
              <div className="min-w-0 flex-[2_1_7rem]">
                <SelectField
                  id="plan-meal"
                  label={t('plan.meal')}
                  value={meal}
                  onChange={(e) => setMeal(e.target.value as PlanMeal)}
                  options={PLAN_MEALS.map((m) => ({ value: m, label: t(`recipes.meal.${m}`) }))}
                  className="w-full px-3!"
                />
              </div>
            </div>
            {/* Above the button just tapped, so it is seen; with what the week is now missing. */}
            {note?.at === 'add' && (
              <div ref={added} className="flex scroll-mb-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+4rem)] flex-col gap-2">
                {noteAt('add')}
                {!note.failed && toAdd.length > 0 && (
                  <Button variant="secondary" busy={busy === 'list'} disabled={!shopping.canEdit} onClick={() => void addMissing('add')} className="text-center">
                    {t('plan.addMissing', { count: toAdd.length })}
                  </Button>
                )}
              </div>
            )}
            <Button type="submit" busy={busy === 'plan'} disabled={!plan.canEdit}>
              {t(out ? 'plan.addOut' : 'plan.add')}
            </Button>
          </form>

          </Fold>
          {/* Folded after planning: the message stays. */}
          {!addOpen && noteAt('add')}
        </>
      )}
    </div>
  )
}
