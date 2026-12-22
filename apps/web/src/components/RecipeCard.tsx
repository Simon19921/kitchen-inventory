import { pictureUrl, recipePictureUrl } from '../lib/foodPictures'
import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ServiceError, type Recipe } from '../services/types'
import { Button, Segmented } from './ui'
import { AskRecipe } from './AskRecipe'
import { CookedReview } from './CookedReview'
import { EatOffer } from './EatReminder'
import { LeftoversPrompt } from './LeftoversPrompt'
import { CookingMode } from './CookingMode'
import { PlanButton } from './PlanButton'
import { MinusIcon, PlusIcon, PotIcon, StarIcon } from './icons'
import { frozenIngredients, isSearchResult } from '../lib/recipes'
import { MAX_SERVINGS, MIN_SERVINGS, scaleRecipe } from '../lib/scale'
import { hasImperial, toMetric } from '../lib/metric'
import { useSavedRecipes } from '../state/saved'
import { useInventory } from '../state/inventory'
import { useCan, useMyHousehold, useMyProfile } from '../state/household'

/**
 * One recipe: time, difficulty, servings, its source, what the household has and what is
 * missing, short steps, the star (favorite), and the actions (cooking mode, I made it, add the
 * missing items to the shopping list, save, don't suggest again; on the saved list, remove from
 * saved), and a question about it answered with what the household has. The servings can be changed: amounts, cooking mode, I made it and the shopping list
 * follow; the recipe is saved as it came.
 */
