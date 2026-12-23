import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ExpiryLabel } from './ExpiryLabel'
import { FoodIcon } from './FoodIcon'
import { CloseIcon, TrashIcon } from './icons'
import { Button } from './ui'
import { formatQuantity, isCountUnit, todayIso } from '../lib/inventory'
import { hasPatch, sameAmount } from '../lib/noAnswer'
import { expiryForChange, normalizeFoodName } from '../lib/shelfLife'
import { ServiceError, type InventoryItem, type ItemPatch, type RemovedAs } from '../services/types'
import { useInventory } from '../state/inventory'
import { useShopping } from '../state/shopping'

/** What was done from a row, for the bar that follows: finished, or halved (with what Undo saves,
 *  and what the halving saved). */
export type RowDone = { as: RemovedAs | 'mistake' } | { as: 'half'; undo: ItemPatch; saved: InventoryItem }

class ChangedSince extends Error {}

/** Half an amount, to two decimals. */
const halfOf = (quantity: number) => Math.round(quantity * 50) / 100

/**
 * One food in the inventory list, on two lines. The row opens the item; the button at its end
 * finishes it without opening it (used it all or threw it out, counted for the month) or says
 * half is left (not counted).
 */
export function InventoryRow({
  item,
  showPlace,
  canEdit,
  onFinished,
}: {
  item: InventoryItem
  showPlace: boolean
  canEdit: boolean
  onFinished: (done: RowDone) => void
}) {
  const { t, i18n } = useTranslation()
  const { remove, update } = useInventory()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState<RemovedAs | 'half' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const group = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!asking) return
    first.current?.focus({ preventScroll: true })
    // Near the bottom, the choices would open behind the "Add item" button and the menu.
    group.current?.scrollIntoView?.({ block: 'nearest' })
  }, [asking])

  const half = item.quantity !== null && item.quantity > 0 ? halfOf(item.quantity) : 0
  const canHalve = half > 0 && half < (item.quantity ?? 0)

  function close() {
    setAsking(false)
    setError(null)
    opener.current?.focus()
  }

  async function halve() {
    setBusy('half')
    setError(null)
    let undo: ItemPatch = {}
    try {
      // Half of what there is now: another phone may have changed the food since this row was drawn.
      const saved = await update(item.id, (now) => {
        const left = now.quantity ? halfOf(now.quantity) : half
        // Less than one whole of something counted: the package is certainly open.
        const opening = isCountUnit(now.unit) && left < 1 && !now.openedOn
        undo = {
          quantity: now.quantity,
          ...(opening ? { openedOn: null, expiresOn: now.expiresOn, expiryEstimated: now.expiryEstimated } : {}),
        }
        if (!opening) return { quantity: left }
        // It was opened some day before: that never makes it keep longer.
        const date = expiryForChange(now, { openedOn: todayIso() }).expiresOn
        const longer = date && now.expiresOn && date > now.expiresOn
        return { quantity: left, openedOn: todayIso(), ...(longer ? { expiresOn: now.expiresOn, expiryEstimated: now.expiryEstimated } : {}) }
      }, 'half')
      close()
      onFinished({ as: 'half', undo, saved })
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    }
    setBusy(null)
  }

  async function finish(as: RemovedAs) {
    setBusy(as)
    setError(null)
    try {
      await remove(item.id, as)
      onFinished({ as })
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
      setBusy(null)
    }
  }

  const amount = formatQuantity(item, i18n.resolvedLanguage ?? 'en')

  return (
    <li
      className="flex flex-col gap-2"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && asking && busy === null) close()
      }}
    >
      <div className="flex items-center rounded-card bg-card pr-1">
        <Link to={`/inventory/${item.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-card p-2 active:bg-card-raised">
          <FoodIcon category={item.category} name={item.name} canonicalName={item.canonicalName} size={32} />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 font-semibold wrap-anywhere">{item.name}</span>
            {/* The amount with the date, not beside the name: it cut long names short. */}
            <span className="block text-sm">
              {amount && <span className="text-muted">{amount} · </span>}
              <ExpiryLabel expiresOn={item.expiresOn} />
              {showPlace && (
                <span className="text-muted">
                  {' · '}
                  <span className="whitespace-nowrap">{t(`location.${item.location}`)}</span>
                </span>
              )}
            </span>
          </span>
        </Link>
        {canEdit && (
          <button
            ref={opener}
            type="button"
            aria-label={t(asking ? 'inventory.finishCancelLabel' : 'inventory.finishLabel', { name: item.name })}
            aria-expanded={asking}
            onClick={() => {
              if (busy !== null) return
              if (asking) close()
              else setAsking(true)
            }}
            className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted"
          >
            {asking ? <CloseIcon width={20} height={20} /> : <TrashIcon width={20} height={20} />}
          </button>
        )}
      </div>
      {asking && canEdit && (
        <div
          ref={group}
          role="group"
          aria-label={t('inventory.finishLabel', { name: item.name })}
          className="flex scroll-mb-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+68px)] flex-wrap gap-2"
        >
          {canHalve && (
            <Button ref={first} variant="secondary" className="flex-auto px-2! whitespace-nowrap" busy={busy === 'half'} disabled={busy !== null} onClick={() => void halve()}>
              {t('item.halfLeft')}
            </Button>
          )}
          <Button ref={canHalve ? undefined : first} variant="secondary" className="flex-auto px-2! whitespace-nowrap" busy={busy === 'used'} disabled={busy !== null} onClick={() => void finish('used')}>
            {t('item.usedUp')}
          </Button>
          <Button
            variant="secondary"
            className="flex-auto border-warn px-2! whitespace-nowrap text-warn"
            busy={busy === 'thrown'}
            disabled={busy !== null}
            onClick={() => void finish('thrown')}
          >
            {t('item.thrownOut')}
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </li>
  )
}

/** After a food is finished or halved from its row: says so, with Undo (which also takes a finished
 *  food off the month's count). `item` is the food as it was before. `typing`: the person is typing
 *  that food on the shopping list, so the focus stays there and the bar doesn't offer to list it. */
export function FinishedBar({ item, done, typing = false, onUndone, onClose }: { item: InventoryItem; done: RowDone; typing?: boolean; onUndone: () => void; onClose: (onlyThis: boolean) => void }) {
  const { t } = useTranslation()
  const { restore, update } = useInventory()
  const [busy, setBusy] = useState(false)
  const [undone, setUndone] = useState(false)
  // Halved, then changed elsewhere: Undo would write over that. Only this one can't be undone.
  const [changed, setChanged] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const undoButton = useRef<HTMLButtonElement>(null)
  // A finished food's row (and the focus in it) is gone: the focus comes here. A halved one stays.
  const gone = done.as !== 'half'
  useEffect(() => {
    if (gone && !typing) undoButton.current?.focus({ preventScroll: true })
  }, [gone, typing])
  const said = {
    used: ['inventory.finishedUsed', 'inventory.finishedUndone'],
    thrown: ['inventory.finishedThrown', 'inventory.finishedUndone'],
    mistake: ['inventory.finishedRemoved', 'inventory.finishedUndone'],
    half: ['inventory.finishedHalf', 'inventory.finishedHalfUndone'],
  }[done.as]

  async function undo() {
    setBusy(true)
    setError(null)
    try {
      if (done.as === 'half') {
        await update(item.id, (now) => {
          const { saved } = done
          // The date only when Undo puts one back: another phone may have typed one.
          const sameDate = done.undo.expiresOn === undefined || (now.expiresOn === saved.expiresOn && now.expiryEstimated === saved.expiryEstimated)
          const asSaved = sameAmount(now.quantity, saved.quantity) && now.openedOn === saved.openedOn && sameDate
          // Already as before: an earlier Undo was saved although no answer came.
          if (!asSaved && !hasPatch(now, done.undo)) throw new ChangedSince()
          return done.undo
        })
      } else await restore([item.id])
      setUndone(true)
      onUndone()
    } catch (e) {
      if (e instanceof ChangedSince) setChanged(true)
      else setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pointer-events-auto flex w-full max-w-[448px] flex-wrap items-center gap-x-1 rounded-card border border-border bg-card-raised py-1 pr-1 pl-4 shadow-lg">
      <p role="status" className="min-w-0 flex-1 text-sm">
        {error ?? t(changed ? 'inventory.finishedHalfChanged' : said[undone ? 1 : 0], { name: item.name })}
      </p>
      {!undone && !changed && (
        <Button ref={undoButton} variant="ghost" className="shrink-0 px-3 font-semibold" busy={busy} onClick={() => void undo()}>
          {t('clear.undo')}
        </Button>
      )}
      <button type="button" aria-label={t('inventory.finishedClose')} onClick={() => onClose(changed)} className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted">
        <CloseIcon width={20} height={20} />
      </button>
      {/* Finished: the moment one thinks of buying more (not of leftovers). */}
      {gone && !typing && done.as !== 'mistake' && item.category !== 'leftovers' && !undone && <BuyAgain name={item.name} />}
    </div>
  )
}

function BuyAgain({ name }: { name: string }) {
  const { t } = useTranslation()
  const shopping = useShopping()
  const [state, setState] = useState<'idle' | 'busy' | 'added' | 'failed'>('idle')
  const key = normalizeFoodName(name)
  const listed = shopping.items?.some((l) => !l.checked && normalizeFoodName(l.name) === key)
  if (listed || state === 'added') {
    return (
      <p role="status" className="w-full pb-2 text-sm text-muted">
        {t('item.onList')}
      </p>
    )
  }
  if (!shopping.canEdit || !shopping.items) return null
  return (
    <button
      type="button"
      disabled={state === 'busy'}
      onClick={() => {
        setState('busy')
        shopping.add([{ name }]).then(
          () => setState('added'),
          () => setState('failed'),
        )
      }}
      className="min-h-touch w-full text-left text-sm font-semibold text-accent disabled:opacity-50"
    >
      {t(state === 'failed' ? 'inventory.buyAgainFailed' : 'inventory.buyAgain')}
    </button>
  )
}
