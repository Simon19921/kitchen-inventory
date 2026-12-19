import { useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './ui'
import { aiLanguage } from '../lib/aiLanguage'
import { formatQuantity } from '../lib/inventory'
import { normalizeFoodName } from '../lib/shelfLife'
import { useServices } from '../services/ServicesContext'
import type { ItemSuggestion, ItemToCheck } from '../services/types'
import { useMyHousehold } from '../state/household'

export type RenameCheckState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'failed' }
  | { kind: 'found'; name: string; suggestion: ItemSuggestion }
  | { kind: 'applied' }

/**
 * Rename check (owner request 2026-12-19: "when modifying a name of something, it should do a
 * quick analyze to see if the quantity still makes sense and it should check if it needs to
 * adjust the category"). Once per new name, when the name field is left (and at Save in the item
 * form); the AI only suggests, the person chooses. `firstName`: the name before the change (no
 * check until it changes; undefined: never). One typed request; nothing runs offline.
 */
export function useRenameCheck(firstName: string | undefined, enabled: boolean) {
  const { ai } = useServices()
  const householdId = useMyHousehold().household.id
  const { i18n } = useTranslation()
  const [state, setState] = useState<RenameCheckState>({ kind: 'idle' })
  /** The last name checked (at first the saved one: no check until it changes). */
  const last = useRef(firstName ?? '')
  const pending = useRef<Promise<ItemSuggestion | null> | null>(null)

  /** Checks the form's values if the name changed since the last check; otherwise gives the
   *  running or last check's answer (null once the person answered it). */
  function check(form: ItemToCheck): Promise<ItemSuggestion | null> {
    const name = form.name.trim()
    const same = normalizeFoodName(name) === normalizeFoodName(last.current)
    if (firstName === undefined || !enabled || same || name.length < 2 || !navigator.onLine) return pending.current ?? Promise.resolve(null)
    last.current = name
    setState({ kind: 'checking' })
    const p = ai
      .checkItem(householdId, { ...form, name, previousName: firstName }, aiLanguage(i18n.resolvedLanguage))
      .then(
        (r) => {
          if (last.current !== name) return null
          setState(r.suggestion ? { kind: 'found', name, suggestion: r.suggestion } : { kind: 'idle' })
          return r.suggestion
        },
        () => {
          // Busy, over the daily limit or offline: saving still works; the person is told.
          if (last.current === name) setState({ kind: 'failed' })
          return null
        },
      )
    pending.current = p
    return p
  }

  /** The person answered the suggestion (used it or kept theirs). */
  function answer(applied: boolean) {
    pending.current = null
    setState(applied ? { kind: 'applied' } : { kind: 'idle' })
  }

  return { state, check, answer }
}

export function RenameSuggestion({
  state,
  onApply,
  onKeep,
  headingRef,
}: {
  state: RenameCheckState
  onApply: (s: ItemSuggestion) => void
  onKeep: () => void
  headingRef: RefObject<HTMLParagraphElement | null>
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  if (state.kind === 'idle') return null
  if (state.kind !== 'found') {
    return (
      <p role="status" className="text-sm text-muted">
        {t(`item.check.${state.kind}`)}
      </p>
    )
  }
  const s = state.suggestion
  return (
    <div role="status" className="flex flex-col gap-2 rounded-card border border-accent bg-card p-3">
      <p ref={headingRef} tabIndex={-1} className="font-medium focus:outline-none">
        {t('item.check.title', { name: state.name })}
      </p>
      <ul className="text-sm">
        {s.category && <li>{t('item.check.category', { value: t(`category.${s.category}`) })}</li>}
        {s.quantity !== undefined && <li>{t('item.check.amount', { value: formatQuantity({ quantity: s.quantity, unit: s.unit ?? null }, locale) })}</li>}
      </ul>
      {s.why && <p className="text-sm text-muted">{s.why}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => onApply(s)}>
          {t('item.check.apply')}
        </Button>
        <Button variant="ghost" onClick={onKeep}>
          {t('item.check.keep')}
        </Button>
      </div>
    </div>
  )
}
