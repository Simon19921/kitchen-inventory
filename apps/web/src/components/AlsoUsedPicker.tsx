import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FoodIcon } from './FoodIcon'
import { PlusIcon, SearchIcon } from './icons'
import { Button } from './ui'
import { alsoUsedGroups } from '../lib/alsoUsed'
import { formatQuantity } from '../lib/inventory'
import type { InventoryItem } from '../services/types'

/**
 * "Also used something else?" after cooking (owner request 2027-01-02): a search box in place of
 * a long dropdown. Typing shows the matching food, grouped by place (Fridge, Freezer, Pantry), each
 * with its amount; "Show all" lists everything the same way. A tap adds the food to the list
 * above, empties the search and keeps the box ready for the next one.
 */
export function AlsoUsedPicker({ id, items, onAdd }: { id: string; items: InventoryItem[]; onAdd: (item: InventoryItem) => void }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const box = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [added, setAdded] = useState<string | null>(null)
  const searching = query.trim() !== ''
  const groups = useMemo(() => (searching || showAll ? alsoUsedGroups(items, query, locale) : []), [items, query, locale, searching, showAll])
  const resultsId = `${id}-results`

  function add(item: InventoryItem) {
    onAdd(item)
    setQuery('')
    setAdded(item.name)
    // The tapped button leaves the list: the box keeps the focus, for the next food.
    box.current?.focus()
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-medium">
        {t('cooked.alsoUsed')}
      </label>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" width={20} height={20} />
        <input
          ref={box}
          id={id}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setAdded(null)
          }}
          placeholder={t('cooked.alsoUsedSearch')}
          aria-controls={resultsId}
          autoComplete="off"
          enterKeyHint="search"
          // At the top of the screen, so the keyboard and the button kept at the bottom leave the matches in view.
          onFocus={(e) => e.target.scrollIntoView?.({ block: 'start' })}
          className="min-h-touch w-full scroll-mt-4 rounded-pill border border-border bg-card pr-4 pl-11 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
        />
      </div>
      <p role="status" className="text-sm text-muted">
        {added ? t('cooked.alsoUsedAdded', { name: added }) : ''}
      </p>
      <div id={resultsId} className="flex flex-col gap-2">
        {searching && groups.length === 0 && <p className="text-sm text-muted">{t('cooked.alsoUsedNoMatch')}</p>}
        {groups.map((g) => {
          const headingId = `${id}-${g.location}`
          return (
            <section key={g.location} aria-labelledby={headingId} className="flex flex-col gap-1">
              <h5 id={headingId} className="text-sm font-semibold text-muted">
                {t(`location.${g.location}`)}
              </h5>
              <ul className="flex flex-col gap-1">
                {g.items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => add(item)}
                      aria-label={t('cooked.alsoUsedAdd', { name: item.name })}
                      aria-describedby={item.quantity !== null ? `${id}-qty-${item.id}` : undefined}
                      className="flex min-h-touch w-full items-center gap-3 rounded-card bg-card px-3 py-2 text-left active:bg-card-raised"
                    >
                      <FoodIcon category={item.category} name={item.name} canonicalName={item.canonicalName} size={28} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium wrap-anywhere">{item.name}</span>
                        {item.quantity !== null && (
                          <span id={`${id}-qty-${item.id}`} className="block text-sm text-muted">
                            {formatQuantity(item, locale)}
                          </span>
                        )}
                      </span>
                      <PlusIcon className="shrink-0 text-accent" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
      {!searching && (
        <Button variant="ghost" aria-expanded={showAll} aria-controls={resultsId} onClick={() => setShowAll((on) => !on)}>
          {showAll ? t('cooked.alsoUsedHide') : t('cooked.alsoUsedShowAll', { count: items.length })}
        </Button>
      )}
    </div>
  )
}
