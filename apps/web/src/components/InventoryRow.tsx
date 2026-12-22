import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ExpiryLabel } from './ExpiryLabel'
import { FoodIcon } from './FoodIcon'
import { CloseIcon, TrashIcon } from './icons'
import { Button } from './ui'
import { formatQuantity } from '../lib/inventory'
import { ServiceError, type InventoryItem, type RemovedAs } from '../services/types'
import { useInventory } from '../state/inventory'

/**
 * One food in the inventory list, on two lines. The row opens the item; the button at its end
 * finishes it without opening it (used it all or threw it out, counted for the month).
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
  onFinished: (as: RemovedAs) => void
}) {
  const { t, i18n } = useTranslation()
  const { remove } = useInventory()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState<RemovedAs | null>(null)
  const [error, setError] = useState<string | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (asking) first.current?.focus()
  }, [asking])

  async function finish(as: RemovedAs) {
    setBusy(as)
    setError(null)
    try {
      await remove(item.id, as)
      onFinished(as)
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
      setBusy(null)
    }
  }

  const details = [formatQuantity(item, i18n.resolvedLanguage ?? 'en'), showPlace ? t(`location.${item.location}`) : ''].filter(Boolean)

  return (
    <li className="flex flex-col gap-2">
      <div className="flex items-center rounded-card bg-card pr-1">
        <Link to={`/inventory/${item.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-card p-2 active:bg-card-raised">
          <FoodIcon category={item.category} name={item.name} canonicalName={item.canonicalName} size={32} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{item.name}</span>
            <span className="block text-sm">
              <ExpiryLabel expiresOn={item.expiresOn} />
              {details.map((d) => (
                <span key={d} className="text-muted">
                  {' · '}
                  <span className="whitespace-nowrap">{d}</span>
                </span>
              ))}
            </span>
          </span>
        </Link>
        {canEdit && (
          <button
            ref={opener}
            type="button"
            aria-label={t('inventory.finishLabel', { name: item.name })}
            aria-expanded={asking}
            onClick={() => setAsking(!asking)}
            className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted"
          >
            <TrashIcon width={20} height={20} />
          </button>
        )}
      </div>
      {asking && canEdit && (
        <div role="group" aria-label={t('inventory.finishLabel', { name: item.name })} className="flex flex-wrap gap-2">
          <Button ref={first} variant="secondary" className="flex-auto px-3 whitespace-nowrap" busy={busy === 'used'} disabled={busy !== null} onClick={() => void finish('used')}>
            {t('item.usedUp')}
          </Button>
          <Button
            variant="secondary"
            className="flex-auto border-warn px-3 whitespace-nowrap text-warn"
            busy={busy === 'thrown'}
            disabled={busy !== null}
            onClick={() => void finish('thrown')}
          >
            {t('item.thrownOut')}
          </Button>
          <Button
            variant="ghost"
            className="flex-auto px-3"
            disabled={busy !== null}
            onClick={() => {
              setAsking(false)
              setError(null)
              opener.current?.focus()
            }}
          >
            {t('common.cancel')}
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

/** After a food is finished from its row: says so, with Undo (which also takes it off the month's count). */
export function FinishedBar({ item, as, onClose }: { item: InventoryItem; as: RemovedAs; onClose: () => void }) {
  const { t } = useTranslation()
  const { restore } = useInventory()
  const [busy, setBusy] = useState(false)
  const [undone, setUndone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const undoButton = useRef<HTMLButtonElement>(null)
  // The row (and the focus in it) is gone: the focus comes here.
  useEffect(() => {
    undoButton.current?.focus({ preventScroll: true })
  }, [])

  async function undo() {
    setBusy(true)
    setError(null)
    try {
      await restore([item.id])
      setUndone(true)
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pointer-events-auto flex w-full max-w-[448px] items-center gap-1 rounded-card border border-border bg-card-raised py-1 pr-1 pl-4 shadow-lg">
      <p role="status" className="min-w-0 flex-1 text-sm">
        {error ?? t(undone ? 'inventory.finishedUndone' : as === 'used' ? 'inventory.finishedUsed' : 'inventory.finishedThrown', { name: item.name })}
      </p>
      {!undone && (
        <Button ref={undoButton} variant="ghost" className="shrink-0 px-3 font-semibold" busy={busy} onClick={() => void undo()}>
          {t('clear.undo')}
        </Button>
      )}
      <button type="button" aria-label={t('inventory.finishedClose')} onClick={onClose} className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted">
        <CloseIcon width={20} height={20} />
      </button>
    </div>
  )
}
