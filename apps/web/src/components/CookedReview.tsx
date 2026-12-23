import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, SelectField, TextField } from './ui'
import { FoodIcon } from './FoodIcon'
import { clearCookTicks } from './CookingMode'
import { cookedOperations, planCooked, settle, typedLeft, type CookedChoice, type CookedRow } from '../lib/cooked'
import { formatQuantity, parseQuantity, unitLabel } from '../lib/inventory'
import { withInventory } from '../lib/recipes'
import { ServiceError, type Recipe } from '../services/types'
import { useInventory } from '../state/inventory'
import { ApplyError, useApplyOperations } from '../state/applyOperations'

/** Typed text that is not an amount (empty is fine: the item is kept as it is). */
const badAmount = (text: string) => Number.isNaN(parseQuantity(text) ?? 0)
const amountText = (n: number | null, locale: string) =>
  n === null
    ? ''
    : new Intl.NumberFormat(locale, {
        maximumFractionDigits: 3,
        useGrouping: false,
      }).format(n)

/** Food a dish has taken off already, for sure or maybe (`sent`: the amount it would then have). */
export type Taken = { id: string; sent?: number }

/**
 * "I made it": what is left of each ingredient the recipe took from the inventory, worked out
 * from the recipe's amounts and editable. 0 removes the item. Nothing is saved until Confirm
 * (Spec: deductions are approximate and editable). Tell the app (2026-12-21) leaves out the items
 * its own changes already cover (`exclude`) and lets the person add food the recipe didn't list.
 */
