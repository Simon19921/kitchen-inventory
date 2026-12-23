import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { ChevronRightIcon, GripIcon } from '../components/icons'
import { Button } from '../components/ui'
import type { Aisle } from '../lib/aisles'
import { ServiceError } from '../services/types'
import { useAisleOrder } from '../state/aisles'
import { useShopping } from '../state/shopping'

/**
 * The aisles in the order of the household's store (owner request 2026-12-22): drag a row by its
 * handle, or use its arrows. Each move is saved at once, for the whole household.
 */
export function AislesPage() {
  const { t } = useTranslation()
  const { order, custom, save } = useAisleOrder()
  const { canEdit } = useShopping()
  const [error, setError] = useState<string | null>(null)
  const [moved, setMoved] = useState('')
  /** While a row is dragged: which one, and the order as it would be if dropped now. */
  const [drag, setDrag] = useState<{ aisle: Aisle; order: Aisle[] } | null>(null)
  const rows = useRef<HTMLOListElement>(null)
  const shown = drag?.order ?? order

  function store(next: Aisle[] | []) {
    setError(null)
    void save(next).catch((e) => setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`)))
  }

  function move(aisle: Aisle, to: number) {
    store(placed(order, aisle, to))
    setMoved(t('aisles.moved', { aisle: t(`aisle.${aisle}`), n: to + 1, total: order.length }))
  }

  // On the window: the dragged row itself moves in the page, which would end a capture on it.
  const dragging = drag !== null
  const drop = useRef(() => {})
  useEffect(() => {
    drop.current = () => {
      if (!drag) return
      setDrag(null)
      if (drag.order.join() !== order.join()) move(drag.aisle, drag.order.indexOf(drag.aisle))
    }
  })
  useEffect(() => {
    if (!dragging) return
    const onMove = (e: PointerEvent) => {
      const box = rows.current?.getBoundingClientRect()
      if (!box?.height) return
      setDrag((d) => {
        if (!d) return d
        const at = Math.floor(((e.clientY - box.top) / box.height) * d.order.length)
        return { ...d, order: placed(d.order, d.aisle, Math.min(Math.max(at, 0), d.order.length - 1)) }
      })
    }
    const onUp = () => drop.current()
    const onCancel = () => setDrag(null)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
  }, [dragging])

  const arrow = 'flex size-touch shrink-0 items-center justify-center text-accent disabled:text-muted disabled:opacity-40'
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('aisles.title')} back />
      <p className="text-sm text-muted">{t('aisles.intro')}</p>
      {!canEdit && (
        <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t('shopping.offline')}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
      {/* Rows all as tall as the tallest: dragging counts on it. */}
      <ol ref={rows} aria-label={t('aisles.title')} className="grid auto-rows-fr divide-y divide-border rounded-card bg-card pr-1">
        {shown.map((aisle, i) => {
          const name = t(`aisle.${aisle}`)
          return (
            <li key={aisle} className={`flex items-center select-none ${drag?.aisle === aisle ? 'rounded-card bg-card-raised' : ''}`}>
              <span
                aria-hidden="true"
                data-testid={`grip-${aisle}`}
                onPointerDown={(e) => {
                  if (canEdit && e.button === 0) setDrag({ aisle, order })
                }}
                className={`flex size-touch shrink-0 items-center justify-center text-muted ${canEdit ? 'cursor-grab touch-none' : 'opacity-40'}`}
              >
                <GripIcon width={20} height={20} />
              </span>
              <span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
              <button type="button" disabled={!canEdit || i === 0} aria-label={t('aisles.up', { aisle: name })} onClick={() => move(aisle, i - 1)} className={arrow}>
                <ChevronRightIcon width={20} height={20} className="-rotate-90" />
              </button>
              <button type="button" disabled={!canEdit || i === shown.length - 1} aria-label={t('aisles.down', { aisle: name })} onClick={() => move(aisle, i + 1)} className={arrow}>
                <ChevronRightIcon width={20} height={20} className="rotate-90" />
              </button>
            </li>
          )
        })}
      </ol>
      <p role="status" className="sr-only">
        {moved}
      </p>
      {custom && (
        <Button variant="ghost" disabled={!canEdit} onClick={() => store([])}>
          {t('aisles.reset')}
        </Button>
      )}
    </div>
  )
}

function placed(order: readonly Aisle[], aisle: Aisle, to: number): Aisle[] {
  const next = order.filter((a) => a !== aisle)
  next.splice(to, 0, aisle)
  return next
}
