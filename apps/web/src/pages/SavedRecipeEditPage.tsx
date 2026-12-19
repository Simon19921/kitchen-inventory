import { useRef, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { Button, TextField } from '../components/ui'
import { CloseIcon, PlusIcon } from '../components/icons'
import { MAX_SERVINGS, MIN_SERVINGS } from '../lib/scale'
import { ServiceError, type Recipe, type RecipeIngredient, type SavedRecipe } from '../services/types'
import { useSavedRecipes } from '../state/saved'

export const EDIT_LIMITS = { ingredients: 40, steps: 25, name: 100, quantity: 50, step: 600, note: 500, minutes: 600 } as const

/**
 * Edit a saved recipe (2026-12-19, plan 6d): fix an amount or a step the AI read wrong, rename
 * it, change its time or servings, add a note. The saved recipe is the household's own copy; its
 * source link stays. What the household has is worked out again from the inventory when shown.
 */
export function SavedRecipeEditPage() {
  const { t } = useTranslation()
  const { id } = useParams()
  const { saved } = useSavedRecipes()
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

function EditForm({ current }: { current: SavedRecipe }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const routerLocation = useLocation()
  const { canEdit, update } = useSavedRecipes()
  const original = current.recipe
  const [title, setTitle] = useState(original.title)
  const [minutes, setMinutes] = useState(String(original.minutes))
  const [servings, setServings] = useState(original.servings > 0 ? String(original.servings) : '')
  const [rows, setRows] = useState<Row[]>(() => original.ingredients.map((g) => ({ key: key(), name: g.name, quantity: g.quantity ?? '', from: g })))
  const [steps, setSteps] = useState<Step[]>(() => original.steps.map((s) => ({ key: key(), text: s })))
  const [note, setNote] = useState(original.note ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [titleError, setTitleError] = useState<string | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const focusNext = useRef<string | null>(null)

  const leave = () => {
    // Back to where the person came from; to the saved recipes when opened directly.
    if (routerLocation.key !== 'default') navigate(-1)
    else navigate('/recipes/saved', { replace: true })
  }

  const minutesValue = Number(minutes)
  const minutesOk = Number.isInteger(minutesValue) && minutesValue >= 1 && minutesValue <= EDIT_LIMITS.minutes
  const servingsValue = servings.trim() === '' ? 0 : Number(servings)
  const servingsOk = servingsValue === 0 ? original.servings === 0 : Number.isInteger(servingsValue) && servingsValue >= MIN_SERVINGS && servingsValue <= MAX_SERVINGS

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
      ...original,
      title: title.trim(),
      minutes: minutesValue,
      servings: servingsValue,
      ingredients,
      steps: steps.map((s) => s.text.trim()).filter(Boolean),
      note: note.trim(),
    }
    if (!recipe.note) delete recipe.note
    return recipe
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!title.trim()) {
      setTitleError(t('editRecipe.titleRequired'))
      titleRef.current?.focus()
      return
    }
    setTitleError(null)
    setBusy(true)
    try {
      await update(current.id, edited())
      leave()
    } catch (err) {
      const code = err instanceof ServiceError ? err.code : 'unknown'
      if (code === 'saved_exists') {
        setTitleError(t('errors.saved_exists'))
        titleRef.current?.focus()
      } else setError(t(`errors.${code}`))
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
      <PageHeader title={t('editRecipe.title')} backTo="/recipes/saved" />
      {!canEdit && (
        <p role="status" className="rounded-card bg-card p-3 text-sm">
          {t('editRecipe.offline')}
        </p>
      )}
      <TextField
        ref={titleRef}
        label={t('editRecipe.name')}
        id="edit-title"
        value={title}
        maxLength={200}
        error={titleError}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label={t('editRecipe.minutes')}
          id="edit-minutes"
          inputMode="numeric"
          value={minutes}
          error={minutesOk ? undefined : t('editRecipe.minutesRange', { max: EDIT_LIMITS.minutes })}
          onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))}
        />
        <TextField
          label={t('editRecipe.servings')}
          id="edit-servings"
          inputMode="numeric"
          value={servings}
          error={servingsOk ? undefined : t('editRecipe.servingsRange', { min: MIN_SERVINGS, max: MAX_SERVINGS })}
          onChange={(e) => setServings(e.target.value.replace(/\D/g, ''))}
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-lg font-semibold">{t('editRecipe.ingredients')}</legend>
        {rows.length > 0 && (
          <p aria-hidden="true" className="grid grid-cols-[1fr_7rem_var(--spacing-touch)] gap-2 text-sm text-muted">
            <span>{t('editRecipe.ingredient')}</span>
            <span>{t('editRecipe.amount')}</span>
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {rows.map((r, i) => (
            <li key={r.key} className="grid grid-cols-[1fr_7rem_var(--spacing-touch)] items-center gap-2">
              <input
                ref={ref(`ing-${r.key}`)}
                aria-label={t('editRecipe.ingredientN', { n: i + 1 })}
                value={r.name}
                maxLength={EDIT_LIMITS.name}
                onChange={(e) => setRow(r.key, { name: e.target.value })}
                className={inputClass}
              />
              <input
                aria-label={t('editRecipe.amountN', { n: i + 1 })}
                value={r.quantity}
                maxLength={EDIT_LIMITS.quantity}
                onChange={(e) => setRow(r.key, { quantity: e.target.value })}
                className={inputClass}
              />
              <button
                type="button"
                aria-label={t('editRecipe.removeIngredient', { name: r.name.trim() || t('editRecipe.ingredientN', { n: i + 1 }) })}
                onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}
                className="flex size-touch items-center justify-center rounded-pill text-muted"
              >
                <CloseIcon width={20} height={20} />
              </button>
            </li>
          ))}
        </ul>
        {rows.length < EDIT_LIMITS.ingredients && (
          <Button variant="ghost" onClick={addRow} className="self-start px-0">
            <PlusIcon width={20} height={20} />
            {t('editRecipe.addIngredient')}
          </Button>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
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
          <Button variant="ghost" onClick={addStep} className="self-start px-0">
            <PlusIcon width={20} height={20} />
            {t('editRecipe.addStep')}
          </Button>
        )}
      </fieldset>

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

      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-1 pb-4">
        <Button type="submit" busy={busy} disabled={!canEdit || !minutesOk || !servingsOk}>
          {t('editRecipe.save')}
        </Button>
        <Button variant="ghost" onClick={leave}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}
