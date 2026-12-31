import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Segmented, TextField } from './ui'
import { parseQuantity, unitFromText, unitText } from '../lib/inventory'
import type { Correction, Row } from '../lib/moneySaved'
import { parsePrice } from '../lib/prices'
import { ServiceError, type RemovedAs } from '../services/types'

/**
 * Corrects a food in the list behind the money amounts after a mistake (owner request 2026-12-31):
 * used up or thrown out (only for those who may change the inventory), the amount, and what it
 * was worth. The page saves it: the reason in the database while the food is kept there, the
 * rest on this phone, like the prices.
 */
export function CorrectFood({
  row,
  canChangeReason,
  oldFood,
  onSave,
  onCancel,
}: {
  row: Row
  canChangeReason: boolean
  /** Removed too long ago for the database to keep it: the reason changes on this phone only. */
  oldFood: boolean
  onSave: (c: Correction) => Promise<void>
  onCancel: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage === 'fr-CA' ? 'fr-CA' : 'en-CA'
  const number = (n: number, digits: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits === 2 ? 2 : 0, useGrouping: false }).format(n)
  const [as, setAs] = useState<RemovedAs>(row.as)
  const [quantity, setQuantity] = useState(row.quantity === null || row.quantity === undefined ? '' : number(row.quantity, 3))
  const [unit, setUnit] = useState(unitText(row.unit ?? null, locale))
  const typed = row.fix?.value
  const [price, setPrice] = useState(typed === undefined ? '' : number(typed, 2))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ field: 'quantity' | 'price' | 'save'; text: string } | null>(null)
  const id = `fix-${row.id}`
  // The estimate the empty price stands for, when there is one.
  const estimate = typed === undefined && row.value !== null ? new Intl.NumberFormat(locale, { style: 'currency', currency: 'CAD' }).format(row.value) : null

  async function save() {
    const q = parseQuantity(quantity, unit, locale)
    // Only a quantity changed is checked: one saved as 0 doesn't stop the other corrections.
    if (q !== (row.quantity ?? null) && q !== null && !(q > 0)) return setError({ field: 'quantity', text: t('money.fix.badQuantity') })
    const value = price.trim() === '' ? null : parsePrice(price)
    if (price.trim() !== '' && value === null) return setError({ field: 'price', text: t('money.fix.badPrice') })
    const u = unitFromText(unit, row.unit ?? null, locale)
    const c: Correction = {}
    if (as !== row.as) c.as = as
    if (q !== (row.quantity ?? null) || u !== (row.unit ?? null)) c.amount = { quantity: q, unit: u }
    if (value !== null ? value !== typed : typed !== undefined) c.value = value
    setError(null)
    if (Object.keys(c).length === 0) return onCancel()
    setBusy(true)
    try {
      await onSave(c)
    } catch (e) {
      setError({ field: 'save', text: t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`) })
      setBusy(false)
    }
  }

  return (
    <form
      aria-label={t('money.fix.title', { name: row.name ?? t('money.unnamed') })}
      className="flex flex-col gap-3 border-t border-border pt-3"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      {canChangeReason && (
        <>
          <Segmented
            label={t('money.fix.reason')}
            value={as}
            onChange={setAs}
            options={(['used', 'thrown'] as const).map((v) => ({ value: v, label: t(`money.fix.${v}`) }))}
          />
          {oldFood && as !== row.as && <p className="text-sm text-muted">{t('money.fix.phoneOnly')}</p>}
        </>
      )}
      <div className="flex flex-wrap gap-3">
        <div className="min-w-28 flex-1">
          <TextField
            id={`${id}-quantity`}
            label={t('money.fix.quantity')}
            inputMode="decimal"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            error={error?.field === 'quantity' ? error.text : undefined}
            className="w-full"
          />
        </div>
        <div className="min-w-28 flex-1">
          <TextField id={`${id}-unit`} label={t('money.fix.unit')} value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full" />
        </div>
      </div>
      <TextField
        id={`${id}-price`}
        label={t('money.fix.price')}
        inputMode="decimal"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        hint={estimate ? t('money.fix.priceEstimate', { price: estimate }) : t('money.fix.priceEmpty')}
        error={error?.field === 'price' ? error.text : undefined}
      />
      {error?.field === 'save' && (
        <p role="alert" className="text-sm text-warn">
          {error.text}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="flex-auto" busy={busy}>
          {t('common.save')}
        </Button>
        <Button type="button" variant="ghost" className="flex-auto" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}
