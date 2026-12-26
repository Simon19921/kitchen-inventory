import { useRef, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChangeWithAi } from '../components/ChangeWithAi'
import { PageHeader } from '../components/PageHeader'
import { Button, Segmented, TextField } from '../components/ui'
import { CloseIcon, PlusIcon } from '../components/icons'
import { recipeKey, titleKey } from '../lib/recipes'
import { MAX_SERVINGS, MIN_SERVINGS } from '../lib/scale'
import { useMounted } from '../lib/useMounted'
import { MEAL_TYPES, ServiceError, type MealType, type Recipe, type RecipeIngredient, type SavedRecipe } from '../services/types'
import { useSavedRecipes } from '../state/saved'
import { useKeepTyped, useTypedBefore } from '../state/typed'
import { useMyHousehold } from '../state/household'

export const EDIT_LIMITS = { ingredients: 40, steps: 25, name: 100, quantity: 50, step: 600, note: 500, minutes: 600 } as const

/**
 * Edit a saved recipe (2026-12-19, plan 6d): fix an amount or a step the AI read wrong, rename
 * it, change its time or servings, add a note. The saved recipe is the household's own copy; its
 * source link stays. What the household has is worked out again from the inventory when shown.
 * Or say what to change and the AI fills in the form (owner request 2026-12-22).
 *
 * Without an id: a new meal without a recipe (a fondue, a raclette; owner request 2026-12-19), a
 * name and what it needs. It is saved like a recipe, so it can be starred, planned, checked
 * against the inventory and its missing items added to the list.
 */
export function SavedRecipeEditPage() {
  const { t } = useTranslation()
  const { id } = useParams()
  const { saved } = useSavedRecipes()
  if (id === undefined) return <EditForm current={null} />
  const current = saved?.find((s) => s.id === id)
  if (!current) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={t('editRecipe.title')} backTo="/recipes/saved" />
        <p className="text-muted">{saved === null ? t('common.loading') : t('editRecipe.gone')}</p>
      </div>
    )
  }
  return <EditForm key={current.id} current={current} />
}

type Row = { key: number; name: string; quantity: string; from: RecipeIngredient | null }
// Keys for the rows on screen (never saved).
let lastKey = 0
const key = () => ++lastKey
type Step = { key: number; text: string }
/** What the form holds, kept when it is left without saving. */
type Typed = { original: Recipe; was: Recipe; base: Recipe; starred: boolean; title: string; mealType: MealType; minutes: string; servings: string; rows: Row[]; steps: Step[]; note: string }

/** A new meal without a recipe: no time, difficulty or steps; supper by default. */
function newMeal(servings: number): Recipe {
  return { title: '', kind: 'meal', mealType: 'supper', minutes: 0, difficulty: 'easy', servings, ingredients: [], steps: [], source: null }
}

/** `draft`: a recipe not saved yet, saved by this form. `onDone`: shown inside the full-screen
 *  card, not as a page; told the saved recipe, or nothing when cancelled. */
