import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CookedReview, type Taken } from './CookedReview'
import { RecipeIcon } from './FoodIcon'
import { Button, Spinner, TextField } from './ui'
import { aiLanguage } from '../lib/aiLanguage'
import { sameAmount } from '../lib/noAnswer'
import { dishMatches, titleKey, withInventory } from '../lib/recipes'
import { MAX_SERVINGS, MIN_SERVINGS, forHousehold, scaleRecipe } from '../lib/scale'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type AIUsage, type Recipe } from '../services/types'
import { useInventory } from '../state/inventory'
import { useMyHousehold } from '../state/household'
import { useSavedRecipes } from '../state/saved'

type Option = { key: string; recipe: Recipe; saved: boolean }

/**
 * A dish the household cooked, from Tell the app (owner request 2026-12-21): the recipes that
 * could be it (saved ones first, then the AI's, found at once when none is saved), the person
 * picks the closest and says how many portions were made, then fixes what is left of each
 * ingredient (CookedReview). Items the sentence's own changes already cover are left out. `done` is
 * kept by the page, so coming back to it never takes the dish off a second time.
 */
export function CookedDish({
  dish,
  exclude,
  taken,
  done,
  onDone,
  onSaving,
  onTaken,
}: {
  dish: string
  exclude: string[]
  /** What a save of this dish that failed has taken off: not taken off again, by this dish only. */
  taken: Taken[]
  done: number | null
  onDone: (changed: number) => void
  onSaving: (on: boolean) => void
  onTaken: (taken: Taken[]) => void
}) {
  const { t, i18n } = useTranslation()
  const { household } = useMyHousehold()
  const { recipes } = useServices()
  const kept = useSavedRecipes()
  const { items, canEdit } = useInventory()
  const language = aiLanguage(i18n.resolvedLanguage)
  const [found, setFound] = useState<{ recipes: Recipe[]; usage: AIUsage | null } | null>(null)
  const [finding, setFinding] = useState(false)
  const [error, setError] = useState<ServiceError | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [portions, setPortions] = useState('')
  const [savedNow, setSavedNow] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const fromSaved = useMemo(
    () => (kept.saved ?? []).filter((s) => dishMatches(s.recipe.title, dish)).slice(0, 3),
    [kept.saved, dish],
  )
  const options: Option[] = useMemo(() => {
    const seen = new Set<string>()
    const list: Option[] = []
    for (const s of fromSaved) list.push({ key: `s:${s.id}`, recipe: withInventory(forHousehold(s.recipe, household.defaultServings), items ?? [], true), saved: true })
    for (const r of found?.recipes ?? []) list.push({ key: `f:${titleKey(r.title)}`, recipe: r, saved: Boolean(kept.find(r.title)) })
    return list.filter((o) => !seen.has(titleKey(o.recipe.title)) && seen.add(titleKey(o.recipe.title)))
  }, [fromSaved, found, items, household.defaultServings, kept])

  async function find() {
    setFinding(true)
    setError(null)
    try {
      const answer = await recipes.suggest(household.id, { mode: 'chat', mealType: 'supper', text: t('tell.cookedAsk', { dish }) }, language)
      setFound({ recipes: answer.recipes, usage: answer.usage })
    } catch (e) {
      setError(e instanceof ServiceError ? e : new ServiceError('unknown'))
    } finally {
      setFinding(false)
    }
  }

  // No saved recipe for it: look for some at once (once, once the saved list is known).
  const asked = useRef(false)
  useEffect(() => {
    if (done !== null || asked.current || !kept.saved || fromSaved.length > 0) return
    asked.current = true
    void find()
    // Only when the saved list arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept.saved, fromSaved.length])

  const gone = taken.filter((x) => x.sent === undefined || sameAmount(x.sent, items?.find((i) => i.id === x.id)?.quantity)).map((x) => x.id)
  const choice = options.find((o) => o.key === chosen) ?? null
  const count = Number(portions)
  const goodCount = Number.isInteger(count) && count >= MIN_SERVINGS && count <= MAX_SERVINGS
  const recipe = choice ? (goodCount ? scaleRecipe(choice.recipe, count) : choice.recipe) : null
  const id = `cooked-${titleKey(dish).replace(/ /g, '-')}`

  function pick(key: string) {
    setChosen(key)
    const o = options.find((x) => x.key === key)
    setPortions(o?.recipe.servings ? String(o.recipe.servings) : '')
  }

  function finish(changed: number) {
    onDone(changed)
    // As on a recipe card: a saved recipe remembers when it was made (the week plan goes by it).
    const copy = choice && kept.find(choice.recipe.title)
    if (copy) void kept.markCooked(copy.id).catch(() => undefined)
  }

  async function save(r: Recipe) {
    setSaving(true)
    setSaveError(null)
    try {
      await kept.save(r, false)
      setSavedNow(true)
    } catch (e) {
      setSaveError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-card bg-card p-4">
      <h3 id={id} className="font-bold">
        {t('tell.cookedTitle', { dish })}
      </h3>
      {done !== null ? (
        <div role="status" className="flex flex-col gap-2">
          <p>{done > 0 ? t('cooked.saved', { count: done }) : t('cooked.savedNothing')}</p>
          {choice && !choice.saved && !savedNow && kept.canEdit && (
            <Button variant="secondary" busy={saving} onClick={() => void save(choice.recipe)}>
              {t('tell.cookedSave')}
            </Button>
          )}
          {saveError && (
            <p role="alert" className="text-sm text-warn">
              {saveError}
            </p>
          )}
          {savedNow && <p className="text-sm text-muted">{t('tell.saved', { title: choice?.recipe.title ?? '' })}</p>}
        </div>
      ) : (
        <>
          <p className="text-sm text-muted">{t('tell.cookedIntro')}</p>
          {options.length > 0 && (
            <fieldset className="flex min-w-0 flex-col gap-2">
              <legend className="mb-1 font-medium">{t('tell.cookedWhich')}</legend>
              {options.map((o) => {
                const names = o.recipe.ingredients.filter((g) => g.status !== 'staple').map((g) => g.name)
                return (
                  <label key={o.key} className={`flex min-h-touch items-center gap-3 rounded-card border p-3 ${chosen === o.key ? 'border-accent' : 'border-border'}`}>
                    <input type="radio" name={id} checked={chosen === o.key} onChange={() => pick(o.key)} className="size-5 shrink-0 accent-[var(--color-accent)]" />
                    <RecipeIcon title={o.recipe.title} ingredients={names} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold wrap-anywhere">{o.recipe.title}</span>
                      {o.saved && <span className="block text-sm text-accent">{t('tell.cookedSaved')}</span>}
                      <span className="block text-sm text-muted wrap-anywhere">{names.slice(0, 6).join(', ')}{names.length > 6 ? '…' : ''}</span>
                    </span>
                  </label>
                )
              })}
            </fieldset>
          )}
          <div aria-live="polite" className="empty:hidden">
            {finding && (
              <p className="flex items-center gap-2 text-muted">
                <Spinner />
                {t('tell.cookedFinding')}
              </p>
            )}
          </div>
          {error && (
            <p role="alert" className="text-sm text-warn">
              {error.code === 'household_limit' ? t('recipes.limit') : t(`errors.${error.code}`)}
            </p>
          )}
          {found && found.recipes.length === 0 && options.length === 0 && <p className="text-muted">{t('tell.noRecipe')}</p>}
          {!finding && !found && (
            <Button variant="ghost" onClick={() => void find()} disabled={!canEdit}>
              {t(fromSaved.length > 0 ? 'tell.cookedMore' : 'tell.cookedFind')}
            </Button>
          )}
          {found?.usage && <p className="text-sm text-muted">{t('recipes.usage', found.usage)}</p>}
          {choice && recipe && (
            <>
              <TextField
                id={`${id}-portions`}
                label={t('tell.cookedPortions')}
                hint={t('tell.cookedPortionsHint')}
                value={portions}
                inputMode="numeric"
                onChange={(e) => setPortions(e.target.value.replace(/\D/g, '').slice(0, 2))}
                error={portions && !goodCount ? t('editRecipe.servingsRange', { min: MIN_SERVINGS, max: MAX_SERVINGS }) : undefined}
              />
              <CookedReview
                // A new recipe or portion count plans again.
                key={`${choice.key}:${recipe.servings ?? ''}`}
                recipe={recipe}
                exclude={[...exclude, ...gone]}
                allowAdd
                onDone={finish}
                onSaving={onSaving}
                onTaken={onTaken}
                onCancel={() => setChosen(null)}
              />
            </>
          )}
          {!choice && (
            <Button variant="ghost" onClick={() => onDone(0)}>
              {t('tell.cookedSkip')}
            </Button>
          )}
        </>
      )}
    </section>
  )
}
