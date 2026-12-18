import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ServiceError, type Recipe } from '../services/types'
import { Button } from './ui'
import { CookedReview } from './CookedReview'

/**
 * One recipe: time, difficulty, servings, its source, what the household has and what is
 * missing, short steps, and the actions (I made it, add the missing items to the shopping list,
 * don't suggest again).
 */
export function RecipeCard({
  recipe,
  onAddMissing,
  onHide,
  disabled = false,
}: {
  recipe: Recipe
  onAddMissing: (recipe: Recipe) => Promise<void>
  onHide: (recipe: Recipe) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** I made it: reviewing what is left, then done (with how many items changed). */
  const [cooked, setCooked] = useState<'no' | 'review' | number>('no')
  const have = recipe.ingredients.filter((g) => g.status === 'have')
  const missing = recipe.ingredients.filter((g) => g.status === 'missing')
  const staples = recipe.ingredients.filter((g) => g.status === 'staple')
  const line = (g: Recipe['ingredients'][number]) => (g.quantity ? `${g.name} (${g.quantity})` : g.name)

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

  return (
    <article className="flex flex-col gap-3 rounded-card bg-card p-4" aria-label={recipe.title}>
      <h3 className="text-lg font-bold">{recipe.title}</h3>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
        <span>{t('recipe.minutes', { count: recipe.minutes })}</span>
        <span aria-hidden="true">·</span>
        <span>{t(`recipes.difficulty.${recipe.difficulty}`)}</span>
        <span aria-hidden="true">·</span>
        <span>{t('recipe.servings', { count: recipe.servings })}</span>
      </p>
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
      ) : (
        <p className="text-sm text-muted">{t('recipe.suggestedByAI')}</p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <h4 className="font-semibold">{t('recipe.have')}</h4>
          <ul className="list-disc pl-5">
            {have.map((g, i) => (
              <li key={i}>{line(g)}</li>
            ))}
          </ul>
          {staples.length > 0 && <p className="text-sm text-muted">{t('recipe.staples', { list: staples.map((g) => g.name).join(', ') })}</p>}
        </div>
        <div>
          <h4 className="font-semibold text-warn">{t('recipe.missing')}</h4>
          {missing.length ? (
            <ul className="list-disc pl-5">
              {missing.map((g, i) => (
                <li key={i}>{line(g)}</li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">{t('recipe.noneMissing')}</p>
          )}
        </div>
      </div>

      <details className="rounded-card bg-card-raised p-3">
        <summary className="min-h-touch cursor-pointer content-center font-semibold">{t('recipe.steps')}</summary>
        <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5">
          {recipe.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      </details>

      {cooked === 'review' && <CookedReview recipe={recipe} onDone={(n) => setCooked(n)} onCancel={() => setCooked('no')} />}

      {typeof cooked === 'number' && (
        <div className="flex flex-col gap-2 rounded-card bg-card-raised p-3">
          <p role="status" className="font-medium">
            {cooked > 0 ? t('cooked.saved', { count: cooked }) : t('cooked.savedNothing')}
          </p>
          <p className="text-sm text-muted">{t('cooked.again')}</p>
          <Button variant="secondary" disabled={disabled} onClick={() => onHide(recipe)}>
            {t('recipe.hide')}
          </Button>
          <Button variant="ghost" onClick={() => setCooked('no')}>
            {t('cooked.keep')}
          </Button>
        </div>
      )}

      {cooked === 'no' && (
        <div className="flex flex-col gap-1">
          <Button variant="secondary" disabled={disabled} onClick={() => setCooked('review')}>
            {t('cooked.button')}
          </Button>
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
          <Button variant="ghost" disabled={disabled} onClick={() => onHide(recipe)}>
            {t('recipe.hide')}
          </Button>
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
