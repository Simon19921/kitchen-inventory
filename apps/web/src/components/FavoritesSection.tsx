import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { StarIcon } from './icons'
import { useSavedRecipes } from '../state/saved'

/**
 * Half a row on the Recipes tab that opens the saved recipes and favorites. They are not
 * shown on the tab itself, which would grow crowded as the household keeps more (owner request
 * 2026-12-19). Always there, so a meal without a recipe can be added before anything is saved.
 */
export function FavoritesSection() {
  const { t } = useTranslation()
  const { saved } = useSavedRecipes()
  const count = saved?.length ?? 0
  return (
    <Link to="/recipes/saved" className="flex min-h-touch flex-auto items-center justify-center gap-2 rounded-card bg-card px-2 py-2 text-center text-sm font-semibold text-accent">
      <StarIcon width={20} height={20} className="shrink-0" />
      <span>{count > 0 ? t('favorites.link', { count }) : t('favorites.linkEmpty')}</span>
    </Link>
  )
}
