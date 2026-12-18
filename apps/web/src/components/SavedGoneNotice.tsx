import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useSavedRecipes } from '../state/saved'

/** Says that a saved recipe was removed on another phone (its card vanished when you touched it). */
export function SavedGoneNotice() {
  const { t } = useTranslation()
  const { gone, clearGone } = useSavedRecipes()
  // Shown on the screen where it happened; leaving the screen clears it.
  useEffect(() => clearGone, [clearGone])
  if (gone === null) return null
  return (
    <p role="status" className="rounded-card bg-card p-3 text-sm">
      {gone ? t('favorites.gone', { title: gone }) : t('errors.saved_gone')}
    </p>
  )
}
