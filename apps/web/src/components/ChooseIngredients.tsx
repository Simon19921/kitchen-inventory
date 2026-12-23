import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, SelectField } from './ui'
import { ExpiryLabel } from './ExpiryLabel'
import { FoodIcon } from './FoodIcon'
import { browserSearchLink } from '../lib/recipes'
import { matchesSearch, sortFood } from '../lib/inventory'
import { SearchIcon } from './icons'
import { aiLanguage } from '../lib/aiLanguage'
import type { InventoryItem, MealType, RecipeSite } from '../services/types'

const FIRST = 8
/** The function takes at most 10 chosen items. */
const MAX_PICKED = 10

/**
 * Choose ingredients (Spec 5): tick a few items, then search the web in the browser (free, no
 * AI) or ask the AI for recipes that use them, optionally from one of the household's sites.
 */
export function ChooseIngredients({
  items,
  sites,
  meal,
  onSuggest,
  onBrowserSearch,
  chosen,
  onChosen,
  disabled = false,
}: {
  items: InventoryItem[]
  sites: RecipeSite[]
  meal: MealType
  onSuggest: (itemIds: string[], site: string | null) => void
  /** The search opened in the browser: the page then offers to bring the recipe back (M10). */
  onBrowserSearch?: () => void
  /** The items ticked; the page keeps them, to name them on its button. */
  chosen: string[]
  onChosen: (ids: string[]) => void
  disabled?: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const sorted = useMemo(() => sortFood(items, locale), [items, locale])
  const picked = chosen.filter((id) => items.some((i) => i.id === id)).slice(0, MAX_PICKED)
  const list = useRef<HTMLFieldSetElement>(null)
  const [showAll, setShowAll] = useState(false)
  const [site, setSite] = useState('')
  const [nudge, setNudge] = useState(false)
  // A search box, so a long inventory needs no scrolling (owner request 2026-12-19): every match shows.
  const [query, setQuery] = useState('')
  const searching = query.trim() !== ''
  const shown = searching ? sorted.filter((i) => matchesSearch(i, query)) : showAll ? sorted : sorted.slice(0, FIRST)
  const names = sorted.filter((i) => picked.includes(i.id)).map((i) => i.name)

  function toggle(id: string) {
    setNudge(false)
    onChosen(picked.includes(id) ? picked.filter((x) => x !== id) : picked.length >= MAX_PICKED ? picked : [...picked, id])
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">{t('choose.intro')}</p>
      {sorted.length > FIRST && (
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" width={20} height={20} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('choose.search')}
            aria-label={t('choose.search')}
            className="min-h-touch w-full rounded-pill border border-border bg-card-raised pr-4 pl-11 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
          />
        </div>
      )}
      <fieldset ref={list} tabIndex={-1} className="flex min-w-0 flex-col gap-1 outline-none">
        <legend className="mb-1 font-medium">{t('choose.itemsLabel')}</legend>
        {searching && shown.length === 0 && <p className="px-2 text-sm text-muted">{t('choose.noMatch')}</p>}
        {shown.map((item) => {
          const on = picked.includes(item.id)
          return (
            <label key={item.id} className="flex min-h-touch items-center gap-3 rounded-card px-2 active:bg-card-raised">
              <input
                type="checkbox"
                checked={on}
                disabled={!on && picked.length >= MAX_PICKED}
                onChange={() => toggle(item.id)}
                className="size-5 shrink-0 accent-[var(--color-accent)]"
              />
              <FoodIcon category={item.category} name={item.name} canonicalName={item.canonicalName} size={28} />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 wrap-anywhere">{item.name}</span>
                <span className="block text-sm">
                  <ExpiryLabel expiresOn={item.expiresOn} />
                </span>
              </span>
            </label>
          )
        })}
      </fieldset>
      {!showAll && !searching && sorted.length > FIRST && (
        <Button variant="ghost" onClick={() => setShowAll(true)}>
          {t('choose.showAll', { count: sorted.length })}
        </Button>
      )}
      <div className="flex items-center justify-between gap-3">
        <p role="status" className="text-sm text-muted">
          {picked.length > 0 ? t('choose.picked', { count: picked.length }) : ''}
        </p>
        {picked.length > 0 && (
          <Button
            variant="ghost"
            aria-label={t('choose.clearLabel')}
            onClick={() => {
              onChosen([])
              // The button goes away: the keyboard and the screen reader go on from the list.
              list.current?.focus()
            }}
          >
            {t('choose.clear')}
          </Button>
        )}
      </div>

      <SelectField
        label={t('choose.siteLabel')}
        value={site}
        onChange={(e) => setSite(e.target.value)}
        options={[{ value: '', label: t('choose.anySite') }, ...sites.map((s) => ({ value: s.domain, label: s.name }))]}
      />

      <div className="flex flex-col gap-2">
        <Button
          disabled={disabled}
          onClick={() => (picked.length ? onSuggest(picked, site || null) : setNudge(true))}
        >
          {t('choose.suggest')}
        </Button>
        {picked.length > 0 ? (
          <a
            href={browserSearchLink(names, aiLanguage(i18n.resolvedLanguage), meal, site || null)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onBrowserSearch}
            className="flex min-h-touch items-center justify-center rounded-pill border border-accent px-4 text-center font-semibold text-accent"
          >
            {t('choose.searchWeb')}
          </a>
        ) : (
          <Button variant="secondary" onClick={() => setNudge(true)}>
            {t('choose.searchWeb')}
          </Button>
        )}
      </div>
      {nudge && (
        <p role="alert" className="text-sm text-warn">
          {t('choose.pickFirst')}
        </p>
      )}
    </div>
  )
}
