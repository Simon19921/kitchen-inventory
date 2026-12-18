import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { AIErrorMessage } from '../components/AIErrorMessage'
import { FoodIcon } from '../components/FoodIcon'
import { Button } from '../components/ui'
import { aiLanguage } from '../lib/aiLanguage'
import { formatQuantity } from '../lib/inventory'
import { needsChoice, planText, type ChangeProblem, type ReviewChange } from '../lib/proposals'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type InventoryItem } from '../services/types'
import { useInventory } from '../state/inventory'
import { ApplyError, useApplyOperations } from '../state/applyOperations'
import { useMyHousehold } from '../state/household'

/** Type a change in English or French; the AI proposes it; nothing changes until Confirm. */
export function TextUpdatePage() {
  const { t, i18n } = useTranslation()
  const householdId = useMyHousehold().household.id
  const navigate = useNavigate()
  const routerLocation = useLocation()
  const { ai } = useServices()
  const { items: inventory, canEdit, allowed } = useInventory()
  const apply = useApplyOperations()
  const [text, setText] = useState((routerLocation.state as { text?: string } | null)?.text ?? '')
  const [changes, setChanges] = useState<ReviewChange[] | null>(null)
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ServiceError | null>(null)

  async function read(e?: FormEvent) {
    e?.preventDefault()
    if (!text.trim()) return
    setReading(true)
    setError(null)
    setChanges(null)
    try {
      const r = await ai.parseText(householdId, text.trim(), aiLanguage(i18n.resolvedLanguage))
      setChanges(r.changes.map((c, i) => ({ ...c, key: `c${i}`, include: !c.unmatched })))
    } catch (err) {
      setError(err instanceof ServiceError ? err : new ServiceError('unknown'))
    } finally {
      setReading(false)
    }
  }

  async function confirm() {
    if (!changes) return
    setSaving(true)
    setError(null)
    try {
      await apply(planText(changes, inventory ?? []).ops)
      navigate('/inventory', { replace: true })
    } catch (err) {
      // What was saved leaves the list, so trying again does not save it twice.
      if (err instanceof ApplyError) {
        setChanges(changes.filter((c) => !err.saved.includes(c.key)))
        setError(err.reason)
      } else setError(err instanceof ServiceError ? err : new ServiceError('unknown'))
      setSaving(false)
    }
  }

  const set = (key: string, patch: Partial<ReviewChange>) => setChanges((prev) => prev?.map((c) => (c.key === key ? { ...c, ...patch } : c)) ?? null)
  const { problems } = planText(changes ?? [], inventory ?? [])
  // Changes that cannot be saved are shown with their reason and left out of the count.
  const included = changes?.filter((c) => c.include && !problems.has(c.key)) ?? []
  const open = changes?.filter(needsChoice).length ?? 0
  const examples = [t('textUpdate.example1'), t('textUpdate.example2'), t('textUpdate.example3')]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('textUpdate.title')} back />

      {!canEdit && (
        <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t(allowed ? 'scan.offline' : 'roles.recipesOnly')}
        </p>
      )}

      <form onSubmit={(e) => void read(e)} className="flex flex-col gap-3">
        <label htmlFor="change-text" className="font-medium">
          {t('textUpdate.label')}
        </label>
        <textarea
          id="change-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder={examples[0]}
          className="rounded-card border border-border bg-card-raised p-4 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <div className="flex flex-wrap gap-2" aria-label={t('textUpdate.examples')}>
          {examples.map((ex) => (
            <button key={ex} type="button" onClick={() => setText(ex)} className="min-h-touch rounded-pill bg-card px-4 text-sm text-muted">
              {ex}
            </button>
          ))}
        </div>
        <Button type="submit" busy={reading} disabled={!text.trim() || !canEdit}>
          {t('textUpdate.read')}
        </Button>
      </form>

      {error && <AIErrorMessage error={error} />}

      {changes && (
        <section className="flex flex-col gap-3" aria-label={t('textUpdate.proposed')}>
          <h2 className="text-lg font-bold">{t('textUpdate.proposed')}</h2>
          {changes.length === 0 ? (
            <p className="rounded-card bg-card p-4 text-muted">{t('textUpdate.nothing')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {changes.map((c) => (
                <ChangeRow key={c.key} change={c} problem={problems.get(c.key)} inventory={inventory ?? []} onChange={(p) => set(c.key, p)} />
              ))}
            </ul>
          )}
          {open > 0 && (
            <p role="status" className="text-sm text-warn">
              {t('review.answerFirst', { count: open })}
            </p>
          )}
          {changes.length > 0 && (
            <Button busy={saving} disabled={!canEdit || open > 0 || included.length === 0} onClick={() => void confirm()}>
              {t('textUpdate.confirm', { count: included.length })}
            </Button>
          )}
        </section>
      )}
    </div>
  )
}

function ChangeRow({
  change: c,
  problem,
  inventory,
  onChange,
}: {
  change: ReviewChange
  /** Set when the change cannot be saved: the row says why and is left out. */
  problem?: ChangeProblem
  inventory: InventoryItem[]
  onChange: (p: Partial<ReviewChange>) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const target = c.itemId ? inventory.find((i) => i.id === c.itemId) : undefined
  const name = target?.name ?? c.name
  const qty = formatQuantity(c, locale)
  const place = c.location ? t(`location.${c.location}`) : ''
  const describe = {
    add: target ? t('textUpdate.addMore', { name, qty: qty || '+' }) : t('textUpdate.add', { name, qty, place: place || t('location.fridge') }),
    remove: t('textUpdate.remove', { name }),
    move: t('textUpdate.move', { name, place }),
    update: t('textUpdate.update', { name, qty: qty || '—' }),
  }[c.action]
  const labelId = `chg-${c.key}`
  const choosing = !c.itemId && c.candidateIds.length > 1 && c.action !== 'add'

  return (
    <li className={`flex flex-col gap-3 rounded-card bg-card p-3 ${needsChoice(c) ? 'border border-warn' : ''}`}>
      <div className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={c.include && !problem}
          disabled={c.unmatched || !!problem}
          onChange={(e) => onChange({ include: e.target.checked })}
          aria-labelledby={labelId}
          className="size-6 shrink-0 accent-[var(--color-accent)]"
        />
        <span className={c.include && !problem ? '' : 'opacity-50'}>
          <FoodIcon category={target?.category ?? c.category} size={28} />
        </span>
        <p id={labelId} className={`min-w-0 flex-1 ${c.include && !problem ? '' : 'text-muted line-through'}`}>
          {describe}
        </p>
      </div>
      {problem && <p className="text-sm text-warn">{t(`textUpdate.problem.${problem}`)}</p>}
      {c.question && (choosing || c.unmatched || !c.itemId) && <p className="text-sm text-warn">{c.question}</p>}
      {choosing && (
        <div role="radiogroup" aria-label={c.question ?? name} className="flex flex-col gap-2">
          {c.candidateIds.map((id) => {
            const it = inventory.find((i) => i.id === id)
            if (!it) return null
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={c.itemId === id}
                onClick={() => onChange({ itemId: id, include: true })}
                className="min-h-touch rounded-pill bg-card-raised px-4 text-left"
              >
                {it.name} · {t(`location.${it.location}`)}
                {formatQuantity(it, locale) ? ` · ${formatQuantity(it, locale)}` : ''}
              </button>
            )
          })}
        </div>
      )}
    </li>
  )
}
