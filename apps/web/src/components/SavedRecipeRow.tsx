import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { RecipeCard } from './RecipeCard'
import { RecipeIcon } from './FoodIcon'
import { ChevronRightIcon, StarIcon } from './icons'
import { frozenIngredients, madeAgo, missingCount, withInventory } from '../lib/recipes'
import type { Recipe, SavedRecipe } from '../services/types'
import { useInventory } from '../state/inventory'

/**
 * A kept recipe as one line (title, time, what is missing now) that opens into its full card.
 * Have and missing are worked out again from the inventory as it is now.
 */
export function SavedRecipeRow({
  saved,
  onAddMissing,
  onHide,
  onRemove,
  disabled,
  trailing,
  label,
  freezer = false,
  onOpen,
  extraServings,
  startOpen = false,
  onFocusChange,
}: {
  saved: SavedRecipe
  onAddMissing: (recipe: Recipe) => Promise<void>
  onHide: (recipe: Recipe) => void
  onRemove?: (recipe: Recipe) => void
  disabled?: boolean
  /** A small button beside the row (the week plan's remove). */
  trailing?: ReactNode
  /** A word above the title (the week plan's meal). */
  label?: string
  /** Say what comes from the freezer (the week plan: to take it out in time). */
  freezer?: boolean
  /** Told while the card is open (true), and when it is folded or gone (false). */
  onOpen?: (id: string, open: boolean) => void
  /** Portions on top of the usual ones (the week plan: a supper with leftovers for lunch). */
  extraServings?: number
  /** Opened from elsewhere (today's meal on Home): the card is open and in view. */
  startOpen?: boolean
  onFocusChange?: (focused: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  const { items } = useInventory()
  const recipe = useMemo(() => withInventory(saved.recipe, items ?? []), [saved.recipe, items])
  const [open, setOpen] = useState(startOpen)
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (startOpen) row.current?.scrollIntoView?.({ block: 'start' })
  }, [startOpen])
  useEffect(() => {
    if (!open || !onOpen) return
    onOpen(saved.id, true)
    return () => onOpen(saved.id, false)
  }, [open, onOpen, saved.id])
  const missing = missingCount(recipe)
  const frozen = freezer ? frozenIngredients(recipe, items ?? []) : []
  return (
    <li ref={row} className="flex scroll-mt-4 flex-col gap-2">
      <div className="flex items-center gap-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-touch min-w-0 flex-1 items-center gap-3 rounded-card bg-card px-4 py-2 text-left active:bg-card-raised"
      >
        <RecipeIcon
          title={recipe.title}
          ingredients={recipe.ingredients.map((g) => g.name)}
          badge={saved.starred && <StarIcon filled width={20} height={20} className="text-accent drop-shadow" />}
        />
        <span className="min-w-0 flex-1">
          {label && <span className="block text-sm font-medium text-accent">{label}</span>}
          {label && ' '}
          <span className="block font-semibold wrap-anywhere">{recipe.title}</span>
          <span className={`block text-sm ${missing === 0 ? 'text-ok' : 'text-muted'}`}>
            {recipe.kind === 'meal' ? t('meal.kind') : t('recipe.minutes', { count: recipe.minutes })} · {missing === 0 ? t('favorites.haveAll') : t('favorites.missing', { count: missing })}
          </span>
          {frozen.length > 0 && <span className="block text-sm text-warn">{t('recipe.thawTitle', { list: frozen.join(', ') })}</span>}
          {saved.lastCookedAt && <span className="block text-sm text-muted">{t('favorites.lastMade', { when: madeAgo(saved.lastCookedAt, i18n.resolvedLanguage ?? 'en') })}</span>}
        </span>
        <ChevronRightIcon className={`shrink-0 text-muted transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {trailing}
      </div>
      {open && <RecipeCard recipe={recipe} onAddMissing={onAddMissing} onHide={onHide} onRemove={onRemove} disabled={disabled} inRow extraServings={extraServings} onFocusChange={onFocusChange} />}
    </li>
  )
}
