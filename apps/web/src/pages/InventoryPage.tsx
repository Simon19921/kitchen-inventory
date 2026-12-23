import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/EmptyState'
import { ClearPast } from '../components/ClearPast'
import { ClearPlace } from '../components/ClearPlace'
import { AlertPrompt } from '../components/ExpiryAlerts'
import { FinishedBar, InventoryRow, type RowDone } from '../components/InventoryRow'
import { CameraIcon, ChatIcon, ChevronRightIcon, FridgeIcon, PlusIcon, SearchIcon } from '../components/icons'
import { Spinner } from '../components/ui'
import { daysUntil, EXPIRING_SOON_DAYS, expiringSoon, filterItems, sortFood } from '../lib/inventory'
import { CATEGORIES, LOCATIONS, type Category, type InventoryItem, type ItemLocation } from '../services/types'
import { getFinished, onUndoneElsewhere, setFinished as setFinishedElsewhere, type Finished } from '../state/finished'
import { useInventory } from '../state/inventory'

type Filter = ItemLocation | 'all'

/** The items by category, in the categories' order; each keeps its order (soonest expiry first). */
function byCategory(items: InventoryItem[]): [Category, InventoryItem[]][] {
  return CATEGORIES.map((c): [Category, InventoryItem[]] => [c, items.filter((i) => i.category === c)]).filter(([, list]) => list.length > 0)
}
const FILTERS: Filter[] = ['all', ...LOCATIONS]

/** With fewer foods than this in the whole inventory, all are in view: no search, no filters. */
const FOODS_FOR_FILTERS = 8

/** Categories folded on this phone (owner request 2026-12-19), kept between visits. */
const FOLDED_KEY = 'inventory.folded'
function useFolded() {
  const [folded, setFolded] = useState<Set<Category>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '[]') as unknown
      return new Set(Array.isArray(saved) ? saved.filter((c): c is Category => (CATEGORIES as readonly string[]).includes(c)) : [])
    } catch {
      return new Set()
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(FOLDED_KEY, JSON.stringify([...folded]))
    } catch {
      // Private mode or full storage: folding still works until the app closes.
    }
  }, [folded])
  return [folded, setFolded] as const
}

