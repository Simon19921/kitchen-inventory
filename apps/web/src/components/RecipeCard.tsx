import { pictureUrl, recipePictureUrl } from '../lib/foodPictures'
import { useEffect, useId, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ServiceError, type Recipe, type SavedRecipe } from '../services/types'
import { Button, ConfirmAction } from './ui'
import { AskRecipe } from './AskRecipe'
import { RecipeFocus } from './RecipeFocus'
import { RecipeEditor } from './RecipeEditor'
import { CookedReview } from './CookedReview'
import { EatOffer } from './EatReminder'
import { LeftoversPrompt } from './LeftoversPrompt'
import { CookingMode } from './CookingMode'
import { PlanButton } from './PlanButton'
import { Disclosure } from './Disclosure'
import { ChevronRightIcon, MinusIcon, PlusIcon, PotIcon, StarIcon } from './icons'
import { frozenIngredients, isSearchResult, recipeKey, withInventory } from '../lib/recipes'
import { MAX_SERVINGS, MIN_SERVINGS, scaleQuantity, scaleRecipe } from '../lib/scale'
import { leftoverServings } from '../lib/leftovers'
import { inUnits, sameText } from '../lib/metric'
import { temperatureText } from '../lib/temperature'
import { WhichFood, type Adapted } from './WhichFood'
import { SubstitutePanel, SwapLine, useDislikedNames } from './Substitutes'
import { carryOrigins, originAt, recipeSubstitutes, type Origin } from '../lib/substitutes'
import { firstAnyFood } from '../lib/anyFood'
import { lowTemperatures, safeTemperature } from '../lib/safeTemp'
import { useSavedRecipes } from '../state/saved'
import { useInventory } from '../state/inventory'
import { useCan, useMyHousehold, useMyProfile } from '../state/household'
import { useTemperature } from '../state/temperature'
import { usePlan } from '../state/plan'
import { quebecDay } from '../lib/week'

/** Recipes made for a food or a substitute chosen on a card, until the app closes: folding a card or leaving the
 *  screen doesn't cost another request. The key holds the recipe's own words: edited, it asks again. */
const adaptedKept = new Map<string, Adapted>()

/**
 * One recipe: time, difficulty, servings, its source, what the household has and what is
 * missing, short steps, the star (favorite), and the actions: one filled button (cooking mode, or
 * I made it when there are no steps), then I made it and add the missing items, then Plan it, Save
 * and More (a question about it, don't suggest again; on the saved list, edit and remove). The servings can be changed: amounts, cooking mode, I made it and the shopping list
 * follow; the recipe is saved as it came.
 */
