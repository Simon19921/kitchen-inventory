import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { SavedRecipeRow } from './SavedRecipeRow'
import { ChevronRightIcon } from './icons'
import { missingCount, withInventory } from '../lib/recipes'
import type { Recipe } from '../services/types'
import { useInventory } from '../state/inventory'
import { useSavedRecipes } from '../state/saved'

/** How many favorites are pinned on the Recipes tab; the rest are on the saved list. */
const PINNED = 3

/**
 * Favorites pinned at the top of the Recipes tab (Spec section 5, feature 6): the ones you have
 * everything for first. Links to the full saved list.
 */
export function FavoritesSection({ onAddMissing, onHide, disabled }: { onAddMissing: (r: Recipe) => Promise<void>; onHide: (r: Recipe) => void; disabled?: boolean }) {
  const { t } = useTranslation()
  const { saved } = useSavedRecipes()
  const { items } = useInventory()
  const favorites = useMemo(
    () =>
      (saved ?? [])
        .filter((s) => s.starred)
        .map((s) => ({ s, missing: missingCount(withInventory(s.recipe, items ?? [])) }))
        .sort((a, b) => a.missing - b.missing)
        .slice(0, PINNED)
        .map((x) => x.s),
    [saved, items],
  )
  if (!saved || saved.length === 0) return null
  return (
    <section aria-labelledby="favorites-title" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="favorites-title" className="text-lg font-semibold">
          {t(favorites.length ? 'favorites.title' : 'favorites.savedTitle')}
        </h2>
        <Link to="/recipes/saved" className="flex min-h-touch items-center gap-1 text-accent">
          {t('favorites.all', { count: saved.length })}
          <ChevronRightIcon width={18} height={18} />
        </Link>
      </div>
      {favorites.length > 0 && (
        <ul className="flex flex-col gap-2">
          {favorites.map((s) => (
            <SavedRecipeRow key={s.id} saved={s} onAddMissing={onAddMissing} onHide={onHide} disabled={disabled} />
          ))}
        </ul>
      )}
    </section>
  )
}
