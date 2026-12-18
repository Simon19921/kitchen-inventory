import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { SavedRecipeRow } from '../components/SavedRecipeRow'
import { SavedGoneNotice } from '../components/SavedGoneNotice'
import { Spinner } from '../components/ui'
import { ChevronRightIcon } from '../components/icons'
import { ServiceError, type Recipe } from '../services/types'
import { useServices } from '../services/ServicesContext'
import { useMyHousehold } from '../state/household'
import { useSavedRecipes } from '../state/saved'
import { useShopping } from '../state/shopping'

/** Every recipe the household kept (M7): favorites first, then the others, newest first. */
export function SavedRecipesPage() {
  const { t } = useTranslation()
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const shopping = useShopping()
  const { saved, find, unsave } = useSavedRecipes()
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fail = (e: unknown) => setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))

  async function addMissing(recipe: Recipe) {
    await shopping.add(
      recipe.ingredients.filter((g) => g.status === 'missing').map((g) => ({ name: g.name, quantity: g.quantity, recipeTitle: recipe.title })),
    )
  }
  async function hide(recipe: Recipe) {
    try {
      await recipes.hide(household.id, recipe.title)
      setMessage(t('recipe.hidden', { title: recipe.title }))
    } catch (e) {
      fail(e)
    }
  }
  async function remove(recipe: Recipe) {
    const s = find(recipe.title)
    if (!s) return
    try {
      await unsave(s.id)
      setMessage(t('favorites.removed', { title: recipe.title }))
    } catch (e) {
      fail(e)
    }
  }

  const favorites = (saved ?? []).filter((s) => s.starred)
  const others = (saved ?? []).filter((s) => !s.starred)
  const list = (items: typeof favorites) => (
    <ul className="flex flex-col gap-2">
      {items.map((s) => (
        <SavedRecipeRow key={s.id} saved={s} onAddMissing={addMissing} onHide={(r) => void hide(r)} onRemove={(r) => void remove(r)} disabled={!shopping.canEdit} />
      ))}
    </ul>
  )

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('favorites.pageTitle')} back />
      <Link to="/recipes/link" className="flex min-h-touch items-center gap-1 self-start text-accent">
        {t('favorites.fromLink')}
        <ChevronRightIcon width={18} height={18} />
      </Link>
      <SavedGoneNotice />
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
      {saved === null ? (
        <Spinner className="self-center text-accent" />
      ) : saved.length === 0 ? (
        <p className="rounded-card bg-card p-4 text-muted">{t('favorites.none')}</p>
      ) : (
        <>
          {favorites.length > 0 && (
            <section aria-labelledby="fav-h" className="flex flex-col gap-2">
              <h2 id="fav-h" className="text-lg font-semibold">
                {t('favorites.title')}
              </h2>
              {list(favorites)}
            </section>
          )}
          {others.length > 0 && (
            <section aria-labelledby="saved-h" className="flex flex-col gap-2">
              <h2 id="saved-h" className="text-lg font-semibold">
                {t('favorites.others')}
              </h2>
              {list(others)}
            </section>
          )}
        </>
      )}
    </div>
  )
}
