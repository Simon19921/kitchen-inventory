import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useCan, useMyHousehold } from '../state/household'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/EmptyState'
import { LoadError } from '../components/LoadError'
import { CameraIcon, CartIcon, CloseIcon, EditIcon, TagIcon, TrashIcon } from '../components/icons'
import { Button, Fold, Spinner, TextField } from '../components/ui'
import { ServiceError, type InventoryItem, type RegularItem, type RemovedAs, type ShoppingItem } from '../services/types'
import { useShopping } from '../state/shopping'
import { useInventory } from '../state/inventory'
import { normalizeFoodName } from '../lib/shelfLife'
import { byAisle, pickedAisles } from '../lib/aisles'
import { byName } from '../lib/inventory'
import { FinishedBar } from '../components/InventoryRow'
import { amountAtHome, atHome, notCounted } from '../lib/atHome'
import { useExactFoods } from '../state/exactFoods'
import { HomeMatches } from '../components/HomeMatches'
import { sameToBuy } from '../lib/shoppingList'
import { readCache, writeCache } from '../lib/cache'
import { useAisleOrder } from '../state/aisles'
import { Regulars } from '../components/Regulars'
import { shareText } from '../lib/share'
import { shoppingPictureUrl } from '../lib/foodPictures'
import { usedNames } from '../lib/usedNames'
import { useWakeLock } from '../lib/wakeLock'

const MAX_SUGGESTIONS = 5
/** A name is looked up at home once the typing pauses, so it isn't read out at every letter. */
const TYPING_PAUSE_MS = 400

const rowButton = 'flex size-touch shrink-0 items-center justify-center rounded-pill text-muted disabled:opacity-50'

/** The lines taken off, and the lines there were then (one added since may already put one back). */
type Removed = { lines: ShoppingItem[]; known: Set<string>; /** An Undo already failed. */ tried?: boolean }

/**
 * The household's shopping list: add, tick, remove, live on both phones (M5), grouped by store
 * aisle (M7), in the order of the household's store (owner request 2026-12-22). Ticked items
 * gather at the bottom.
 */