export function InventoryPage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { items, canEdit, allowed } = useInventory()
  // Filter and search live in the URL so Back from an item returns to the same view.
  const [params, setParams] = useSearchParams()
  const filter: Filter = (FILTERS as string[]).includes(params.get('in') ?? '') ? (params.get('in') as Filter) : 'all'
  const query = params.get('q') ?? ''
  // Only what expires soon (or is past its date), in the chosen place (owner request 2026-12-22).
  const soonOnly = params.get('soon') === '1'
  // After a groceries photo: the shopping list lines ticked off.
  const ticked = (useLocation().state as { ticked?: string[] } | null)?.ticked ?? []

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value && value !== 'all') next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const sorted = useMemo(() => sortFood(items ?? [], locale), [items, locale])
  const soon = useMemo(() => expiringSoon(sorted, EXPIRING_SOON_DAYS, new Date(), locale), [sorted, locale])
  const pool = soonOnly ? soon : sorted
  const shown = useMemo(() => filterItems(pool, filter, query), [pool, filter, query])
  const groups = useMemo(() => byCategory(shown), [shown])
  const [folded, setFolded] = useFolded()
  // A search shows every match: folding waits until the search is cleared.
  const searching = query.trim() !== ''
  const isOpen = (c: Category) => searching || !folded.has(c)
  const toggle = (c: Category) =>
    setFolded((prev) => {
      const next = new Set(prev)
      if (next.has(c)) next.delete(c)
      else next.add(c)
      return next
    })
  const allFolded = groups.every(([c]) => folded.has(c))
  const foldAll = () => setFolded(allFolded ? new Set() : new Set(groups.map(([c]) => c)))
  // The foods finished or halved from their row, the last one on top: Undo goes back one by one.
  const [finished, setFinished] = useState<{ item: InventoryItem; done: RowDone; turn: number; undone?: boolean; from?: Finished }[]>(() => {
    // Removed from its own page just before.
    const from = getFinished()
    return from ? [{ item: from.item, done: { as: from.as }, turn: 1, from }] : []
  })
  useEffect(() => setFinishedElsewhere(null), [])
  // Its Undo was still saving on the screen before: once saved, that food is back.
  useEffect(() => onUndoneElsewhere((from) => setFinished((all) => all.filter((f) => f.from !== from))), [])
  const last = finished.at(-1)
  // As tall as the Undo bar and the button under it: a long name in large text takes many lines.
  const bar = useRef<HTMLDivElement>(null)
  const [barHeight, setBarHeight] = useState(0)
  useLayoutEffect(() => setBarHeight(bar.current?.offsetHeight ?? 0), [last])
  const empty = items !== null && sorted.length === 0
  // Once the search has had the cursor, it stays for the visit: it never leaves under the fingers, and
  // a tap on a filter beside it is never lost to the row closing as the field loses the cursor.
  const [searchUsed, setSearchUsed] = useState(false)
  // Always there while a search or a filter is on, so there is a way out. Not while loading: no flash.
  const filtering = filter !== 'all' || soonOnly || query !== ''
  const showFilters = !empty && (filtering || searchUsed || sorted.length >= FOODS_FOR_FILTERS)
  // Each number is what a tap on that button would show.
  const count = (f: Filter, list = pool) => filterItems(list, f, '').length
  const row = (item: InventoryItem) => (
    <InventoryRow key={item.id} item={item} showPlace={filter === 'all'} canEdit={canEdit} onFinished={(done) => setFinished((all) => [...all.filter((f) => !f.undone), { item, done, turn: (all.at(-1)?.turn ?? 0) + 1 }])} />
  )
  const newLink = `/inventory/new${filter !== 'all' ? `?in=${filter}` : ''}`
  const scanLink = `/scan${filter !== 'all' ? `?in=${filter}` : ''}`

  return (
    <div className="flex flex-col gap-4 pb-20">
      <PageHeader
        title={t('pages.inventory')}
        back
        action={
          canEdit && !empty ? (
            <Link to={scanLink} className="flex min-h-touch items-center gap-2 rounded-pill px-3 font-semibold text-accent">
              <CameraIcon />
              {t('inventory.scan')}
            </Link>
          ) : null
        }
      />

      {!canEdit && (
        <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t(allowed ? 'inventory.readOnly' : 'roles.recipesOnly')}
        </p>
      )}

      {canEdit && !empty && (
        <Link
          to="/inventory/update"
          className="flex min-h-touch items-center gap-3 rounded-card border border-border bg-card px-4 text-muted active:bg-card-raised"
        >
          <ChatIcon className="shrink-0 text-accent" />
          <span className="truncate">{t('inventory.typeChange')}</span>
        </Link>
      )}

      {ticked.length > 0 && (
        <div role="status" className="flex flex-col gap-1 rounded-card border border-ok/60 px-4 py-3 text-sm">
          <p>{t('inventory.ticked', { count: ticked.length, list: ticked.join(', ') })}</p>
          <Link to="/list" className="min-h-touch content-center font-semibold text-accent underline">
            {t('inventory.openList')}
          </Link>
        </div>
      )}

      {showFilters && (
        <>
          <div className="flex flex-wrap gap-1.5">
            <div className="relative min-w-[9rem] flex-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" width={20} height={20} />
            <input
              type="search"
              value={query}
              onChange={(e) => setParam('q', e.target.value)}
              onFocus={() => setSearchUsed(true)}
              placeholder={t('inventory.search')}
              aria-label={t('inventory.search')}
              className="min-h-touch w-full rounded-pill border border-border bg-card pr-4 pl-11 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>
          <button
            type="button"
            aria-pressed={soonOnly}
            onClick={() => setParam('soon', soonOnly ? '' : '1')}
            className={`flex min-h-touch shrink-0 flex-col items-center justify-center rounded-card px-3 text-sm leading-tight font-medium ${soonOnly ? 'bg-accent text-on-accent' : 'bg-card text-text'}`}
          >
            <span>{t('inventory.soon')}</span>{' '}
            <span className={`text-xs ${soonOnly ? '' : 'text-muted'}`}>{count(filter, soon)}</span>
          </button>
          </div>

          {/* All four places on one row: each as wide as its name, the count under it. Large text takes two. */}
          <div role="radiogroup" aria-label={t('inventory.filterLabel')} className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => {
              const active = f === filter
              return (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setParam('in', f)}
                  className={`flex min-h-touch min-w-touch flex-auto flex-col items-center justify-center rounded-card px-1 text-sm leading-tight font-medium ${active ? 'bg-accent text-on-accent' : 'bg-card text-text'}`}
                >
                  <span>{t(`location.${f}`)}</span>{' '}
                  <span className={`text-xs ${active ? '' : 'text-muted'}`}>{count(f)}</span>
                </button>
              )
            })}
          </div>
        </>
      )}

      {/* Always there, so its Undo stays whatever the filters show afterwards. */}
      <ClearPast foods={shown.filter((i) => i.expiresOn !== null && daysUntil(i.expiresOn) < 0)} offered={soonOnly} />

      {items === null ? (
        <div className="flex justify-center py-10">
          <Spinner className="size-8 text-accent" />
          <span className="sr-only">{t('common.loading')}</span>
        </div>
      ) : sorted.length === 0 ? (
        <>
          <EmptyState icon={<FridgeIcon width={32} height={32} />}>{t('empty.inventory')}</EmptyState>
          {canEdit && (
            <div className="flex flex-col gap-1">
              <Link to={scanLink} className="flex min-h-touch items-center justify-center gap-2 rounded-pill bg-accent px-4 font-semibold text-on-accent">
                <CameraIcon width={20} height={20} />
                {t('inventory.scanPhoto')}
              </Link>
              <div className="flex flex-wrap justify-center gap-x-4">
                <Link to="/inventory/update" className="flex min-h-touch items-center gap-2 px-3 font-semibold text-accent">
                  <ChatIcon width={20} height={20} />
                  {t('inventory.addByText')}
                </Link>
                <Link to={newLink} className="flex min-h-touch items-center gap-2 px-3 font-semibold text-accent">
                  <PlusIcon width={20} height={20} />
                  {t('inventory.add')}
                </Link>
              </div>
            </div>
          )}
        </>
      ) : shown.length === 0 ? (
        <EmptyState icon={<SearchIcon width={32} height={32} />}>{t(soonOnly && !searching ? 'inventory.noneSoon' : 'inventory.noMatch', { count: EXPIRING_SOON_DAYS })}</EmptyState>
      ) : soonOnly ? (
        // One list, the soonest first whatever its type, and nothing folded away.
        <ul aria-label={t('inventory.listLabel')} className="flex flex-col gap-2">
          {shown.map(row)}
        </ul>
      ) : (
        // Grouped by type, in the order of the categories; in each, what expires soon first, then by name.
        <div role="group" aria-label={t('inventory.listLabel')} className="flex flex-col gap-3">
          {/* On a line of its own: beside a category, it looked like that category's button (owner, 2026-12-22). */}
          {!searching && groups.length > 1 && (
            <button type="button" onClick={foldAll} className="-my-2 min-h-touch self-end px-1 text-sm font-medium text-accent">
              {allFolded ? t('inventory.unfoldAll') : t('inventory.foldAll')}
            </button>
          )}
          {groups.map(([category, list]) => (
            <section key={category} aria-labelledby={`cat-${category}`} className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <h2 className="min-w-0 flex-1 text-base font-semibold">
                  {searching ? (
                    <span id={`cat-${category}`} className="flex items-baseline gap-2">
                      {t(`category.${category}`)}
                      <span className="text-sm font-normal text-muted">{list.length}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      id={`cat-${category}`}
                      aria-expanded={isOpen(category)}
                      aria-controls={`list-${category}`}
                      onClick={() => toggle(category)}
                      className="flex min-h-touch w-full items-center gap-2 text-left"
                    >
                      <ChevronRightIcon
                        width={18}
                        height={18}
                        aria-hidden="true"
                        className={`shrink-0 text-muted transition-transform motion-reduce:transition-none ${isOpen(category) ? 'rotate-90' : ''}`}
                      />
                      {t(`category.${category}`)}{' '}
                      <span className="text-sm font-normal text-muted">{list.length}</span>
                      {!isOpen(category) && <SoonNote list={list} />}
                    </button>
                  )}
                </h2>
              </div>
              <ul id={`list-${category}`} hidden={!isOpen(category)} className="flex flex-col gap-2">
                {list.map(row)}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* Big cleanup: empty one place, with a strong confirmation. Keyed so another tab starts fresh.
          Not beside Expires soon: it empties the whole place, not the few foods shown. */}
      {canEdit && items !== null && filter !== 'all' && !soonOnly && <ClearPlace key={filter} location={filter} count={count(filter)} />}

      {/* Asked last, so the food comes first. */}
      <AlertPrompt />

      {/* Room for the Undo bar, so it never hides the last row. */}
      {last && <div className="min-h-28" style={{ height: barHeight }} aria-hidden="true" />}

      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+12px)] z-10 flex flex-col items-center gap-2 px-page" ref={bar}>
        {last && (
          <FinishedBar
            key={last.turn}
            item={last.item}
            done={last.done}
            // The one before is offered next; the last one left says it is back.
            onUndone={() => setFinished((all) => (all.length > 1 ? all.filter((f) => f.turn !== last.turn) : all.map((f) => ({ ...f, undone: true }))))}
            // What was finished before one that can't be undone still can be.
            onClose={(onlyThis) => setFinished((all) => (onlyThis ? all.filter((f) => f.turn !== last.turn) : []))}
          />
        )}
        {canEdit && !empty ? (
          <Link
            to={newLink}
            className="pointer-events-auto flex min-h-touch items-center gap-2 rounded-pill bg-accent px-6 font-semibold text-on-accent shadow-lg"
          >
            <PlusIcon width={20} height={20} />
            {t('inventory.add')}
          </Link>
        ) : null}
      </div>
    </div>
  )
}

/** On a folded category: how many of its foods to use soon, so none is forgotten. */
function SoonNote({ list }: { list: InventoryItem[] }) {
  const { t } = useTranslation()
  const soon = expiringSoon(list, EXPIRING_SOON_DAYS).length
  if (!soon) return null
  return (
    <>
      {' '}
      <span className="ml-auto text-sm font-normal text-warn">{t('inventory.soonInFolded', { count: soon })}</span>
    </>
  )
}
