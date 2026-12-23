import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExpiryLabel } from './ExpiryLabel'
import { CloseIcon } from './icons'
import { Button } from './ui'
import { formatQuantity } from '../lib/inventory'
import { ServiceError, type InventoryItem, type RemovedAs, type ServiceErrorCode } from '../services/types'
import { useInventory } from '../state/inventory'

/** Removals sent at the same time: a week away can leave many foods. */
const AT_ONCE = 5

/** What was cleared and can still be undone, by what was said about it. */
type Done = Record<RemovedAs, string[]>

const codeOf = (e: unknown): ServiceErrorCode => (e instanceof ServiceError ? e.code : 'unknown')

/**
 * Clears what is past its date in one pass (owner, 2026-12-23): tick what is gone, then "Used it all"
 * or "Threw it out" once. Nothing is ticked at the start: a person chooses. `foods` are the past foods
 * shown now; `offered` is false outside Expires soon. It stays mounted there, so Undo stays too.
 */
export function ClearPast({ foods, offered }: { foods: InventoryItem[]; offered: boolean }) {
  const { t, i18n } = useTranslation()
  const { canEdit, allowed, remove, restore, refresh } = useInventory()
  const [open, setOpen] = useState(false)
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState<RemovedAs | 'undo' | null>(null)
  const [error, setError] = useState<ServiceErrorCode | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  /** How many foods the last Undo brought back. */
  const [back, setBack] = useState<number | null>(null)
  const [undoError, setUndoError] = useState<ServiceErrorCode | null>(null)
  // Set at once, so a second tap before the screen is redrawn does nothing.
  const working = useRef(false)
  const opener = useRef<HTMLButtonElement>(null)
  const firstBox = useRef<HTMLInputElement>(null)
  const undoButton = useRef<HTMLButtonElement>(null)
  const status = useRef<HTMLDivElement>(null)
  /** Where the focus goes once that is on screen. */
  const focusNext = useRef<'card' | 'opener' | 'undo' | 'status' | null>(null)
  const id = useId()

  const removing = busy === 'used' || busy === 'thrown'
  // Nothing left to choose from, or the filter is off: the card closes.
  if (open && !removing && (!offered || !allowed || foods.length === 0)) {
    setOpen(false)
    setTicked(new Set())
    setError(null)
  }
  // A food that left the list (another phone, a new date, a search) loses its tick: it is never
  // removed unseen, and doesn't come back already ticked.
  const listed = foods.filter((f) => ticked.has(f.id))
  if (listed.length < ticked.size) {
    setTicked(new Set(listed.map((f) => f.id)))
    if (!removing && listed.length === 0) setError(null)
  }

  useEffect(() => {
    const to = focusNext.current
    if (!to) return
    const element = { card: firstBox, opener, undo: undoButton, status }[to].current
    if (!element || (element as HTMLButtonElement).disabled) return
    focusNext.current = null
    element.focus()
  })

  const cancel = () => {
    if (removing) return
    setOpen(false)
    setTicked(new Set())
    setError(null)
    focusNext.current = 'opener'
  }

  async function clear(as: RemovedAs) {
    if (working.current || listed.length === 0) return
    working.current = true
    setBusy(as)
    setError(null)
    setBack(null)
    const queue = listed.map((f) => f.id)
    const removed: string[] = []
    let failed: ServiceErrorCode | null = null
    let goneElsewhere = false
    await Promise.all(
      Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
        for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
          try {
            await remove(next, as)
            removed.push(next)
          } catch (e) {
            // Another phone removed it first: it is gone, which is what was wanted.
            if (codeOf(e) === 'item_gone') goneElsewhere = true
            else failed ??= codeOf(e)
          }
        }
      }),
    )
    if (goneElsewhere) void refresh()
    if (removed.length > 0) setDone((d) => ({ used: d?.used ?? [], thrown: d?.thrown ?? [], [as]: [...(d?.[as] ?? []), ...removed] }))
    setUndoError(null)
    setError(failed)
    if (failed) focusNext.current = 'card'
    else {
      setOpen(false)
      setTicked(new Set())
      focusNext.current = 'undo'
    }
    working.current = false
    setBusy(null)
  }

  async function undo() {
    if (working.current || !done) return
    working.current = true
    setBusy('undo')
    setUndoError(null)
    const ids = [...done.used, ...done.thrown]
    try {
      await restore(ids)
      setDone(null)
      setBack(ids.length)
      focusNext.current = 'status'
    } catch (e) {
      setUndoError(codeOf(e))
      focusNext.current = 'undo'
    }
    working.current = false
    setBusy(null)
  }

  const offer = offered && canEdit && !open && foods.length >= 2
  const card = open && offered && allowed
  if (!offer && !card && !done && back === null) return null
  const all = listed.length === foods.length

  return (
    <div className="flex flex-col gap-2">
      {(done || back !== null) && (
        <div className="flex flex-wrap items-center gap-x-1 rounded-card border border-border bg-card py-1 pr-1 pl-4">
          <div ref={status} role="status" tabIndex={-1} className="min-w-0 flex-1 text-sm">
            {done ? (
              (['thrown', 'used'] as const).map((as) => done[as].length > 0 && <p key={as}>{t(`clearPast.${as}`, { count: done[as].length })}</p>)
            ) : (
              <p>{t('clearPast.back', { count: back! })}</p>
            )}
          </div>
          {done && (
            <Button ref={undoButton} variant="ghost" className="shrink-0 px-3 font-semibold" busy={busy === 'undo'} disabled={busy !== null} onClick={() => void undo()}>
              {t('clear.undo')}
            </Button>
          )}
          <button
            type="button"
            aria-label={t('inventory.finishedClose')}
            disabled={busy === 'undo'}
            onClick={() => {
              setDone(null)
              setBack(null)
              setUndoError(null)
              focusNext.current = 'opener'
            }}
            className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted"
          >
            <CloseIcon width={20} height={20} />
          </button>
          {undoError && (
            <p role="alert" className="w-full pb-2 text-sm text-warn">
              {t(`errors.${undoError}`)}
            </p>
          )}
        </div>
      )}

      {offer && (
        <button
          ref={opener}
          type="button"
          onClick={() => {
            setOpen(true)
            focusNext.current = 'card'
          }}
          className="flex min-h-touch flex-wrap items-center justify-between gap-x-3 rounded-card border border-border bg-card px-4 py-2 text-left text-sm active:bg-card-raised"
        >
          <span className="text-warn">{t('clearPast.offer', { count: foods.length })}</span>{' '}
          <span className="font-semibold text-accent">{t('clearPast.start')}</span>
        </button>
      )}

      {card && (
        <div
          role="group"
          aria-labelledby={`${id}-title`}
          onKeyDown={(e) => {
            if (e.key === 'Escape') cancel()
          }}
          className="flex flex-col gap-2 rounded-card border border-border bg-card p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <h2 id={`${id}-title`} className="px-1 font-semibold">
              {t('clearPast.title')}
            </h2>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => setTicked(new Set(all ? [] : foods.map((f) => f.id)))}
              className="min-h-touch px-1 text-sm font-medium text-accent disabled:opacity-50"
            >
              {t(all ? 'clearPast.untickAll' : 'clearPast.tickAll')}
            </button>
          </div>
          <ul className="flex flex-col divide-y divide-border">
            {foods.map((food, index) => {
              const amount = formatQuantity(food, i18n.resolvedLanguage ?? 'en')
              return (
                <li key={food.id}>
                  <label className="flex min-h-touch items-center gap-3 px-1 py-2">
                    <input
                      ref={index === 0 ? firstBox : undefined}
                      type="checkbox"
                      checked={ticked.has(food.id)}
                      disabled={removing}
                      onChange={() => {
                        const next = new Set(ticked)
                        if (!next.delete(food.id)) next.add(food.id)
                        setTicked(next)
                        setError(null)
                      }}
                      className="size-6 shrink-0 accent-[var(--color-accent)]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold wrap-anywhere">{food.name}</span>
                      <span className="block text-sm">
                        {amount && <span className="text-muted">{amount} · </span>}
                        <span className="text-muted">{t(`location.${food.location}`)} · </span>
                        <ExpiryLabel expiresOn={food.expiresOn} />
                      </span>
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
          {error && (
            <p role="alert" className="px-1 text-sm text-warn">
              {t(`errors.${error}`)}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              className="flex-auto px-2! whitespace-nowrap"
              busy={busy === 'used'}
              disabled={busy !== null || !canEdit || listed.length === 0}
              onClick={() => void clear('used')}
            >
              {t('item.usedUp')}
            </Button>
            <Button
              variant="secondary"
              className="flex-auto border-warn px-2! whitespace-nowrap text-warn"
              busy={busy === 'thrown'}
              disabled={busy !== null || !canEdit || listed.length === 0}
              onClick={() => void clear('thrown')}
            >
              {t('item.thrownOut')}
            </Button>
          </div>
          <Button variant="ghost" disabled={removing} onClick={cancel}>
            {t('common.cancel')}
          </Button>
        </div>
      )}
    </div>
  )
}