export function ShoppingListPage() {
  const { t, i18n } = useTranslation()
  const canScan = useCan().editInventory
  const { household } = useMyHousehold()
  const { items, loadError, reload, canEdit, add, setChecked, change, remove } = useShopping()
  const { items: inventory, canEdit: canEditFood, remove: removeFood } = useInventory()
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A failed tick is said at the bottom: the top of a long list is out of sight.
  const [tickError, setTickError] = useState<string | null>(null)
  const [shared, setShared] = useState<'copied' | 'failed' | null>(null)
  /** The line already to buy, when the same food was typed again. */
  const [already, setAlready] = useState<ShoppingItem | null>(null)
  /** The line opened to change its name or amount, as it was then; `removing`: taken off from here. */
  const [editing, setEditing] = useState<{ line: ShoppingItem; removing?: boolean } | null>(null)
  /** The name of a line removed on the other phone while it was open here. */
  const [gone, setGone] = useState<string | null>(null)
  // The last one on top: Undo goes back one by one.
  const [removals, setRemovals] = useState<Removed[]>([])
  const removed = removals.at(-1)
  // Kept on the phone: in a store without signal, a line still goes in the aisle picked for it.
  const regularsKey = `regulars:${household.id}`
  const [regulars, setRegulars] = useState<RegularItem[]>(() => readCache<RegularItem[]>(regularsKey) ?? [])
  const onRegulars = useCallback(
    (list: RegularItem[]) => {
      setRegulars(list)
      writeCache(regularsKey, list)
    },
    [regularsKey],
  )
  const { order } = useAisleOrder()
  const { names: exact, reload: reloadExact } = useExactFoods()
  useEffect(() => void reloadExact(), [reloadExact])
  /** null until the person opens or closes it: then open only when nothing is left to buy. */
  const [cartOpen, setCartOpen] = useState<boolean | null>(null)
  /** Being removed: the server has not answered yet. */
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set())
  const nameInput = useRef<HTMLInputElement>(null)
  const toBuy = items?.filter((i) => !i.checked).length ?? 0
  // The open line stays where it was, ticked or renamed on the other phone: moving it would lose what is typed.
  const openId = editing?.line.id
  const checked = (items ?? []).filter((i) => i.checked && i.id !== openId).sort((a, b) => byName(a, b))
  // In the store, the list stays readable without touching the screen.
  useWakeLock(toBuy > 0)
  const groups = useMemo(
    () => {
      const shown = (items ?? []).map((i) => (i.id === editing?.line.id ? { ...i, name: editing.line.name, checked: false } : i))
      return byAisle(shown.filter((i) => !i.checked), order, pickedAisles(regulars))
    },
    [items, editing, order, regulars],
  )

  const typed = useSettled(name.trim(), TYPING_PAUSE_MS)
  // Said only while the box still holds that name: it never stays under another one.
  const settled = typed === name.trim() && typed.length >= 3
  const have = settled && inventory ? atHome(typed, inventory, undefined, exact) : null
  const others = settled && inventory ? notCounted(typed, inventory, exact) : []
  const haveAmount = have ? amountAtHome(have, t, i18n.resolvedLanguage ?? 'en') : ''
  const havePlace = have ? t(`location.${have.places[0].place}`).toLocaleLowerCase(i18n.resolvedLanguage) : ''
  // In several places, each amount has its place already.
  const haveText = !have ? '' : have.places.length > 1 ? t('shopping.haveSomePlace', { place: haveAmount }) : t(haveAmount ? 'shopping.haveSome' : 'shopping.haveSomePlace', { amount: haveAmount, place: havePlace })

  // "None left" is about one food: with several (fridge and freezer), which one isn't known.
  const only = have?.items.length === 1 && canEditFood ? have.items[0] : null
  /** The food at home said to be finished from here, for its Undo. `typing`: while it was typed. */
  const [finished, setFinished] = useState<{ food: InventoryItem; as: RemovedAs; typing: boolean; n: number } | null>(null)
  const [finishing, setFinishing] = useState(false)
  const finishCount = useRef(0)
  const showFinished = useCallback((food: InventoryItem, as: RemovedAs, typing = false) => setFinished({ food, as, typing, n: ++finishCount.current }), [])
  async function noneLeft(food: InventoryItem) {
    setFinishing(true)
    await run(async () => {
      await removeFood(food.id, 'used')
      showFinished(food, 'used', true)
      nameInput.current?.focus()
    })
    setFinishing(false)
  }

  const suggestions = suggest(name, household.id, regulars, inventory?.map((i) => i.name) ?? [], items ?? [])

  // An emptied cart forgets whether it was open.
  if (cartOpen !== null && items && checked.length === 0) setCartOpen(null)
  if (editing && !editing.removing && items && !items.some((i) => i.id === openId)) {
    setEditing(null)
    setGone(editing.line.name)
  }

  async function run(action: () => Promise<unknown>, show = setError) {
    setError(null)
    setTickError(null)
    setAlready(null)
    setGone(null)
    try {
      await action()
    } catch (e) {
      show(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    }
  }

  /** What is left to buy, by aisle, as plain text for someone who isn't in the app. */
  async function share() {
    const text = byAisle((items ?? []).filter((i) => !i.checked), order, pickedAisles(regulars))
      .map(({ aisle, list }) => [t(`aisle.${aisle}`), ...list.map((i) => `• ${i.name}${i.quantity ? ` (${i.quantity})` : ''}`)].join('\n'))
      .join('\n\n')
    const result = await shareText(t('pages.list'), `${t('pages.list')}\n\n${text}`)
    setShared(result === 'copied' || result === 'failed' ? result : null)
  }

  /** The line to buy that says the same already. Another amount is another line. */
  const onList = (line: { name: string; quantity: string | null }, except?: string) => sameToBuy(items ?? [], line, except)
  const alreadyText = (i: ShoppingItem) => t('shopping.already', { name: i.quantity ? `${i.name} (${i.quantity})` : i.name })

  async function addLine(line: { name: string; quantity: string | null }) {
    // The next one may be typed already when the answer comes: that stays.
    const clearTyped = () => {
      setName((now) => (now === name ? '' : now))
      setQuantity((now) => (now === quantity ? '' : now))
    }
    // Typed again with nothing new to say: once is enough.
    const same = onList(line)
    if (same) {
      setError(null)
      setGone(null)
      setAlready(same)
      clearTyped()
      return
    }
    setBusy(true)
    await run(async () => {
      await add([line])
      clearTyped()
    })
    setBusy(false)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (name.trim()) await addLine({ name: name.trim(), quantity: quantity.trim() || null })
  }

  function removeLines(all: ShoppingItem[]) {
    // Tapped twice on a slow connection: removed once, with one Undo.
    const lines = all.filter((l) => !leaving.has(l.id))
    if (lines.length === 0) return
    const removing = (on: boolean) => {
      setLeaving((ids) => new Set([...ids].filter((id) => !lines.some((l) => l.id === id)).concat(on ? lines.map((l) => l.id) : [])))
      setEditing((e) => (e && lines.some((l) => l.id === e.line.id) ? { ...e, removing: on } : e))
    }
    removing(true)
    void run(async () => {
      try {
        await remove(lines.map((l) => l.id))
      } catch (e) {
        removing(false)
        throw e
      }
      setLeaving((ids) => new Set([...ids].filter((id) => !lines.some((l) => l.id === id))))
      setEditing((e) => (e?.removing ? null : e))
      setRemovals((all) => [...all, { lines, known: new Set((items ?? []).map((i) => i.id)) }])
    }, setTickError)
  }

  function undo() {
    if (!removed) return
    const { lines, known, tried } = removed
    setRemovals((all) => all.filter((r) => r !== removed))
    const same = (a: ShoppingItem, b: ShoppingItem) => normalizeFoodName(a.name) === normalizeFoodName(b.name) && a.quantity === b.quantity
    const isBack = (i: ShoppingItem, line: ShoppingItem) => i.id === line.id || (!known.has(i.id) && same(i, line))
    // Another phone may have put one back meanwhile: then it isn't added again.
    const gone = lines.filter((line) => !(items ?? []).some((i) => isBack(i, line)))
    const ticked = lines.filter((l) => l.checked)
    // After a failed Undo, lines may be back without their tick.
    const unticked = tried ? (items ?? []).filter((i) => !i.checked && ticked.some((l) => isBack(i, l))) : []
    if (gone.length === 0 && unticked.length === 0) return
    void run(async () => {
      try {
        const made = gone.length ? await add(gone.map(({ name, quantity, recipeTitle }) => ({ name, quantity, recipeTitle }))) : []
        const toTick = [...unticked, ...made.filter((m) => ticked.some((l) => same(l, m)))]
        await Promise.all(toTick.map((i) => setChecked(i.id, true)))
      } catch (e) {
        setRemovals((all) => [...all, { ...removed, tried: true }])
        throw e
      }
    }, setTickError)
  }

  /** Closes the line's form and gives its button the focus back. */
  function closeLine(id: string) {
    setEditing(null)
    requestAnimationFrame(() => document.getElementById(`edit-line-${id}`)?.focus())
  }

  const row = (item: ShoppingItem) => editing?.line.id === item.id ? (
    <li key={item.id}>
      <EditLine
        line={editing.line}
        disabled={!canEdit}
        onSave={async (patch) => {
          const live = items!.find((i) => i.id === item.id)!
          // Renamed to another line still to buy: said here, as when adding.
          const renamed = patch.name !== undefined && normalizeFoodName(patch.name) !== normalizeFoodName(editing.line.name)
          const same = renamed ? onList({ name: patch.name!, quantity: patch.quantity !== undefined ? patch.quantity : live.quantity }, item.id) : undefined
          if (same) return alreadyText(same)
          if (Object.keys(patch).length > 0 && !(await change(item.id, patch))) setGone(editing.line.name)
          closeLine(item.id)
          return null
        }}
        onRemove={() => removeLines([items!.find((i) => i.id === item.id)!])}
        onCancel={() => closeLine(item.id)}
      />
    </li>
  ) : (
    <li key={item.id} className={`@container flex items-center ${leaving.has(item.id) ? 'opacity-50' : ''}`}>
      <label className="mr-1 flex min-h-touch min-w-0 flex-1 items-center gap-3 py-2">
        <input
          type="checkbox"
          checked={item.checked}
          disabled={!canEdit}
          onChange={(e) => void run(() => setChecked(item.id, e.target.checked), setTickError)}
          className="size-6 shrink-0 accent-[var(--color-accent)]"
        />
        {/* With very large text, its room goes to the name. */}
        <img
          src={shoppingPictureUrl(item.name)}
          alt=""
          width={28}
          height={28}
          loading="lazy"
          decoding="async"
          draggable={false}
          className={`shrink-0 @max-[16em]:hidden ${item.checked ? 'opacity-50' : ''}`}
        />
        <span className="min-w-0 flex-1 wrap-anywhere">
          <span className={`block ${item.checked ? 'text-muted line-through' : ''}`}>
            {item.name}
            {item.quantity ? <span className="text-muted"> · {item.quantity}</span> : null}
          </span>
          {item.recipeTitle && <span className="line-clamp-2 text-sm text-muted">{t('shopping.forRecipe', { title: item.recipeTitle })}</span>}
        </span>
      </label>
      {/* Off the list in one tap (owner request 2026-12-23), with Undo below. In the cart there is nothing to change. */}
      {!item.checked && (
        <button
          type="button"
          id={`edit-line-${item.id}`}
          disabled={!canEdit}
          onClick={() => {
            setGone(null)
            setEditing({ line: item })
          }}
          aria-label={t('shopping.edit', { name: item.name })}
          className={rowButton}
        >
          <EditIcon width={18} height={18} />
        </button>
      )}
      <button type="button" disabled={!canEdit || leaving.has(item.id)} onClick={() => removeLines([item])} aria-label={t('shopping.remove', { name: item.name })} className={`-mr-2 ${rowButton}`}>
        <TrashIcon width={20} height={20} />
      </button>
    </li>
  )

  // Above the list while it is empty (the quickest way to fill it), below it once it has items.
  const regularsFirst = items !== null && items.length === 0
  const regularsCard = <Regulars key="regulars" onChange={onRegulars} onFinished={showFinished} order={order} orderLink={toBuy === 0} />

  // A list on paper: next to the box while there is nothing yet, below the list after.
  const scanList = canScan && (
    <Link key="scan-list" to="/list/scan" className="flex min-h-touch items-center justify-center gap-2 rounded-card bg-card px-3 py-2 text-center text-sm font-semibold text-accent">
      <CameraIcon width={20} height={20} className="shrink-0" />
      {t('listScan.title')}
    </Link>
  )

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('pages.list')}
        action={
          // Price Check (M8): what is left to buy, store by store. Its only door since it left Home, so at the top.
          toBuy > 0 ? (
            <Link to="/prices" aria-label={t('prices.listLink')} className="flex min-h-touch items-center gap-2 rounded-pill px-3 font-semibold text-accent">
              <TagIcon />
              {t('prices.listShort')}
            </Link>
          ) : null
        }
      />

      {!canEdit && (
        <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t('shopping.offline')}
        </p>
      )}

      <div className="flex flex-col gap-2 rounded-card bg-card p-3">
        {/* One row: the item, its amount and Add, so the list itself starts high on the screen. On a
            narrow phone or with large text the row breaks: the item keeps room to be read. */}
        <form onSubmit={(e) => void submit(e)} className="flex flex-wrap items-end gap-1.5">
          <div className="min-w-[7rem] flex-1">
            <TextField
              ref={nameInput}
              label={t('shopping.addLabel')}
              value={name}
              maxLength={120}
              autoComplete="off"
              onChange={(e) => {
                setName(e.target.value)
                setAlready(null)
              }}
              disabled={!canEdit}
              className="w-full"
            />
          </div>
          <div className="w-20 shrink-0">
            <TextField
              label={t('shopping.quantityLabel')}
              placeholder={t('shopping.quantityPlaceholder')}
              value={quantity}
              maxLength={40}
              onChange={(e) => setQuantity(e.target.value)}
              disabled={!canEdit}
              className="w-full"
            />
          </div>
          <Button type="submit" busy={busy} disabled={!canEdit || !name.trim()} className="ml-auto shrink-0">
            {t('shopping.add')}
          </Button>
        </form>
        {/* The box's text is read out; tapping it lists the food it is about. */}
        <HomeMatches
          asked={name.trim()}
          counted={have?.items ?? []}
          others={others}
          line={haveText || null}
          tone="text-muted"
          lineClass="px-1"
          status
          onFinished={(food, as) => {
            showFinished(food, as, true)
            nameInput.current?.focus()
          }}
          fallback={() => nameInput.current?.focus()}
          after={
            // Buying more because it is finished: the inventory is put right on the spot (2026-12-23).
            only && (
              <button type="button" disabled={finishing} onClick={() => void noneLeft(only)} aria-label={t('shopping.noneLeftLabel', { name: only.name })} className="min-h-touch px-1 text-sm font-semibold text-accent disabled:opacity-50">
                {t('shopping.noneLeft')}
              </button>
            )
          }
        />
        {canEdit && suggestions.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label={t('shopping.suggestions')}>
            {suggestions.map((s) => (
              <li key={s.name}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    nameInput.current?.focus()
                    void addLine({ name: s.name, quantity: quantity.trim() || s.quantity })
                  }}
                  className="min-h-touch rounded-3xl bg-card-raised px-4 py-2 text-left wrap-anywhere"
                >
                  {s.name}
                  {s.quantity && <span className="text-muted"> ({s.quantity})</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}

      <p role="status" className={already ? 'text-sm text-muted' : 'sr-only'}>
        {already && alreadyText(already)}
      </p>

      {regularsFirst && scanList}
      {regularsFirst && regularsCard}

      {items === null && loadError ? (
        <LoadError error={loadError} onRetry={() => void reload()} />
      ) : items === null ? (
        <div className="flex justify-center py-10">
          <Spinner className="size-8 text-accent" />
          <span className="sr-only">{t('common.loading')}</span>
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={<CartIcon width={32} height={32} />}>{t('empty.list')}</EmptyState>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between">
            <p className="text-sm text-muted">{t('shopping.toBuy', { count: toBuy })}</p>
            {toBuy > 0 && (
              <Button variant="ghost" onClick={() => void share()} className="-mr-2 ml-auto px-2! text-sm">
                {t('shopping.share')}
              </Button>
            )}
          </div>
          {shared && (
            <p role="status" className="text-sm text-muted">
              {t(shared === 'copied' ? 'shopping.shareCopied' : 'shopping.shareFailed')}
            </p>
          )}
          {groups.map(({ aisle, list }) => (
            <section key={aisle} aria-labelledby={`aisle-${aisle}`} className="flex flex-col gap-1">
              <h2 id={`aisle-${aisle}`} className="px-1 text-sm font-semibold text-muted">
                {t(`aisle.${aisle}`)}
              </h2>
              <ul className="divide-y divide-border rounded-card bg-card px-3" aria-labelledby={`aisle-${aisle}`}>
                {list.map(row)}
              </ul>
            </section>
          ))}
          {/* Set once: under the aisles, so the list starts higher. */}
          {toBuy > 0 && (
            <Link to="/list/aisles" className="-my-2 flex min-h-touch items-center self-start px-1 text-sm text-accent">
              {t('aisles.link')}
            </Link>
          )}
          {checked.length > 0 && (
            <Fold
              id="in-cart"
              title={t('shopping.inCart', { count: checked.length })}
              open={cartOpen ?? toBuy === 0}
              onToggle={() => setCartOpen(!(cartOpen ?? toBuy === 0))}
            >
              <ul className="divide-y divide-border" aria-label={t('shopping.inCartLabel')}>
                {checked.map(row)}
              </ul>
              <Button variant="secondary" disabled={!canEdit} onClick={() => removeLines(checked)}>
                {t('shopping.clearChecked', { count: checked.length })}
              </Button>
            </Fold>
          )}
        </>
      )}

      {items !== null && !regularsFirst && scanList}

      {/* Back from the store: grocery mode (M6) puts what was bought away in the inventory. */}
      {canScan && (
        <Link to="/scan?in=groceries" className="flex min-h-touch items-center justify-center gap-2 rounded-card bg-card px-3 py-2 text-center text-sm font-semibold text-accent">
          <CameraIcon width={20} height={20} className="shrink-0" />
          {t('shopping.scanGroceries')}
        </Link>
      )}

      {!regularsFirst && regularsCard}

      {/* Stays above the bottom bar, wherever the line that was taken off or ticked was. */}
      <div className={`sticky bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+8px)] z-[5] flex flex-col gap-2 ${removed || tickError || gone || finished ? '' : '-mt-4'}`}>
        {tickError && (
          <p role="alert" className="rounded-card border border-warn bg-card-raised px-4 py-3 text-sm text-warn shadow-lg">
            {tickError}
          </p>
        )}
        {finished && <FinishedBar key={finished.n} item={finished.food} done={{ as: finished.as }} typing={finished.typing} onUndone={() => {}} onClose={() => setFinished(null)} />}
        <div role="status" className="flex flex-col gap-2">
          {gone && <p className="rounded-card border border-border bg-card-raised px-4 py-3 text-sm shadow-lg">{t('shopping.lineGone', { name: gone })}</p>}
          {removed && (
            <div className="flex flex-wrap items-center rounded-card border border-border bg-card-raised py-1 pr-1 pl-4 shadow-lg">
              <span className="line-clamp-3 min-w-[8rem] flex-1 wrap-anywhere">{removed.lines.length === 1 ? t('shopping.removed', { name: removed.lines[0].name }) : t('shopping.removedMany', { count: removed.lines.length })}</span>
              <span className="ml-auto flex">
                <Button variant="ghost" className="shrink-0 px-3 font-semibold" disabled={!canEdit} onClick={undo}>
                  {t('shopping.undo')}
                </Button>
                <button type="button" aria-label={t('inventory.finishedClose')} onClick={() => setRemovals([])} className={rowButton}>
                  <CloseIcon width={20} height={20} />
                </button>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** The value once it has stopped changing for a moment. */
function useSettled(value: string, ms: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

/** A line opened in place, like a regular: its name and amount, or off the list. */
function EditLine({ line, disabled, onSave, onRemove, onCancel }: {
  /** As the form opened it. */
  line: ShoppingItem
  disabled: boolean
  /** The fields the person changed. Resolves with why it can't be saved, or null. */
  onSave: (patch: { name?: string; quantity?: string | null }) => Promise<string | null>
  onRemove: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(line.name)
  const [quantity, setQuantity] = useState(line.quantity ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    setError(null)
    // Only what was changed here: the rest may have been changed on the other phone meanwhile.
    const patch: { name?: string; quantity?: string | null } = {}
    if (name.trim() !== line.name.trim()) patch.name = name.trim()
    if ((quantity.trim() || null) !== (line.quantity?.trim() || null)) patch.quantity = quantity.trim() || null
    try {
      const refused = await onSave(patch)
      if (refused) {
        setError(refused)
        setBusy(false)
      }
    } catch (err) {
      setError(t(`errors.${err instanceof ServiceError ? err.code : 'unknown'}`))
      setBusy(false)
    }
  }

  return (
    <form aria-label={line.name} onSubmit={(e) => void save(e)} className="flex flex-col gap-3 py-3">
      <div className="flex flex-wrap gap-2">
        <div className="min-w-[8rem] flex-1">
          <TextField id="line-edit-name" label={t('shopping.addLabel')} value={name} maxLength={120} autoComplete="off" onChange={(e) => setName(e.target.value)} className="w-full" />
        </div>
        <div className="w-28 shrink-0">
          <TextField id="line-edit-amount" autoFocus label={t('shopping.quantityLabel')} placeholder={t('shopping.quantityPlaceholder')} value={quantity} maxLength={40} autoComplete="off" onChange={(e) => setQuantity(e.target.value)} className="w-full" />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy} disabled={disabled || !name.trim()}>
          {t('common.save')}
        </Button>
        <Button variant="ghost" className="px-3!" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button variant="ghost" className="ml-auto px-3!" disabled={disabled || busy} aria-label={t('shopping.remove', { name: line.name })} onClick={onRemove}>
          {t('regulars.removeShort')}
        </Button>
      </div>
    </form>
  )
}

/** Up to five names matching what is typed: the regulars, then the inventory, then names used before on this phone. */
function suggest(typed: string, householdId: string, regulars: RegularItem[], inventory: string[], list: ShoppingItem[]) {
  const query = normalizeFoodName(typed)
  if (!query) return []
  const taken = new Set(list.filter((i) => !i.checked).map((i) => normalizeFoodName(i.name)))
  const found: { name: string; quantity: string | null }[] = []
  for (const s of [...regulars, ...[...inventory, ...usedNames(householdId)].map((name) => ({ name, quantity: null }))]) {
    const key = normalizeFoodName(s.name)
    if (taken.has(key) || !(key.startsWith(query) || key.includes(` ${query}`))) continue
    taken.add(key)
    found.push({ name: s.name, quantity: s.quantity })
    if (found.length === MAX_SUGGESTIONS) break
  }
  return found
}