export function CookedReview({
  recipe,
  onDone,
  onCancel,
  onSaving,
  onTaken,
  exclude = [],
  allowAdd = false,
}: {
  recipe: Recipe
  onDone: (saved: number) => void
  onCancel: () => void
  /** Saving starts, or is over (well or not). */
  onSaving?: (on: boolean) => void
  /** What a failed save took off all the same; `sent`: no answer came, saved if that amount is there now. */
  onTaken?: (taken: Taken[]) => void
  exclude?: string[]
  allowAdd?: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { items: inventory, canEdit } = useInventory()
  const apply = useApplyOperations()
  // The plan is made once, when the panel opens: later changes on another phone don't reset what is typed.
  const [rows, setRows] = useState<(CookedChoice & CookedRow)[]>(() =>
    // Left out before planning, so their share is not carried on to another container.
    // Matched again with food past its date: cards leave it out, but it may be what was used.
    planCooked(withInventory(recipe, inventory ?? [], true), (inventory ?? []).filter((i) => !exclude.includes(i.id)))
      .map((r) => {
        const shown = r.left ?? r.item.quantity
        const text = amountText(shown, locale)
        return { ...r, include: true, leftText: text, shownText: text, shown }
      }),
  )
  const settled = settle(rows, inventory ?? [])
  if (settled !== rows) setRows(settled)
  // Food the recipe didn't list, to add by hand ("we also put an onion").
  const addable = allowAdd
    ? (inventory ?? []).filter((i) => !exclude.includes(i.id) && !rows.some((r) => r.item.id === i.id)).sort((a, b) => a.name.localeCompare(b.name, locale))
    : []
  function addRow(id: string) {
    const item = addable.find((i) => i.id === id)
    if (!item) return
    const text = amountText(item.quantity, locale)
    setRows((prev) => [...prev, { item, uses: [], left: null, include: true, leftText: text, shownText: text, shown: item.quantity }])
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (id: string, patch: Partial<CookedChoice>) => setRows((prev) => prev.map((r) => (r.item.id === id ? { ...r, ...patch } : r)))

  async function confirm() {
    setBusy(true)
    onSaving?.(true)
    setError(null)
    const ops = cookedOperations(rows, inventory ?? [])
    try {
      await apply(ops)
      clearCookTicks(recipe.title)
      onDone(ops.length)
    } catch (e) {
      // What was saved leaves the list, so trying again does not take it off twice. What got no answer
      // is remembered: it may have been saved.
      const unsure = e instanceof ApplyError && e.reason.unsure ? e.failed : null
      const sent = new Map(ops.flatMap((op) => (op === unsure && op.kind === 'update' && op.patch.quantity != null ? [[op.id, op.patch.quantity] as const] : [])))
      const saved = e instanceof ApplyError ? e.saved : []
      onTaken?.([...saved.map((id) => ({ id })), ...[...sent].map(([id, amount]) => ({ id, sent: amount }))])
      // From the rows as they were sent: the boxes may have changed since.
      const tries = new Map(rows.flatMap((r) => (sent.has(r.item.id) ? [[r.item.id, { left: typedLeft(r)!, sent: sent.get(r.item.id)! }] as const] : [])))
      setRows((prev) =>
        prev
          .filter((r) => !saved.includes(r.item.id))
          .map((r) => (tries.has(r.item.id) ? { ...r, tried: [...(r.tried ?? []), tries.get(r.item.id)!] } : r)),
      )
      const code = e instanceof ApplyError ? e.reason.code : e instanceof ServiceError ? e.code : 'unknown'
      setError(t(`errors.${code}`))
      setBusy(false)
    } finally {
      onSaving?.(false)
    }
  }

  const titleId = `cooked-${recipe.title.replace(/\W+/g, '-')}`
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-card bg-card-raised p-3">
      <h4 id={titleId} className="font-semibold">
        {t('cooked.title')}
      </h4>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{t('cooked.nothing')}</p>
      ) : (
        <>
          <p className="text-sm text-muted">{t('cooked.intro')}</p>
          <ul className="flex flex-col gap-3">
            {rows.map((r) => {
              const id = `left-${titleId}-${r.item.id}`
              return (
                <li key={r.item.id} className="flex flex-col gap-2 border-t border-border pt-3 first:border-t-0 first:pt-0">
                  <label className="flex min-h-touch items-center gap-3">
                    <input
                      type="checkbox"
                      checked={r.include}
                      onChange={(e) => set(r.item.id, { include: e.target.checked })}
                      className="size-6 shrink-0 accent-[var(--color-accent)]"
                    />
                    <FoodIcon category={r.item.category} name={r.item.name} canonicalName={r.item.canonicalName} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className={`block font-medium wrap-anywhere ${r.include ? '' : 'text-muted line-through'}`}>{r.item.name}</span>
                      <span className="block text-sm text-muted">
                        {t(`location.${r.item.location}`)}
                        {' · '}
                        {r.uses.length === 0
                          ? r.item.quantity === null
                            ? t('cooked.addedByYou')
                            : t('cooked.hadOnly', { qty: formatQuantity(r.item, locale) })
                          : r.item.quantity === null
                            ? t('cooked.uses', { uses: r.uses.join(' + ') })
                            : t('cooked.had', { qty: formatQuantity(r.item, locale), uses: r.uses.join(' + ') })}
                      </span>
                    </span>
                  </label>
                  {r.include && (
                    <div className="flex flex-col gap-1">
                      {/* The note goes under the row, so the button stays level with the box. */}
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="min-w-0 flex-[1_1_6rem]">
                          <TextField
                            id={id}
                            label={r.item.unit ? t('cooked.leftIn', { unit: unitLabel(r.item.unit, r.item.quantity, locale) }) : t('cooked.left')}
                            value={r.leftText}
                            inputMode="decimal"
                            aria-invalid={badAmount(r.leftText) || undefined}
                            aria-describedby={badAmount(r.leftText) || r.left === null ? `${id}-note` : undefined}
                            onChange={(e) => set(r.item.id, { leftText: e.target.value })}
                            // Never under the buttons that stay at the bottom.
                            onFocus={(e) => e.target.scrollIntoView?.({ block: 'nearest' })}
                            className="w-full scroll-mb-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+5rem)]"
                          />
                        </div>
                        <Button
                          variant="secondary"
                          className="shrink-0 px-4"
                          onClick={() => set(r.item.id, { leftText: '0' })}
                          aria-label={t('cooked.allUsedLabel', { name: r.item.name })}
                        >
                          {t('cooked.allUsed')}
                        </Button>
                      </div>
                      {badAmount(r.leftText) ? (
                        <p id={`${id}-note`} role="alert" className="text-sm text-warn">
                          {t('cooked.badAmount')}
                        </p>
                      ) : r.left === null ? (
                        <p id={`${id}-note`} className="text-sm text-muted">
                          {t('cooked.unknown')}
                        </p>
                      ) : null}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
      {addable.length > 0 && (
        <SelectField
          id={`${titleId}-add`}
          label={t('cooked.alsoUsed')}
          value=""
          onChange={(e) => addRow(e.target.value)}
          options={[{ value: '', label: t('cooked.alsoUsedPick') }, ...addable.map((i) => ({ value: i.id, label: `${i.name} · ${t(`location.${i.location}`)}` }))]}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
      {/* Stays above the bottom bar while a long list is scrolled; Cancel waits at the end. */}
      <div className="sticky bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom))] z-[5] -mx-3 -my-2 flex flex-col rounded-card bg-card-raised px-3 py-2">
        <Button busy={busy} disabled={!canEdit || rows.some((r) => r.include && badAmount(r.leftText))} onClick={() => void confirm()} className="px-3!">
          {t(rows.length === 0 ? 'cooked.confirmNothing' : 'cooked.confirm')}
        </Button>
      </div>
      <Button variant="ghost" disabled={busy} onClick={onCancel}>
        {t('common.cancel')}
      </Button>
    </section>
  )
}
