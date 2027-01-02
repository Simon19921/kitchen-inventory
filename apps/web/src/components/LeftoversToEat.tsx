import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ExpiryLabel } from './ExpiryLabel'
import { FoodIcon } from './FoodIcon'
import { Button } from './ui'
import { ChevronRightIcon } from './icons'
import { inPortions, leftoversToEat } from '../lib/leftovers'
import { formatQuantity } from '../lib/inventory'
import { ServiceError, type InventoryItem, type ItemPatch } from '../services/types'
import { useInventory } from '../state/inventory'
import { useTemperature } from '../state/temperature'
import { inUnit } from '../lib/temperature'

/** The portion eaten is the last one (by now). */
const LAST = Symbol('last portion')

/**
 * Home: the leftovers in the fridge, the ones that go bad first first (owner request 2026-12-19,
 * docs/PLANS-LEFTOVERS.md, part 1). "Ate a portion" takes one off (the last one counts as used up
 * for This month); what isn't counted in portions ("1 L" of soup) can only be all eaten. "Freeze" moves them to the freezer,
 * where they keep about 2 months. Undo for each.
 * `reheat`: the same list in Recipes when No cooking is on (part 4), with how to reheat them.
 * Folded by default (owner request 2026-12-20): the row shows how many and which; open or folded
 * is remembered on the phone.
 */
export function LeftoversToEat({ reheat = false }: { reheat?: boolean }) {
  const { t, i18n } = useTranslation()
  const temperature = useTemperature()
  const { items, update, remove, restore, canEdit, allowed } = useInventory()
  const leftovers = useMemo(() => leftoversToEat(items ?? []), [items])
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [undo, setUndo] = useState<(() => Promise<unknown>) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const openKey = `leftovers:open:${reheat ? 'reheat' : 'home'}`
  const [open, setOpen] = useState(() => readOpen(openKey))
  if (leftovers.length === 0 && !message) return null
  const titleId = reheat ? 'leftovers-reheat-title' : 'leftovers-home-title'
  const listId = `${titleId}-list`
  const toggle = () => {
    setOpen(!open)
    try {
      localStorage.setItem(openKey, open ? '0' : '1')
    } catch {
      // Private mode: folded again next time.
    }
  }

  const fail = (err: unknown) => setError(t(`errors.${err instanceof ServiceError ? err.code : 'unknown'}`))

  type Done = { said: string; back?: () => Promise<unknown> }
  const run = async (item: InventoryItem, work: () => Promise<Done>) => {
    setBusy(item.id)
    setError(null)
    setMessage(null)
    setUndo(null)
    try {
      const { said, back } = await work()
      setMessage(said)
      if (back) setUndo(() => back)
    } catch (err) {
      fail(err)
    } finally {
      setBusy(null)
    }
  }

  const takeBack = async () => {
    setError(null)
    // Undo adds one back, so a second tap meanwhile must not add another.
    setBusy('undo')
    try {
      await undo!()
      setMessage(null)
      setUndo(null)
    } catch (err) {
      fail(err)
    } finally {
      setBusy(null)
    }
  }

  // Counted from the item as it is now, so what the other phone ate or added meanwhile is kept.
  const ate = (item: InventoryItem) =>
    run(item, async () => {
      let left = 0
      if (inPortions(item)) {
        try {
          await update(item.id, (now) => {
            if (!inPortions(now) || now.quantity! <= 1) throw LAST
            left = now.quantity! - 1
            return { quantity: left }
          }, 'ate')
        } catch (err) {
          if (err !== LAST) throw err
        }
      }
      if (left > 0) {
        return { said: t('leftovers.ateSome', { name: item.name, count: left }), back: () => update(item.id, (now) => ({ quantity: (now.quantity ?? 0) + 1 }), 'ate-undo') }
      }
      await remove(item.id, 'used')
      return { said: t('leftovers.ateAll', { name: item.name }), back: () => restore([item.id]) }
    })

  const freeze = (item: InventoryItem) =>
    run(item, async () => {
      let was: ItemPatch = {}
      await update(item.id, (now) => {
        was = { location: now.location, expiresOn: now.expiresOn, expiryEstimated: now.expiryEstimated, daysLeft: now.daysLeft ?? null }
        return { location: 'freezer' }
      })
      return { said: t('leftovers.frozen', { name: item.name }), back: () => update(item.id, was) }
    })

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2 rounded-card bg-card px-4">
      <h2 className="text-lg font-semibold">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={toggle}
          className="flex min-h-touch w-full items-center justify-between gap-2 py-2 text-left"
        >
          <span className="min-w-0">
            <span id={titleId} className="block">
              {t(reheat ? 'leftovers.reheatTitle' : 'leftovers.homeTitle')}
            </span>
            {leftovers.length > 0 && (
              <span className="block truncate text-sm font-normal text-muted">
                {t('leftovers.foldSummary', { count: leftovers.length, names: leftovers.map((i) => i.name).join(', ') })}
              </span>
            )}
          </span>
          <ChevronRightIcon width={20} height={20} className={`shrink-0 text-accent transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
      </h2>
      {open && (
        <div id={listId} className="flex flex-col gap-2 pb-3">
          {reheat && <p className="text-sm text-muted">{t('leftovers.reheatNote', { temp: inUnit(74, temperature) })}</p>}
          {leftovers.length > 0 && (
            <ul className="flex flex-col gap-2">
              {leftovers.map((item) => (
                <li key={item.id} className="flex flex-col gap-2 rounded-card bg-card-raised p-3">
                  <Link to={`/inventory/${item.id}`} className="flex items-center gap-3">
                    <FoodIcon category={item.category} name={item.name} canonicalName={item.canonicalName} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{item.name}</span>
                      <span className="block text-sm">
                        {item.quantity !== null && <span className="text-muted">{formatQuantity(item, i18n.resolvedLanguage ?? 'en')} · </span>}
                        <ExpiryLabel item={item} />
                      </span>
                    </span>
                  </Link>
                  {/* The "recipes and list" level only reads the inventory. */}
                  {allowed && (
                    <div className="flex gap-2">
                      <Button
                        variant="secondary"
                        className="flex-auto px-3 whitespace-nowrap"
                        busy={busy === item.id}
                        disabled={!canEdit || (busy !== null && busy !== item.id)}
                        onClick={() => void ate(item)}
                        aria-label={t(inPortions(item) ? 'leftovers.ateLabel' : 'leftovers.eatenLabel', { name: item.name })}
                      >
                        {t(inPortions(item) ? 'leftovers.ate' : 'leftovers.eaten')}
                      </Button>
                      <Button
                        variant="secondary"
                        className="flex-auto px-3 whitespace-nowrap"
                        disabled={!canEdit || busy !== null}
                        onClick={() => void freeze(item)}
                        aria-label={t('leftovers.freezeLabel', { name: item.name })}
                      >
                        {t('leftovers.freeze')}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {message && (
        <div className="flex items-center justify-between gap-2 pb-1">
          <p role="status" className="min-w-0 text-sm">
            {message}
          </p>
          {undo && (
            <Button variant="ghost" className="shrink-0 px-3" disabled={busy !== null} onClick={() => void takeBack()}>
              {t('clear.undo')}
            </Button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="pb-3 text-sm text-warn">
          {error}
        </p>
      )}
    </section>
  )
}

function readOpen(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}
