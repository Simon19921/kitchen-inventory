import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useCan } from '../state/household'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/EmptyState'
import { CameraIcon, CartIcon, TagIcon, TrashIcon } from '../components/icons'
import { Button, Spinner, TextField } from '../components/ui'
import { ServiceError } from '../services/types'
import { useShopping } from '../state/shopping'
import { AISLES, aisleOf } from '../lib/shelfLife'
import { Regulars } from '../components/Regulars'
import { shareText } from '../lib/share'
import { foodPictureUrl } from '../lib/foodPictures'
import type { Category } from '../services/types'
import type { Aisle } from '../lib/shelfLife'

/** A line whose name has no picture shows its aisle's. */
const AISLE_CATEGORY: Record<Aisle, Category> = {
  produce: 'produce',
  dairy: 'dairy',
  meat: 'meat',
  bakery: 'bakery',
  pantry: 'condiments',
  frozen: 'frozen',
  beverages: 'beverages',
  other: 'other',
}

/**
 * The household's shopping list: add, tick, remove, live on both phones (M5), grouped by store
 * aisle (M7, from the shelf-life table's foods).
 */
export function ShoppingListPage() {
  const { t } = useTranslation()
  const canScan = useCan().editInventory
  const { items, canEdit, add, setChecked, remove } = useShopping()
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shared, setShared] = useState<'copied' | 'failed' | null>(null)
  const toBuy = items?.filter((i) => !i.checked).length ?? 0
  const checked = items?.filter((i) => i.checked) ?? []
  // By store aisle (M7), in the order of a Québec grocery store; what is left to buy first.
  const groups = useMemo(
    () =>
      AISLES.map((aisle) => ({
        aisle,
        list: (items ?? []).filter((i) => aisleOf(i.name) === aisle).sort((a, b) => Number(a.checked) - Number(b.checked)),
      })).filter((g) => g.list.length > 0),
    [items],
  )

  async function run(action: () => Promise<unknown>) {
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    }
  }

  /** What is left to buy, by aisle, as plain text for someone who isn't in the app. */
  async function share() {
    const text = groups
      .map(({ aisle, list }) => ({ aisle, left: list.filter((i) => !i.checked) }))
      .filter((g) => g.left.length > 0)
      .map(({ aisle, left }) => [t(`aisle.${aisle}`), ...left.map((i) => `• ${i.name}${i.quantity ? ` (${i.quantity})` : ''}`)].join('\n'))
      .join('\n\n')
    const result = await shareText(t('pages.list'), `${t('pages.list')}\n\n${text}`)
    setShared(result === 'copied' || result === 'failed' ? result : null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    await run(async () => {
      await add([{ name: name.trim(), quantity: quantity.trim() || null }])
      setName('')
      setQuantity('')
    })
    setBusy(false)
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('pages.list')} />

      {!canEdit && (
        <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t('shopping.offline')}
        </p>
      )}

      {/* One row: the item, its amount and Add, so the list itself starts high on the screen. */}
      <form onSubmit={(e) => void submit(e)} className="flex items-end gap-2 rounded-card bg-card p-3">
        <div className="min-w-0 flex-1">
          <TextField label={t('shopping.addLabel')} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} disabled={!canEdit} className="w-full" />
        </div>
        <div className="w-24 shrink-0">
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
        <Button type="submit" busy={busy} disabled={!canEdit || !name.trim()} className="shrink-0">
          {t('shopping.add')}
        </Button>
      </form>

      <Regulars />

      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}

      {items === null ? (
        <div className="flex justify-center py-10">
          <Spinner className="size-8 text-accent" />
          <span className="sr-only">{t('common.loading')}</span>
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={<CartIcon width={32} height={32} />}>{t('empty.list')}</EmptyState>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted">{t('shopping.toBuy', { count: toBuy })}</p>
            {toBuy > 0 && (
              <Button variant="ghost" onClick={() => void share()} className="px-2 text-sm">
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
            <section key={aisle} aria-labelledby={`aisle-${aisle}`} className="flex flex-col gap-2">
              <h2 id={`aisle-${aisle}`} className="font-semibold text-muted">
                {t(`aisle.${aisle}`)}
              </h2>
              <ul className="flex flex-col gap-2" aria-labelledby={`aisle-${aisle}`}>
                {list.map((item) => (
                  <li key={item.id} className="flex items-center gap-2 rounded-card bg-card px-3">
                    <label className="flex min-h-touch min-w-0 flex-1 items-center gap-3 py-2">
                      <input
                        type="checkbox"
                        checked={item.checked}
                        disabled={!canEdit}
                        onChange={(e) => void run(() => setChecked(item.id, e.target.checked))}
                        className="size-6 shrink-0 accent-[var(--color-accent)]"
                      />
                      <img
                        src={foodPictureUrl({ name: item.name, category: AISLE_CATEGORY[aisle] })}
                        alt=""
                        width={28}
                        height={28}
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        className={`shrink-0 ${item.checked ? 'opacity-50' : ''}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className={`block ${item.checked ? 'text-muted line-through' : ''}`}>
                          {item.name}
                          {item.quantity ? <span className="text-muted"> · {item.quantity}</span> : null}
                        </span>
                        {item.recipeTitle && <span className="block truncate text-sm text-muted">{t('shopping.forRecipe', { title: item.recipeTitle })}</span>}
                      </span>
                    </label>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => void run(() => remove([item.id]))}
                      aria-label={t('shopping.remove', { name: item.name })}
                      className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted disabled:opacity-50"
                    >
                      <TrashIcon width={20} height={20} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {checked.length > 0 && (
            <Button variant="secondary" disabled={!canEdit} onClick={() => void run(() => remove(checked.map((i) => i.id)))}>
              {t('shopping.clearChecked', { count: checked.length })}
            </Button>
          )}
        </>
      )}

      {/* Price Check (M8): what is left to buy, store by store. */}
      {toBuy > 0 && (
        <Link to="/prices" className="flex min-h-touch items-center justify-center gap-2 self-center px-3 font-semibold text-accent">
          <TagIcon width={20} height={20} />
          {t('prices.listLink')}
        </Link>
      )}

      {/* Back from the store: grocery mode (M6) puts what was bought away in the inventory. */}
      {canScan && (
        <Link to="/scan?in=groceries" className="flex min-h-touch items-center justify-center gap-2 self-center px-3 font-semibold text-accent">
          <CameraIcon width={20} height={20} />
          {t('shopping.scanGroceries')}
        </Link>
      )}
    </div>
  )
}