export function RecipeCard({
  recipe: given,
  onAddMissing,
  onHide,
  onRemove,
  onUse,
  disabled = false,
  inRow = false,
  extraServings = 0,
  onFocusChange,
}: {
  recipe: Recipe
  onAddMissing: (recipe: Recipe) => Promise<void>
  onHide: (recipe: Recipe) => void
  /** On the saved list: take it off the list. */
  onRemove?: (recipe: Recipe) => void
  /** The person started cooking, "I made it" or More: don't take the card away. */
  onUse?: () => void
  disabled?: boolean
  /** Opened under a row that already shows the picture and the title: not repeated. */
  inRow?: boolean
  /** Portions on top of the usual ones (kept as leftovers). */
  extraServings?: number
  /** Told while the card is full screen: the page keeps its place for it. */
  onFocusChange?: (focused: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  // Opens at the household's usual portions (More → Food and recipes), if it has one.
  const { household } = useMyHousehold()
  const usual = household.defaultServings
  const kept = useSavedRecipes()
  const { items } = useInventory()
  // Full screen, and its form (owner request 2026-12-25). Edited from here, the card shows the
  // saved copy, also where it was a suggestion that wasn't saved.
  const [focused, setFocused] = useState(false)
  const [editing, setEditing] = useState<{ copy?: SavedRecipe; draft?: Recipe; gone?: boolean } | null>(null)
  const [editedId, setEditedId] = useState<string | null>(null)
  const edited = kept.saved?.find((s) => s.id === editedId)
  const original = useMemo(() => (edited ? withInventory(edited.recipe, items ?? []) : given), [edited, given, items])
  // Just "meat" in the recipe: made for the one chosen, this time (2026-12-23).
  const adaptKey = household.id + recipeKey(original)
  const latestKey = useRef(adaptKey)
  useEffect(() => {
    latestKey.current = adaptKey
  }, [adaptKey])
  const [adapted, setAdapted] = useState<Adapted | null>(() => adaptedKept.get(adaptKey) ?? null)
  const [adapting, setAdapting] = useState(false)
  // Substitutes (2026-12-23): which ingredients have one, and the line whose list is open.
  const [swapping, setSwapping] = useState<number | null>(null)
  const base = useMemo(() => (adapted ? withInventory(adapted.recipe, items ?? []) : original), [adapted, original, items])
  const [wanted, setServings] = useState(() => (original.servings > 0 && usual ? Math.min(MAX_SERVINGS, usual + extraServings) : original.servings))
  // The recipe was edited meanwhile (the other phone): not the old version, nor its servings.
  const [seen, setSeen] = useState({ adaptKey, servings: original.servings })
  if (seen.adaptKey !== adaptKey) {
    setSeen({ adaptKey, servings: original.servings })
    setAdapted(adaptedKept.get(adaptKey) ?? null)
    setSwapping(null)
    if (seen.servings !== original.servings && wanted === seen.servings) setServings(original.servings)
  }
  // Leftovers can't be bought: never more portions than the inventory holds (owner report 2026-12-31).
  const leftoverMost = useMemo(() => leftoverServings(base, items ?? []), [base, items])
  const most = Math.min(MAX_SERVINGS, leftoverMost ?? MAX_SERVINGS)
  const servings = original.servings > 0 ? Math.max(MIN_SERVINGS, Math.min(wanted, most)) : wanted
  const resetTo = Math.min(original.servings, most)
  // Cups, ounces and °F shown in metric for a person whose units are metric (2026-12-19), and
  // cooking temperatures in the °C or °F they chose (2027-01-01); the switch shows the recipe as
  // written. Cooking mode, I made it and the list follow what is shown.
  const metricUser = (useMyProfile()?.units ?? 'metric') === 'metric'
  const temperature = useTemperature()
  const language = i18n.resolvedLanguage?.startsWith('fr') ? 'fr' : 'en'
  // Converted first, then scaled: millilitres and grams scale without rounding to a cup measure.
  const converted = useMemo(() => inUnits(base, metricUser ? language : null, temperature), [base, metricUser, language, temperature])
  // Chef Popote's tip follows too (its temperature alone can call for the switch).
  const convertible = useMemo(() => !sameText(converted, base) || (!!base.tip && temperatureText(base.tip, temperature) !== base.tip), [converted, base, temperature])
  // The switch says what tapping it gives: metric when amounts change, else the temperature unit.
  const amountsChange = useMemo(() => metricUser && !sameText(inUnits(base, language, null), base), [metricUser, base, language])
  const [asWritten, setAsWritten] = useState(false)
  const shown = convertible && !asWritten ? converted : base
  const recipe = scaleRecipe(shown, servings)
  const disliked = useDislikedNames(swapping !== null)
  const swaps = useMemo(() => recipeSubstitutes(base, servings, metricUser && !asWritten, items, disliked, language, adapted?.origins), [base, servings, metricUser, asWritten, items, disliked, language, adapted])
  const [cooking, setCooking] = useState(false)
  const cookButton = useRef<HTMLButtonElement>(null)
  const savedCopy = edited ?? kept.find(original.title) ?? kept.find(recipe.title)
  const starred = savedCopy?.starred ?? false
  // Google's terms: a recipe found with Google Search can't be kept (share the page instead).
  const keepable = !isSearchResult(recipe)
  const [saving, setSaving] = useState(false)
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const moreId = useId()
  const [error, setError] = useState<string | null>(null)
  /** I made it: reviewing what is left, then done (with how many items changed). */
  const [cooked, setCooked] = useState<'no' | 'review' | number>('no')
  // After "Update the inventory" the questions are far above where the button was: go to them.
  const done = useRef<HTMLDivElement>(null)
  const doneId = useId()
  const finished = typeof cooked === 'number'
  useEffect(() => {
    if (!finished) return
    done.current?.focus({ preventScroll: true })
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    done.current?.scrollIntoView?.({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
  }, [finished])
  // So does the review, opened from cooking mode or from a button at the end of the card.
  const review = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (cooked === 'review') review.current?.scrollIntoView?.({ block: 'start' })
  }, [cooked])
  const tell = useRef(onFocusChange)
  useEffect(() => {
    tell.current = onFocusChange
  })
  useEffect(() => {
    if (!focused) return
    tell.current?.(true)
    return () => tell.current?.(false)
  }, [focused])
  const inUse = focused || cooking || cooked !== 'no' || moreOpen || adapted !== null
  useEffect(() => {
    if (inUse) onUse?.()
  }, [inUse, onUse])
  // Planned meals go with a removed recipe: the question says so.
  const { plan } = usePlan()
  const planned = savedCopy !== undefined && (plan ?? []).some((p) => p.savedId === savedCopy.id && p.day >= quebecDay())
  const have = recipe.ingredients.filter((g) => g.status === 'have')
  const missing = recipe.ingredients.filter((g) => g.status === 'missing')
  const staples = recipe.ingredients.filter((g) => g.status === 'staple')
  const line = (g: Recipe['ingredients'][number]) => (g.quantity ? `${g.name} (${g.quantity})` : g.name)
  // An ingredient's line, with its list of substitutes under it when open.
  const busyChange = adapting || cooked !== 'no'
  const ingredientLine = (g: Recipe['ingredients'][number], text: string) => {
    const at = recipe.ingredients.indexOf(g)
    // Open stays openable: the disliked foods may arrive and leave its list empty.
    return swaps[at].length || swapping === at ? <SwapLine text={text} open={swapping === at} disabled={adapting} missing={g.status === 'missing'} onToggle={() => setSwapping(swapping === at ? null : at)} /> : text
  }
  const panel = (g: Recipe['ingredients'][number]) => {
    const at = recipe.ingredients.indexOf(g)
    if (swapping !== at) return null
    const origin = adapted?.origins?.[at]
    const now = scaleRecipe(base, servings)
    return (
      <SubstitutePanel
        key={g.name}
        recipe={now}
        index={at}
        shownName={g.name}
        options={swaps[at]}
        amount={(origin ? originAt(origin, servings) : now.ingredients[at]).quantity}
        disabled={adapting || cooked !== 'no'}
        onBusy={setAdapting}
        onAdapt={(a) => adapt(a, at)}
        // The only ingredient changed: the recipe as it was, without a request.
        onOriginal={origin && adapted?.oneLine ? () => adapt(null) : undefined}
        originalName={origin?.ingredient.name}
      />
    )
  }
  // What comes from the freezer needs thawing first (owner request 2026-12-19).
  // A step that stops pork at the American 63 °C (2026-12-23): Health Canada's is said.
  const tooLow = useMemo(() => [...new Set(lowTemperatures(shown).filter((m) => m !== null))], [shown])
  const frozen = useMemo(() => new Set(frozenIngredients(shown, items ?? [])), [shown, items])

  // The saved copy was overwritten with this change: its box says so, with Undo.
  const [keptChange, setKeptChange] = useState<Adapted | null>(null)
  const [undo, setUndo] = useState<{ id: string; was: Recipe; now: Recipe; key: string } | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const keptId = useId()
  const saidKept = useRef<HTMLDivElement>(null)
  // The button tapped went away with its box: the focus and the page stay on this recipe.
  function goTo(ref: typeof list, scroll: boolean) {
    requestAnimationFrame(() => {
      ref.current?.focus({ preventScroll: true })
      if (scroll) ref.current?.scrollIntoView?.({ block: ref === list ? 'start' : 'center' })
    })
  }

  /** A change adds to those already made; null goes back to the original recipe. `swapped`: the
   *  line a substitute was chosen for. */
  function adapt(change: Adapted | null, swapped?: number) {
    // The recipe was edited (the other phone) while the answer was on its way: not for this one.
    if (latestKey.current !== adaptKey) return
    let a: Adapted | null = null
    if (change) {
      // A line the change left alone keeps the amount it was first written with.
      const sentWritten = base.ingredients.map((g, i) => adapted?.written?.[i] ?? { quantity: g.quantity, servings: base.servings })
      const sent = scaleRecipe(base, servings).ingredients.map((g, i) => ({ g, written: sentWritten[i] }))
      const written = change.recipe.ingredients.map((g) => {
        const at = sent.findIndex((x) => x.g.name === g.name && x.g.quantity === g.quantity)
        return at < 0 ? { quantity: g.quantity, servings: change.recipe.servings } : sent.splice(at, 1)[0].written
      })
      const was = adapted?.origins ?? []
      const first = swapped === undefined ? null : (was[swapped] ?? null)
      const origin: Origin | null =
        swapped === undefined ? null : (first ?? { ingredient: { ...base.ingredients[swapped], quantity: sentWritten[swapped].quantity }, servings: sentWritten[swapped].servings })
      a = {
        origins: carryOrigins(base.ingredients, was, change.recipe.ingredients, origin ? { food: change.food, origin } : undefined),
        oneLine: swapped !== undefined && (!adapted || (Boolean(adapted.oneLine) && first !== null)),
        food: [...new Set([...(adapted?.food.split(', ') ?? []), change.food])].join(', '),
        recipe: change.recipe,
        changes: [...new Set([...(adapted?.changes ?? []), ...change.changes])],
        phoneOnly: Boolean(adapted?.phoneOnly || change.phoneOnly),
        written,
      }
    }
    if (a) adaptedKept.set(adaptKey, a)
    else adaptedKept.delete(adaptKey)
    setAdapted(a)
    setUndo(null)
    setAdded(false)
    setSwapping(null)
    goTo(list, a === null)
  }

  // Only over the very recipe that was changed (another one can have the same name), and only a
  // change the AI wrote in the steps too.
  const own = kept.find(original.title)
  const canKeep = keepable && kept.canEdit && adapted !== null && !adapted.phoneOnly && own !== undefined && recipeKey(own.recipe) === recipeKey(original)

  /** "Keep this version": over the saved recipe, at its own number of servings. */
  async function keepVersion() {
    if (!adapted || !own || !canKeep) return
    const was = own.recipe
    const ingredients = base.ingredients.map((g, i) => {
      const { quantity, servings: at } = adapted.written?.[i] ?? { quantity: g.quantity, servings: base.servings }
      return { ...g, quantity: was.servings > 0 && at > 0 && at !== was.servings ? scaleQuantity(quantity, was.servings / at) : quantity }
    })
    const { tags: _tags, tip: _tip, ...rest } = was
    void [_tags, _tip]
    const next: Recipe = {
      ...rest,
      title: base.title,
      mealType: base.mealType,
      minutes: base.minutes,
      difficulty: base.difficulty,
      steps: base.steps,
      ingredients,
      ...(base.tags ? { tags: base.tags } : {}),
      ...(base.tip ? { tip: base.tip } : {}),
    }
    setSaving(true)
    setError(null)
    try {
      const saved = await kept.update(own.id, next, was)
      adaptedKept.delete(adaptKey)
      setKeptChange(adapted)
      setUndo({ id: own.id, was, now: saved.recipe, key: adaptKey })
      goTo(saidKept, true)
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setSaving(false)
    }
  }

  /** Back to the recipe as it was saved, with the change still on the card. */
  async function undoKeep() {
    if (!undo) return
    setSaving(true)
    setError(null)
    try {
      await kept.update(undo.id, undo.was, undo.now)
      if (keptChange) adaptedKept.set(undo.key, keptChange)
      setKeptChange(null)
      setUndo(null)
      goTo(list, true)
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setSaving(false)
    }
  }

  async function addMissing() {
    setAdding(true)
    setError(null)
    try {
      await onAddMissing(recipe)
      setAdded(true)
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setAdding(false)
    }
  }

  // "I made it" changes the inventory: not for the "Recipes and list" level.
  const canCook = useCan().editInventory

  async function keep(star: boolean) {
    setSaving(true)
    setError(null)
    try {
      if (savedCopy) await kept.setStarred(savedCopy.id, star)
      else await kept.save(base, star)
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setSaving(false)
    }
  }

  const star = keepable && (
    <button
      type="button"
      aria-pressed={starred}
      aria-label={t('recipe.favorite')}
      disabled={!kept.canEdit || saving}
      onClick={() => void keep(!starred)}
      className="-my-2 -mr-2 flex size-touch shrink-0 items-center justify-center rounded-pill text-accent disabled:opacity-50"
    >
      <StarIcon filled={starred} />
    </button>
  )

  // Where it comes from, on the time and difficulty line (a web page gets its own link below).
  const from =
    recipe.source || recipe.kind === 'meal' ? null : t(recipe.copied === 'photo' ? 'recipe.fromPhoto' : recipe.copied === 'text' ? 'recipe.fromText' : 'recipe.suggestedByAI')
  const meta = (
    <p className="flex min-w-0 flex-1 flex-wrap gap-x-2 text-sm text-muted">
      {recipe.kind === 'meal' ? (
        <span>{t('meal.kind')}</span>
      ) : (
        <>
          <span>{t('recipe.minutes', { count: recipe.minutes })}</span>
          <span aria-hidden="true">·</span>
          <span>{t(`recipes.difficulty.${recipe.difficulty}`)}</span>
          {recipe.tags?.cuisine && recipe.tags.cuisine !== 'other' && (
            <>
              <span aria-hidden="true">·</span>
              <span>{t(`recipes.cuisine.${recipe.tags.cuisine}`)}</span>
            </>
          )}
        </>
      )}
      {from && (
        <>
          {recipe.kind !== 'meal' && <span aria-hidden="true">·</span>}
          <span>{from}</span>
        </>
      )}
    </p>
  )

  const cookable = recipe.steps.length > 0
  const editingCopy = editing?.copy ? (kept.saved?.find((s) => s.id === editing.copy?.id) ?? null) : null
  // Removed on the other phone while its form was open.
  // What was typed stays in the form, and Save keeps it as a recipe again.
  if (editing?.copy && !editingCopy) setEditing({ draft: editing.copy.recipe, gone: true })
  const formOpen = editing !== null
  const watched = editing?.copy
  const { watch } = kept
  useEffect(() => (watched ? watch(watched.id, watched.recipe.title) : undefined), [watched, watch])
  function close() {
    setFocused(false)
    setEditing(null)
  }
  function hideRecipe() {
    close()
    onHide(given)
  }
  /** A tap on the card itself, not on something in it that does something. */
  function open(e: MouseEvent<HTMLElement>) {
    const at = e.target as HTMLElement
    // Cooking mode is a portal: its taps come through here too.
    if (focused || !e.currentTarget.contains(at) || at.closest('button, a, input, textarea, select, label, summary, fieldset')) return
    if (window.getSelection()?.toString()) return
    setFocused(true)
  }
  // Under a row there is no title heading in the card: its parts come one level up.
  const Part = inRow ? 'h3' : 'h4'
  // One filled button: cooking mode, or I made it when there are no steps to cook from.
  const addButton =
    missing.length > 0 &&
    (added ? (
      <p role="status" className="min-h-touch flex-auto content-center text-center text-sm">
        {t('recipe.added')}
      </p>
    ) : (
      <Button
        variant="secondary"
        busy={adding}
        disabled={disabled}
        onClick={() => void addMissing()}
        aria-label={t('recipe.addMissingLabel', { count: missing.length })}
        className="flex-auto px-3! text-sm whitespace-nowrap"
      >
        {t('recipe.addMissing', { count: missing.length })}
      </Button>
    ))
  const madeSecond = cookable && canCook

  const stepList = (
    <ol className="flex list-decimal flex-col gap-1 pl-5 wrap-anywhere">
      {recipe.steps.map((s, i) => (
        <li key={i}>{s}</li>
      ))}
    </ol>
  )

  return (
    <RecipeFocus focused={focused} title={recipe.title} onClose={close}>
    {focused && formOpen && (
      <RecipeEditor
        current={editingCopy}
        draft={editing.draft}
        gone={editing.gone}
        onDone={(saved) => {
          if (saved) setEditedId(saved.id)
          setEditing(null)
        }}
      />
    )}
    {/* Kept while the form is open: the servings and the questions stay. */}
    <div hidden={focused && formOpen}>
    <article onClick={open} className="flex flex-col gap-2 rounded-card bg-card p-4" aria-label={recipe.title}>
      {inRow ? (
        <div className="flex items-center gap-2">
          {meta}
          {star}
        </div>
      ) : (
        <>
          {/* The dish's picture, as in the mockup (2026-12-20): an illustration, never a made-up photo. */}
          <div
            className="-mx-4 -mt-4 flex h-20 items-center justify-center rounded-t-card bg-card-raised"
            style={{ backgroundImage: 'radial-gradient(circle at 50% 70%, color-mix(in srgb, var(--color-accent) 30%, transparent), transparent 60%)' }}
          >
            <img src={recipePictureUrl(original.title, original.ingredients.map((g) => g.name))} alt="" width={64} height={64} loading="lazy" decoding="async" draggable={false} />
          </div>
          <div className="flex items-start gap-2">
            <h3 className="flex-1 text-lg font-bold">{recipe.title}</h3>
            {star}
          </div>
          {meta}
        </>
      )}
      {!focused ? (
        <Button variant="ghost" onClick={() => setFocused(true)} className="-my-1 self-start px-0! text-sm">
          {t('recipe.fullScreen')}
        </Button>
      ) : (
        keepable && (
          <Button variant="secondary" disabled={!kept.canEdit} onClick={() => setEditing(savedCopy ? { copy: savedCopy } : { draft: base })}>
            {t(recipe.kind === 'meal' ? 'meal.edit' : 'recipe.edit')}
          </Button>
        )
      )}
      {(original.servings > 0 || convertible) && (
        <div className="-my-1 flex flex-wrap items-center gap-x-1">
          {original.servings > 0 && (
            <div role="group" aria-label={t('recipe.servingsLabel')} className="flex items-center">
              <button
                type="button"
                aria-label={t('recipe.fewer')}
                disabled={servings <= MIN_SERVINGS}
                onClick={() => setServings(servings - 1)}
                className="-ml-3 flex size-touch items-center justify-center rounded-pill text-accent disabled:opacity-40"
              >
                <MinusIcon width={20} height={20} />
              </button>
              <output aria-live="polite" className="min-w-20 text-center text-sm">
                {t('recipe.servings', { count: servings })}
              </output>
              <button
                type="button"
                aria-label={t('recipe.more')}
                disabled={servings >= most}
                onClick={() => setServings(servings + 1)}
                className="flex size-touch items-center justify-center rounded-pill text-accent disabled:opacity-40"
              >
                <PlusIcon width={20} height={20} />
              </button>
              {servings !== resetTo && (
                <button
                  type="button"
                  aria-label={t('recipe.servingsReset', { count: resetTo })}
                  onClick={() => setServings(resetTo)}
                  className="min-h-touch min-w-touch px-1 text-sm whitespace-nowrap text-accent"
                >
                  ↺ {resetTo}
                </button>
              )}
            </div>
          )}
          {convertible && (
            <Button variant="ghost" onClick={() => setAsWritten((w) => !w)} className="ml-auto px-2! text-sm whitespace-nowrap">
              {t(!asWritten ? 'recipe.showWritten' : amountsChange ? 'recipe.showMetric' : temperature === 'f' ? 'recipe.showFahrenheit' : 'recipe.showCelsius')}
            </Button>
          )}
          {original.servings > 0 && leftoverMost !== null && servings >= most && most < MAX_SERVINGS && (
            <p className="w-full text-sm text-muted">{t('recipe.leftoversEnough', { count: most })}</p>
          )}
        </div>
      )}
      {recipe.tip && (
        <div className="flex items-start gap-3 rounded-card bg-card-raised p-3 text-sm">
          <img src={pictureUrl('chef')} alt="" width={40} height={40} className="size-10 shrink-0" />
          <p className="wrap-anywhere">
            <span className="font-semibold">{t('recipe.chefTip')}</span> {asWritten ? recipe.tip : temperatureText(recipe.tip, temperature)}
          </p>
        </div>
      )}
      {recipe.note && (
        <p className="rounded-card bg-card-raised p-3 text-sm whitespace-pre-line wrap-anywhere">
          <span className="font-semibold">{t('recipe.note')}</span> {recipe.note}
        </p>
      )}
      {recipe.source && (
        <p className="text-sm">
          <a
            href={recipe.source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block min-h-touch content-center font-semibold text-accent underline"
          >
            {t('recipe.openSource', { site: recipe.source.site })}
          </a>
        </p>
      )}

      <div ref={list} tabIndex={-1} role="group" aria-label={t('recipe.ingredients')} className="grid scroll-mt-4 grid-cols-1 gap-3 wrap-anywhere focus:outline-none sm:grid-cols-2">
        {(have.length > 0 || staples.length > 0) && (
          <div>
            <Part className="font-semibold">{t('recipe.have')}</Part>
            <ul className="list-disc pl-5">
              {have.map((g, i) => (
                <li key={i}>
                  {ingredientLine(g, frozen.has(g.name) ? t('recipe.frozenLine', { line: line(g) }) : line(g))}
                  {panel(g)}
                </li>
              ))}
            </ul>
            {staples.length > 0 && <p className="text-sm text-muted">{t('recipe.staples', { list: staples.map((g) => g.name).join(', ') })}</p>}
          </div>
        )}
        <div>
          <Part className="font-semibold text-warn">{t('recipe.missing')}</Part>
          {missing.length ? (
            <ul className="list-disc pl-5">
              {missing.map((g, i) => (
                <li key={i}>
                  {ingredientLine(g, line(g))}
                  {g.substitute && (
                    <span className="block text-sm text-muted">
                      {t(g.substitute.itemId ? 'recipe.substituteHave' : 'recipe.substitute', { name: g.substitute.name })}
                    </span>
                  )}
                  {panel(g)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">{t('recipe.noneMissing')}</p>
          )}
        </div>
      </div>

      <WhichFood
        recipe={scaleRecipe(base, servings)}
        adapted={adapted === keptChange ? null : adapted}
        disabled={disabled || busyChange}
        locked={adapting}
        onBusy={setAdapting}
        onAdapt={adapt}
        onBack={() => adapt(null)}
        onKeep={canKeep ? () => void keepVersion() : undefined}
        keeping={saving}
        servings={servings}
      />
      {undo && (
        <div ref={saidKept} tabIndex={-1} role="group" aria-labelledby={keptId} className="flex flex-wrap items-center gap-x-4 rounded-card bg-card-raised px-3 text-sm focus:outline-none">
          <p id={keptId} role="status" className="py-3 font-semibold">
            {t('substitute.kept')}
          </p>
          <Button variant="ghost" busy={saving} disabled={!kept.canEdit} onClick={() => void undoKeep()} className="px-0! text-sm">
            {t('substitute.undo')}
          </Button>
        </div>
      )}

      {frozen.size > 0 && (
        <p className="rounded-card bg-card-raised p-3 text-sm">
          <span className="font-semibold">{t('recipe.thawTitle', { list: [...frozen].join(', ') })}</span> {t('recipe.thawHint')}
        </p>
      )}

      {tooLow.map((meat) => (
        <p key={meat} className="rounded-card border border-warn p-3 text-sm">
          {t(`safeTemp.${meat}`, { temp: safeTemperature(meat, temperature) })}
        </p>
      ))}

      {cookable &&
        (focused ? (
          <div className="rounded-card bg-card-raised p-3">
            <Part className="mb-2 font-semibold">{t('recipe.steps')}</Part>
            {stepList}
          </div>
        ) : (
          <Disclosure level={null} title={t('recipe.steps')} className="rounded-card bg-card-raised px-3">
            {stepList}
          </Disclosure>
        ))}

      {cooking && (
        <CookingMode
          recipe={recipe}
          version={adapted?.food}
          openedFrom={cookButton}
          onClose={() => setCooking(false)}
          onCooked={
            canCook && cooked === 'no'
              ? () => {
                  setCooking(false)
                  setCooked('review')
                }
              : undefined
          }
        />
      )}

      {cooked === 'review' && (
        <div ref={review} className="scroll-mt-4">
          <CookedReview
            recipe={recipe}
            // Just "cheese", and none was chosen: the one used can be added.
            allowAdd={firstAnyFood(base, items ?? []) !== null}
            onDone={(n) => {
              setCooked(n)
              // A saved recipe remembers when it was made: favorites made lately step aside for a while.
              if (savedCopy) void kept.markCooked(savedCopy.id).catch(() => undefined)
            }}
            onCancel={() => setCooked('no')}
          />
        </div>
      )}

      {typeof cooked === 'number' && (
        <div ref={done} tabIndex={-1} role="group" aria-labelledby={doneId} className="flex scroll-mt-4 flex-col gap-2 rounded-card bg-card-raised p-3">
          <p id={doneId} role="status" className="font-medium">
            {cooked > 0 ? t('cooked.saved', { count: cooked }) : t('cooked.savedNothing')}
          </p>
          <LeftoversPrompt title={recipe.title} servings={recipe.servings} />
          <EatOffer />
          {starred ? (
            <p className="text-sm">{t('cooked.inFavorites')}</p>
          ) : (
            <>
              <p className="font-medium">{t('cooked.liked')}</p>
              {keepable && (
                <Button busy={saving} disabled={!kept.canEdit} onClick={() => void keep(true)}>
                  <StarIcon width={20} height={20} />
                  {t('cooked.star')}
                </Button>
              )}
              <Button variant="secondary" disabled={disabled} onClick={() => hideRecipe()}>
                {t('recipe.hide')}
              </Button>
            </>
          )}
          <Button variant="ghost" onClick={() => setCooked('no')}>
            {t(starred ? 'cooked.close' : 'cooked.skip')}
          </Button>
        </div>
      )}

      {cooked === 'no' && (
        <div className="flex flex-col gap-2">
          {cookable ? (
            <Button ref={cookButton} disabled={adapting} onClick={() => setCooking(true)}>
              <PotIcon width={20} height={20} />
              {t('cooking.open')}
            </Button>
          ) : (
            canCook && (
              <Button disabled={disabled || adapting} onClick={() => setCooked('review')}>
                {t('cooked.button')}
              </Button>
            )
          )}
          {(madeSecond || addButton) && (
            <div className="flex flex-wrap gap-2">
              {madeSecond && (
                <Button variant="secondary" disabled={disabled || adapting} onClick={() => setCooked('review')} className="flex-auto px-3! text-sm whitespace-nowrap">
                  {t('cooked.button')}
                </Button>
              )}
              {addButton}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
            {keepable && <PlanButton recipe={savedCopy ? savedCopy.recipe : base} />}
            {keepable &&
              (savedCopy ? (
                !onRemove && (
                  <p className="min-h-touch flex-auto content-center text-center text-sm whitespace-nowrap text-muted">
                    <span aria-hidden="true">{t(starred ? 'recipe.favoriteState' : 'recipe.savedState')}</span>
                    <span className="sr-only">{t(starred ? 'recipe.inFavorites' : 'recipe.saved')}</span>
                  </p>
                )
              ) : (
                <Button variant="ghost" busy={saving} disabled={!kept.canEdit} onClick={() => void keep(false)} aria-label={t('recipe.save')} className="flex-auto px-2! text-sm whitespace-nowrap">
                  {t('recipe.saveShort')}
                </Button>
              ))}
            <Button variant="ghost" aria-expanded={moreOpen} aria-controls={moreId} onClick={() => setMoreOpen((o) => !o)} className="flex-auto px-2! text-sm whitespace-nowrap">
              {t('recipe.moreActions')}
              <ChevronRightIcon width={18} height={18} className={`transition-transform ${moreOpen ? '-rotate-90' : 'rotate-90'}`} />
            </Button>
          </div>
          {/* Kept mounted when folded, so a question and its answer stay. */}
          <div id={moreId} hidden={!moreOpen}>
            <div className="flex flex-col gap-1 border-t border-border pt-2">
              <AskRecipe recipe={recipe} />
              {keepable && savedCopy && onRemove && (
                <>
                  {!focused && <Link
                    to={`/recipes/saved/${savedCopy.id}/edit`}
                    className="flex min-h-touch items-center justify-center gap-2 rounded-pill border border-accent px-5 text-base font-semibold text-accent"
                  >
                    {t(recipe.kind === 'meal' ? 'meal.edit' : 'recipe.edit')}
                  </Link>}
                  <ConfirmAction
                    quiet
                    label={t('recipe.unsave')}
                    question={t(planned ? 'recipe.unsavePlannedQuestion' : 'recipe.unsaveQuestion')}
                    confirmLabel={t('recipe.unsaveConfirm')}
                    cancelLabel={t('common.cancel')}
                    disabled={!kept.canEdit}
                    onConfirm={async () => {
                      // The page says what happened: it must be seen.
                      close()
                      onRemove(original)
                    }}
                  />
                </>
              )}
              {!onRemove && (
                <Button variant="ghost" disabled={disabled} onClick={() => hideRecipe()}>
                  {t('recipe.hide')}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </article>
    </div>
    </RecipeFocus>
  )
}