export function EditForm({ current, draft, gone = false, onDone }: { current: SavedRecipe | null; draft?: Recipe; gone?: boolean; onDone?: (saved?: SavedRecipe) => void }) {
  const creating = !current && !draft
  const { t } = useTranslation()
  const navigate = useNavigate()
  const routerLocation = useLocation()
  const { canEdit, update, save, find, reload } = useSavedRecipes()
  const usual = useMyHousehold().household.defaultServings ?? 0
  // The recipe being edited, or a new meal (for the household's usual portions, when set).
  const typedName = `recipe:${current?.id ?? (draft ? `draft:${recipeKey(draft)}` : 'new')}`
  const before = useTypedBefore<Typed>(typedName)
  const [original] = useState(() => before?.original ?? current?.recipe ?? draft ?? newMeal(usual))
  // The saved version that Save may write over: the one the form was filled from.
  const [was, setWas] = useState(before?.was ?? original)
  const sent = useRef<Recipe[]>([])
  // Another phone changed it: once told, the next Save replaces that newer version.
  const [changedElsewhere, setChangedElsewhere] = useState(false)
  if (changedElsewhere && current) {
    setChangedElsewhere(false)
    setWas(current.recipe)
  }
  // What the form doesn't show (difficulty, tags, tip): the AI's after a change by asking.
  const [base, setBase] = useState(before?.base ?? original)
  const [changing, setChanging] = useState(false)
  const meal = original.kind === 'meal'
  const [starred, setStarred] = useState(before?.starred ?? current?.starred ?? !draft)
  const [title, setTitle] = useState(before?.title ?? original.title)
  // Breakfast, lunch, supper…: the saved recipes can be filtered by it (owner request 2026-12-19).
  const [mealType, setMealType] = useState<MealType>(before?.mealType ?? original.mealType)
  const [minutes, setMinutes] = useState(before?.minutes ?? String(original.minutes))
  const [servings, setServings] = useState(before ? before.servings : original.servings > 0 ? String(original.servings) : '')
  // A new meal opens with one empty line to fill.
  const [rows, setRows] = useState<Row[]>(() =>
    before ? before.rows : !creating ? original.ingredients.map((g) => ({ key: key(), name: g.name, quantity: g.quantity ?? '', from: g })) : [{ key: key(), name: '', quantity: '', from: null }],
  )
  const [steps, setSteps] = useState<Step[]>(() => before?.steps ?? original.steps.map((s) => ({ key: key(), text: s })))
  const [note, setNote] = useState(before?.note ?? original.note ?? '')
  const [busy, setBusy] = useState(false)
  const forgetTyped = useKeepTyped(typedName, { original, was, base, starred, title, mealType, minutes, servings, rows, steps, note } satisfies Typed, busy)
  const [error, setError] = useState<string | null>(null)
  const [titleError, setTitleError] = useState<string | null>(null)
  const [itemsError, setItemsError] = useState<string | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const focusNext = useRef<string | null>(null)

  const mounted = useMounted()
  const leave = (saved?: SavedRecipe) => {
    // Gone elsewhere while it was saving: they stay there.
    if (!mounted.current) return
    if (onDone) return onDone(saved)
    // Back to where the person came from; to the saved recipes when opened directly.
    if (routerLocation.key !== 'default') navigate(-1)
    else navigate('/recipes/saved', { replace: true })
  }

  const minutesValue = Number(minutes)
  // A meal has no time to give.
  const minutesOk = meal || (Number.isInteger(minutesValue) && minutesValue >= 1 && minutesValue <= EDIT_LIMITS.minutes)
  const servingsValue = servings.trim() === '' ? 0 : Number(servings)
  // Blank is fine for a meal (no scaling) and for a recipe that had no servings.
  const servingsOk = servingsValue === 0 ? meal || original.servings === 0 : Number.isInteger(servingsValue) && servingsValue >= MIN_SERVINGS && servingsValue <= MAX_SERVINGS

  function edited(): Recipe {
    const ingredients: RecipeIngredient[] = rows
      .filter((r) => r.name.trim())
      .map((r) => {
        const name = r.name.trim()
        const quantity = r.quantity.trim() || null
        // Same food: keep what the app knew about it (in the inventory, a staple, a substitute).
        if (r.from && r.from.name.trim() === name) return { ...r.from, quantity }
        return { name, quantity, status: r.from?.status === 'staple' ? 'staple' : 'missing', itemId: null }
      })
    const recipe: Recipe = {
      ...base,
      title: title.trim(),
      mealType,
      minutes: meal ? 0 : minutesValue,
      servings: servingsValue,
      ingredients,
      steps: steps.map((s) => s.text.trim()).filter(Boolean),
      note: note.trim(),
    }
    if (!recipe.note) delete recipe.note
    return recipe
  }

  /** Fills in the form with the changed recipe; gives back what puts the form as it was. */
  function fill(r: Recipe): () => void {
    const before = { base, title, mealType, minutes, servings, rows, steps }
    const { tags: _tags, tip: _tip, ...kept } = base
    void [_tags, _tip]
    setBase({ ...kept, difficulty: r.difficulty, ...(r.tags ? { tags: r.tags } : {}), ...(r.tip ? { tip: r.tip } : {}) })
    setTitle(r.title)
    setTitleError(null)
    setItemsError(null)
    setMealType(r.mealType)
    setMinutes(String(r.minutes))
    setServings(r.servings > 0 ? String(r.servings) : '')
    setRows(r.ingredients.map((g) => ({ key: key(), name: g.name, quantity: g.quantity ?? '', from: g })))
    setSteps(r.steps.map((text) => ({ key: key(), text })))
    return () => {
      setBase(before.base)
      setTitle(before.title)
      setMealType(before.mealType)
      setMinutes(before.minutes)
      setServings(before.servings)
      setRows(before.rows)
      setSteps(before.steps)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!title.trim()) {
      setTitleError(t(meal ? 'meal.titleRequired' : 'editRecipe.titleRequired'))
      titleRef.current?.focus()
      return
    }
    setTitleError(null)
    // A meal is its list: at least one item (questions about it need one too).
    if (meal && !rows.some((r) => r.name.trim())) {
      setItemsError(t('meal.itemsRequired'))
      if (rows.length === 0) addRow()
      else document.getElementById(`ing-${rows[0].key}`)?.focus()
      return
    }
    setItemsError(null)
    // A new meal never replaces a recipe of the same name.
    if (!current && sent.current.length === 0 && find(title.trim())) {
      setTitleError(t('errors.saved_exists'))
      titleRef.current?.focus()
      return
    }
    setBusy(true)
    const now = edited()
    try {
      // A try with no answer may have got through: found first, whatever the name is now.
      let earlier: SavedRecipe | undefined
      if (!current && sent.current.length > 0) {
        const list = await reload()
        if (!list) throw new ServiceError('network')
        earlier = list.find((s) => sent.current.some((r) => recipeKey(r) === recipeKey(s.recipe)))
        if (!earlier && list.some((s) => titleKey(s.recipe.title) === titleKey(now.title))) throw new ServiceError('saved_exists')
      }
      const done = current
        ? await update(current.id, now, was, ...sent.current)
        : earlier
          ? await update(earlier.id, now, earlier.recipe)
          : await save(now, starred)
      // Save never writes over a recipe of that name, it gives that one back (saved on the other
      // phone meanwhile): what was typed must not be lost for it.
      if (!current && recipeKey(done.recipe) !== recipeKey(now)) throw new ServiceError('saved_exists')
      leave(done)
    } catch (err) {
      const code = err instanceof ServiceError ? err.code : 'unknown'
      if (code === 'saved_exists') {
        setTitleError(t('errors.saved_exists'))
        titleRef.current?.focus()
      } else if (code === 'saved_changed') {
        setChangedElsewhere(true)
        setError(t('editRecipe.changedElsewhere'))
      } else {
        // It may have been saved without an answer: then it is this phone's change, not another's.
        sent.current.push(now)
        setError(t(`errors.${code}`))
      }
      setBusy(false)
    }
  }

  const ref = (id: string) => (el: HTMLElement | null) => {
    if (el && focusNext.current === id) {
      focusNext.current = null
      el.focus()
    }
  }
  function addRow() {
    const k = key()
    focusNext.current = `ing-${k}`
    setRows((r) => [...r, { key: k, name: '', quantity: '', from: null }])
  }
  function addStep() {
    const k = key()
    focusNext.current = `step-${k}`
    setSteps((s) => [...s, { key: k, text: '' }])
  }
  const setRow = (k: number, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.key === k ? { ...x, ...patch } : x)))
  const inputClass = 'min-h-touch min-w-0 rounded-card border border-border bg-card-raised px-3 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none'

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-5" noValidate>
      {onDone ? (
        <h2 className="text-xl font-bold">{t(meal ? 'meal.editTitle' : 'editRecipe.title')}</h2>
      ) : (
        <PageHeader title={t(creating ? 'meal.newTitle' : meal ? 'meal.editTitle' : 'editRecipe.title')} backTo="/recipes/saved" />
      )}
      {creating && <p className="text-muted">{t('meal.intro')}</p>}
      {gone && (
        <p role="status" className="rounded-card bg-card-raised p-3 text-sm">
          {t('editRecipe.gone')} {t('editRecipe.goneKeep')}
        </p>
      )}
      {!canEdit && (
        <p role="status" className="rounded-card bg-card p-3 text-sm">
          {t('editRecipe.offline')}
        </p>
      )}
      {!creating && (
        <ChangeWithAi recipe={() => ({ ...edited(), title: title.trim() || original.title })} disabled={!canEdit || busy || !rows.some((r) => r.name.trim())} onBusy={setChanging} onChange={fill} />
      )}
      {/* Nothing typed here can be lost to an answer on its way. */}
      <div inert={changing} className={`flex flex-col gap-5 ${changing ? 'opacity-50' : ''}`}>
        <TextField
          ref={titleRef}
          label={t('editRecipe.name')}
          id="edit-title"
          placeholder={meal ? t('meal.namePlaceholder') : undefined}
          value={title}
          maxLength={200}
          error={titleError}
          onChange={(e) => setTitle(e.target.value)}
        />
        <div className="flex flex-col gap-2">
          <span className="font-medium" aria-hidden="true">
            {t('recipes.mealLabel')}
          </span>
          <Segmented scroll label={t('recipes.mealLabel')} value={mealType} onChange={setMealType} options={MEAL_TYPES.map((m) => ({ value: m, label: t(`recipes.meal.${m}`) }))} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {!meal && (
            <TextField
              label={t('editRecipe.minutes')}
              id="edit-minutes"
              inputMode="numeric"
              value={minutes}
              error={minutesOk ? undefined : t('editRecipe.minutesRange', { max: EDIT_LIMITS.minutes })}
              onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))}
            />
          )}
          <TextField
            label={t('editRecipe.servings')}
            id="edit-servings"
            inputMode="numeric"
            value={servings}
            error={servingsOk ? undefined : t('editRecipe.servingsRange', { min: MIN_SERVINGS, max: MAX_SERVINGS })}
            onChange={(e) => setServings(e.target.value.replace(/\D/g, ''))}
          />
        </div>

        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-lg font-semibold">{t(meal ? 'meal.items' : 'editRecipe.ingredients')}</legend>
          {rows.length > 0 && (
            <p aria-hidden="true" className="grid grid-cols-[1fr_7rem_var(--spacing-touch)] gap-2 text-sm text-muted">
              <span>{t(meal ? 'meal.item' : 'editRecipe.ingredient')}</span>
              <span>{t('editRecipe.amount')}</span>
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {rows.map((r, i) => (
              <li key={r.key} className="flex flex-wrap items-center justify-end gap-2">
                <input
                  id={`ing-${r.key}`}
                  ref={ref(`ing-${r.key}`)}
                  aria-label={t(meal ? 'meal.itemN' : 'editRecipe.ingredientN', { n: i + 1 })}
                  value={r.name}
                  maxLength={EDIT_LIMITS.name}
                  onChange={(e) => setRow(r.key, { name: e.target.value })}
                  className={`${inputClass} min-w-[9rem]! flex-1`}
                />
                <input
                  aria-label={t(meal ? 'meal.amountN' : 'editRecipe.amountN', { n: i + 1 })}
                  value={r.quantity}
                  maxLength={EDIT_LIMITS.quantity}
                  onChange={(e) => setRow(r.key, { quantity: e.target.value })}
                  className={`${inputClass} w-28!`}
                />
                <button
                  type="button"
                  aria-label={t('editRecipe.removeIngredient', { name: r.name.trim() || t(meal ? 'meal.itemN' : 'editRecipe.ingredientN', { n: i + 1 }) })}
                  onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}
                  className="flex size-touch items-center justify-center rounded-pill text-muted"
                >
                  <CloseIcon width={20} height={20} />
                </button>
              </li>
            ))}
          </ul>
          {rows.length < EDIT_LIMITS.ingredients && (
            <Button variant="ghost" onClick={addRow} className="self-start px-0!">
              <PlusIcon width={20} height={20} />
              {t(meal ? 'meal.addItem' : 'editRecipe.addIngredient')}
            </Button>
          )}
          {itemsError && (
            <p role="alert" className="text-sm text-warn">
              {itemsError}
            </p>
          )}
        </fieldset>

        {!meal && (
          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="mb-2 text-lg font-semibold">{t('editRecipe.steps')}</legend>
            <ol className="flex flex-col gap-3">
              {steps.map((s, i) => (
                <li key={s.key} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <label htmlFor={`step-${s.key}`} className="font-medium">
                      {t('editRecipe.stepN', { n: i + 1 })}
                    </label>
                    <button
                      type="button"
                      aria-label={t('editRecipe.removeStep', { n: i + 1 })}
                      onClick={() => setSteps((x) => x.filter((y) => y.key !== s.key))}
                      className="-my-2 flex size-touch items-center justify-center rounded-pill text-muted"
                    >
                      <CloseIcon width={20} height={20} />
                    </button>
                  </div>
                  <textarea
                    id={`step-${s.key}`}
                    ref={ref(`step-${s.key}`)}
                    value={s.text}
                    rows={3}
                    maxLength={EDIT_LIMITS.step}
                    onChange={(e) => setSteps((x) => x.map((y) => (y.key === s.key ? { ...y, text: e.target.value } : y)))}
                    className={`${inputClass} py-2`}
                  />
                </li>
              ))}
            </ol>
            {steps.length < EDIT_LIMITS.steps && (
              <Button variant="ghost" onClick={addStep} className="self-start px-0!">
                <PlusIcon width={20} height={20} />
                {t('editRecipe.addStep')}
              </Button>
            )}
          </fieldset>
        )}

        <div className="flex flex-col gap-1">
          <label htmlFor="edit-note" className="text-lg font-semibold">
            {t('editRecipe.note')}
          </label>
          <p id="edit-note-hint" className="text-sm text-muted">
            {t('editRecipe.noteHint')}
          </p>
          <textarea
            id="edit-note"
            aria-describedby="edit-note-hint"
            value={note}
            rows={3}
            maxLength={EDIT_LIMITS.note}
            onChange={(e) => setNote(e.target.value)}
            className={`${inputClass} py-2`}
          />
        </div>

        {creating && (
          <label className="flex min-h-touch items-center gap-3">
            <input type="checkbox" checked={starred} onChange={(e) => setStarred(e.target.checked)} className="size-6 shrink-0 accent-[var(--color-accent)]" />
            <span>{t('meal.favorite')}</span>
          </label>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-1 pb-4">
        <Button type="submit" busy={busy} disabled={!canEdit || changing || !minutesOk || !servingsOk}>
          {t(creating ? 'meal.save' : 'editRecipe.save')}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            // Cancelled inside the card: opened again, the form starts from the recipe.
            if (onDone) forgetTyped()
            leave()
          }}
        >
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}
