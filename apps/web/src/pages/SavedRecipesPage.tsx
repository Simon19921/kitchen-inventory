import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { SavedRecipeRow } from '../components/SavedRecipeRow'
import { SavedGoneNotice } from '../components/SavedGoneNotice'
import { Button, Segmented, Spinner } from '../components/ui'
import { SearchIcon } from '../components/icons'
import { MEAL_TYPES, ServiceError, type MealType, type Recipe } from '../services/types'
import { useServices } from '../services/ServicesContext'
import { useMyHousehold } from '../state/household'
import { useSavedRecipes } from '../state/saved'
import { useShopping } from '../state/shopping'
import { missingForList, pinnedFavorites, SAVED_SHOWS, savedMatches, type SavedShow } from '../lib/recipes'
import { forgetFromChefPick } from '../state/chefPick'
import { useInventory } from '../state/inventory'

const FILTERS_KEY = 'savedFilters'
type Kept = { show: SavedShow; meal: MealType | 'any' }
const PLAIN: Kept = { show: 'all', meal: 'any' }
const ADD = 'flex min-h-touch items-center justify-center rounded-pill border border-accent px-2 text-center text-sm font-semibold text-accent'

/** The filters chosen last time on this phone (the search starts empty). */
function readFilters(): Kept {
  try {
    const raw = JSON.parse(localStorage.getItem(FILTERS_KEY) ?? 'null') as Partial<Kept> | null
    if (!raw || typeof raw !== 'object') return PLAIN
    return {
      show: SAVED_SHOWS.includes(raw.show as SavedShow) ? (raw.show as SavedShow) : PLAIN.show,
      meal: MEAL_TYPES.includes(raw.meal as MealType) ? (raw.meal as MealType) : 'any',
    }
  } catch {
    return PLAIN
  }
}
function saveFilters(f: Kept) {
  try {
    localStorage.setItem(FILTERS_KEY, JSON.stringify(f))
  } catch {
    // Private mode or full: the filters just won't come back.
  }
}

/** Every recipe the household kept (M7): favorites first, then the others, newest first; the
 *  recipes the week plan generator made are apart, "For the week" (2026-12-19). */
export function SavedRecipesPage() {
  const { t } = useTranslation()
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const shopping = useShopping()
  const { saved, find, unsave } = useSavedRecipes()
  const { items } = useInventory()
  const [kept] = useState(readFilters)
  const [show, setShow] = useState<SavedShow>(kept.show)
  const [meal, setMeal] = useState<MealType | 'any'>(kept.meal)
  const [query, setQuery] = useState('')
  useEffect(() => saveFilters({ show, meal }), [show, meal])
  const filtering = show !== 'all' || meal !== 'any' || query.trim() !== ''
  const clearFilters = () => {
    setShow('all')
    setMeal('any')
    setQuery('')
  }
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fail = (e: unknown) => setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))

  async function addMissing(recipe: Recipe) {
    await shopping.add(missingForList(recipe))
  }
  async function hide(recipe: Recipe) {
    try {
      await recipes.hide(household.id, recipe.title)
      forgetFromChefPick(household.id, recipe.title)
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

  // The ones you have everything for and haven't made lately first, in a new order each day, so
  // every favorite comes back to the top from time to time (owner request 2026-12-19).
  const shown = (saved ?? []).filter((s) => savedMatches(s, items ?? [], { show, meal, query }))
  const favorites = pinnedFavorites(shown, items ?? [], Infinity)
  const forWeek = shown.filter((s) => !s.starred && s.plannedUntil).sort((a, b) => (a.plannedUntil ?? '').localeCompare(b.plannedUntil ?? ''))
  const others = shown.filter((s) => !s.starred && !s.plannedUntil)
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
      <div className="grid grid-cols-2 gap-2">
        <Link to="/recipes/link" aria-label={t('favorites.fromLink')} className={ADD}>
          {t('favorites.addShort')}
        </Link>
        <Link to="/recipes/saved/new" aria-label={t('meal.newLink')} className={ADD}>
          {t('meal.newShort')}
        </Link>
      </div>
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
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" width={20} height={20} />
                <input
                  type="search"
                  value={query}
                  maxLength={100}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('savedFilters.searchShort')}
                  aria-label={t('savedFilters.search')}
                  className="min-h-touch w-full rounded-pill border border-border bg-card-raised pr-4 pl-11 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
                />
              </div>
              <select
                value={meal}
                aria-label={t('recipes.mealLabel')}
                onChange={(e) => setMeal(e.target.value as MealType | 'any')}
                className={`min-h-touch max-w-[45%] shrink-0 rounded-pill border bg-card-raised px-3 text-sm text-text focus:border-accent focus:outline-none ${meal === 'any' ? 'border-border' : 'border-accent'}`}
              >
                <option value="any">{t('savedFilters.anyMeal')}</option>
                {MEAL_TYPES.map((m) => (
                  <option key={m} value={m}>
                    {t(`recipes.meal.${m}`)}
                  </option>
                ))}
              </select>
            </div>
            <Segmented scroll label={t('savedFilters.showLabel')} value={show} onChange={setShow} options={SAVED_SHOWS.map((v) => ({ value: v, label: t(`savedFilters.show.${v}`) }))} />
          </div>
          {shown.length === 0 && (
            <div className="flex flex-col items-start gap-1 rounded-card bg-card p-4">
              <p className="text-muted">{t('savedFilters.none')}</p>
              <Button variant="ghost" onClick={clearFilters} className="px-0">
                {t('recipes.resetFilters')}
              </Button>
            </div>
          )}
          {filtering && shown.length > 0 && (
            <p role="status" className="flex items-center justify-between gap-2 text-sm text-muted">
              {t('savedFilters.count', { count: shown.length, total: saved.length })}
              <Button variant="ghost" onClick={clearFilters} className="px-0 text-sm">
                {t('recipes.resetFilters')}
              </Button>
            </p>
          )}
          {favorites.length > 0 && (
            <section aria-labelledby="fav-h" className="flex flex-col gap-2">
              <h2 id="fav-h" className="text-lg font-semibold">
                {t('favorites.title')}
              </h2>
              {list(favorites)}
            </section>
          )}
          {forWeek.length > 0 && (
            <section aria-labelledby="week-h" className="flex flex-col gap-2">
              <h2 id="week-h" className="text-lg font-semibold">
                {t('plan.forWeek')}
              </h2>
              <p className="text-sm text-muted">{t('plan.forWeekNote')}</p>
              {list(forWeek)}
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