export function RecipeCard({
  recipe: original,
  onAddMissing,
  onHide,
  onRemove,
  disabled = false,
}: {
  recipe: Recipe
  onAddMissing: (recipe: Recipe) => Promise<void>
  onHide: (recipe: Recipe) => void
  /** On the saved list: take it off the list. */
  onRemove?: (recipe: Recipe) => void
  disabled?: boolean
}) {
  const { t, i18n } = useTranslation()
  // Opens at the household's usual portions (More → Food and recipes), if it has one.
  const usual = useMyHousehold().household.defaultServings
  const [servings, setServings] = useState(() => (original.servings > 0 && usual ? usual : original.servings))
  // Cups, ounces and °F shown in metric for a person whose units are metric (2026-12-19); the
  // switch shows the recipe as written. Cooking mode, I made it and the list follow what is shown.
  const metricUser = (useMyProfile()?.units ?? 'metric') === 'metric'
  const convertible = useMemo(() => metricUser && hasImperial(original), [metricUser, original])
  const [asWritten, setAsWritten] = useState(false)
  // Converted first, then scaled: millilitres and grams scale without rounding to a cup measure.
  const shown = useMemo(
    () => (convertible && !asWritten ? toMetric(original, i18n.resolvedLanguage?.startsWith('fr') ? 'fr' : 'en') : original),
    [convertible, asWritten, original, i18n.resolvedLanguage],
  )
  const recipe = scaleRecipe(shown, servings)
  const [cooking, setCooking] = useState(false)
  const cookButton = useRef<HTMLButtonElement>(null)
  const kept = useSavedRecipes()
  const savedCopy = kept.find(recipe.title)
  const starred = savedCopy?.starred ?? false
  // Google's terms: a recipe found with Google Search can't be kept (share the page instead).
  const keepable = !isSearchResult(recipe)
  const [saving, setSaving] = useState(false)
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** I made it: reviewing what is left, then done (with how many items changed). */
  const [cooked, setCooked] = useState<'no' | 'review' | number>('no')
  const have = recipe.ingredients.filter((g) => g.status === 'have')
  const missing = recipe.ingredients.filter((g) => g.status === 'missing')
  const staples = recipe.ingredients.filter((g) => g.status === 'staple')
  const line = (g: Recipe['ingredients'][number]) => (g.quantity ? `${g.name} (${g.quantity})` : g.name)
  // What comes from the freezer needs thawing first (owner request 2026-12-19).
  const { items } = useInventory()
  const frozen = useMemo(() => new Set(frozenIngredients(shown, items ?? [])), [shown, items])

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
      else await kept.save(original, star)
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className="flex flex-col gap-3 rounded-card bg-card p-4" aria-label={recipe.title}>
      {/* The dish's picture, as in the mockup (2026-12-20): an illustration, never a made-up photo. */}
      <div
        className="-mx-4 -mt-4 flex h-24 items-center justify-center rounded-t-card bg-card-raised"
        style={{ backgroundImage: 'radial-gradient(circle at 50% 70%, color-mix(in srgb, var(--color-accent) 30%, transparent), transparent 60%)' }}
      >
        <img src={recipePictureUrl(original.title, original.ingredients.map((g) => g.name))} alt="" width={80} height={80} loading="lazy" decoding="async" draggable={false} />
      </div>
      <div className="flex items-start gap-2">
        <h3 className="flex-1 text-lg font-bold">{recipe.title}</h3>
        {keepable && (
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
        )}
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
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
      </p>
      {original.servings > 0 && (
        <div role="group" aria-label={t('recipe.servingsLabel')} className="-my-1 flex items-center gap-1">
          <button
            type="button"
            aria-label={t('recipe.fewer')}
            disabled={servings <= MIN_SERVINGS}
            onClick={() => setServings((n) => n - 1)}
            className="flex size-touch items-center justify-center rounded-pill text-accent disabled:opacity-40"
          >
            <MinusIcon width={20} height={20} />
          </button>
          <output aria-live="polite" className="min-w-24 text-center text-sm">
            {t('recipe.servings', { count: servings })}
          </output>
          <button
            type="button"
            aria-label={t('recipe.more')}
            disabled={servings >= MAX_SERVINGS}
            onClick={() => setServings((n) => n + 1)}
            className="flex size-touch items-center justify-center rounded-pill text-accent disabled:opacity-40"
          >
            <PlusIcon width={20} height={20} />
          </button>
          {servings !== original.servings && (
            <button type="button" onClick={() => setServings(original.servings)} className="min-h-touch px-2 text-sm text-accent underline">
              {t('recipe.servingsReset', { count: original.servings })}
            </button>
          )}
        </div>
      )}
      {convertible && (
        <Segmented
          label={t('recipe.unitsLabel')}
          value={asWritten ? 'written' : 'metric'}
          options={[
            { value: 'metric', label: t('recipe.metric') },
            { value: 'written', label: t('recipe.asWritten') },
          ]}
          onChange={(v) => setAsWritten(v === 'written')}
        />
      )}
      {recipe.tip && (
        <div className="flex items-start gap-3 rounded-card bg-card-raised p-3 text-sm">
          <img src={pictureUrl('chef')} alt="" width={40} height={40} className="size-10 shrink-0" />
          <p className="wrap-anywhere">
            <span className="font-semibold">{t('recipe.chefTip')}</span> {recipe.tip}
          </p>
        </div>
      )}
      {recipe.note && (
        <p className="rounded-card bg-card-raised p-3 text-sm whitespace-pre-line wrap-anywhere">
          <span className="font-semibold">{t('recipe.note')}</span> {recipe.note}
        </p>
      )}
      {recipe.source ? (
        <p className="text-sm">
          <a
            href={recipe.source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-accent underline"
          >
            {t('recipe.openSource', { site: recipe.source.site })}
          </a>
        </p>
      ) : recipe.kind === 'meal' ? null : (
        <p className="text-sm text-muted">
          {t(recipe.copied === 'photo' ? 'recipe.fromPhoto' : recipe.copied === 'text' ? 'recipe.fromText' : 'recipe.suggestedByAI')}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {(have.length > 0 || staples.length > 0) && (
          <div>
            <h4 className="font-semibold">{t('recipe.have')}</h4>
            <ul className="list-disc pl-5">
              {have.map((g, i) => (
                <li key={i}>{frozen.has(g.name) ? t('recipe.frozenLine', { line: line(g) }) : line(g)}</li>
              ))}
            </ul>
            {staples.length > 0 && <p className="text-sm text-muted">{t('recipe.staples', { list: staples.map((g) => g.name).join(', ') })}</p>}
          </div>
        )}
        <div>
          <h4 className="font-semibold text-warn">{t('recipe.missing')}</h4>
          {missing.length ? (
            <ul className="list-disc pl-5">
              {missing.map((g, i) => (
                <li key={i}>
                  {line(g)}
                  {g.substitute && (
                    <span className="block text-sm text-muted">
                      {t(g.substitute.itemId ? 'recipe.substituteHave' : 'recipe.substitute', { name: g.substitute.name })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">{t('recipe.noneMissing')}</p>
          )}
        </div>
      </div>

      {frozen.size > 0 && (
        <p className="rounded-card bg-card-raised p-3 text-sm">
          <span className="font-semibold">{t('recipe.thawTitle', { list: [...frozen].join(', ') })}</span> {t('recipe.thawHint')}
        </p>
      )}

      {recipe.steps.length > 0 && (
        <details className="rounded-card bg-card-raised p-3">
          <summary className="min-h-touch cursor-pointer content-center font-semibold">{t('recipe.steps')}</summary>
          <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5">
            {recipe.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </details>
      )}

      <AskRecipe recipe={recipe} />

      {cooking && (
        <CookingMode
          recipe={recipe}
          onClose={() => {
            setCooking(false)
            cookButton.current?.focus()
          }}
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
        <CookedReview
          recipe={recipe}
          onDone={(n) => {
            setCooked(n)
            // A saved recipe remembers when it was made: favorites made lately step aside for a while.
            if (savedCopy) void kept.markCooked(savedCopy.id).catch(() => undefined)
          }}
          onCancel={() => setCooked('no')}
        />
      )}

      {typeof cooked === 'number' && (
        <div className="flex flex-col gap-2 rounded-card bg-card-raised p-3">
          <p role="status" className="font-medium">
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
              <Button variant="secondary" disabled={disabled} onClick={() => onHide(original)}>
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
        <div className="flex flex-col gap-1">
          {recipe.steps.length > 0 && (
            <Button ref={cookButton} variant="secondary" onClick={() => setCooking(true)}>
              <PotIcon width={20} height={20} />
              {t('cooking.open')}
            </Button>
          )}
          {canCook && (
            <Button variant="secondary" disabled={disabled} onClick={() => setCooked('review')}>
              {t('cooked.button')}
            </Button>
          )}
          {missing.length > 0 &&
            (added ? (
              <p role="status" className="min-h-touch content-center text-sm">
                {t('recipe.added')}
              </p>
            ) : (
              <Button variant="secondary" busy={adding} disabled={disabled} onClick={() => void addMissing()} className="text-center">
                {t('recipe.addMissing', { count: missing.length })}
              </Button>
            ))}
          {keepable && <PlanButton recipe={original} />}
          {keepable &&
            (savedCopy ? (
              onRemove ? (
                <>
                  <Link
                    to={`/recipes/saved/${savedCopy.id}/edit`}
                    className="flex min-h-touch items-center justify-center gap-2 rounded-pill border border-accent px-5 text-base font-semibold text-accent"
                  >
                    {t(recipe.kind === 'meal' ? 'meal.edit' : 'recipe.edit')}
                  </Link>
                  <Button variant="ghost" disabled={!kept.canEdit} onClick={() => onRemove(original)}>
                    {t('recipe.unsave')}
                  </Button>
                </>
              ) : (
                <p className="min-h-touch content-center text-center text-sm text-muted">{t(starred ? 'recipe.inFavorites' : 'recipe.saved')}</p>
              )
            ) : (
              <Button variant="secondary" busy={saving} disabled={!kept.canEdit} onClick={() => void keep(false)}>
                {t('recipe.save')}
              </Button>
            ))}
          {!onRemove && (
            <Button variant="ghost" disabled={disabled} onClick={() => onHide(original)}>
              {t('recipe.hide')}
            </Button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </article>
  )
}
