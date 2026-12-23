import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { HouseholdSwitcher } from '../components/HouseholdSwitcher'
import { FoodIcon } from '../components/FoodIcon'
import { ChatIcon, ChevronRightIcon, ListIcon, SearchIcon } from '../components/icons'
import { Button, Segmented, Spinner, TextField } from '../components/ui'
import { badLeft, eatenOperations, eatenOrder, markEatSeen, type EatenChoice } from '../lib/eaten'
import { formatQuantity, unitLabel } from '../lib/inventory'
import { ServiceError } from '../services/types'
import { ApplyError, useApplyOperations } from '../state/applyOperations'
import { useInventory } from '../state/inventory'

const answerRow = 'flex min-h-touch w-full items-center gap-3 rounded-card bg-card px-4 py-3 text-left active:bg-card-raised'

/**
 * "Anything to update?", opened from the evening reminder or the Home line (owner request
 * 2026-12-19): type what was eaten, pick it from the inventory, or nothing to update.
 */
export function EatenPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { canEdit, allowed } = useInventory()
  const [mode, setMode] = useState<'ask' | 'pick'>('ask')
  const [saved, setSaved] = useState<number | null>(null)

  // Opening the screen answers today's Home line.
  useEffect(() => markEatSeen(), [])

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('eaten.title')} backTo="/" />
      {!canEdit && (
        <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t(allowed ? 'scan.offline' : 'roles.recipesOnly')}
        </p>
      )}
      {saved !== null ? (
        <div className="flex flex-col gap-3">
          <p role="status" className="font-medium">
            {saved > 0 ? t('cooked.saved', { count: saved }) : t('cooked.savedNothing')}
          </p>
          <Link to="/" replace className="flex min-h-touch items-center justify-center rounded-pill bg-accent px-5 font-semibold text-on-accent">
            {t('eaten.home')}
          </Link>
        </div>
      ) : mode === 'ask' ? (
        <>
          <p className="text-muted">{t('eaten.intro')}</p>
          {/* In several households: choose whose food to update first (nothing shows with one). */}
          <HouseholdSwitcher />
          <ul className="flex flex-col gap-2">
            <li>
              <Link to="/inventory/update" className={answerRow}>
                <ChatIcon className="shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t('eaten.type')}</span>
                  <span className="block text-sm text-muted">{t('eaten.typeHint')}</span>
                </span>
                <ChevronRightIcon className="shrink-0 text-muted" />
              </Link>
            </li>
            <li>
              <button type="button" className={answerRow} onClick={() => setMode('pick')}>
                <ListIcon className="shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t('eaten.pick')}</span>
                  <span className="block text-sm text-muted">{t('eaten.pickHint')}</span>
                </span>
                <ChevronRightIcon className="shrink-0 text-muted" />
              </button>
            </li>
          </ul>
          <Button variant="secondary" onClick={() => navigate('/', { replace: true })}>
            {t('eaten.nothing')}
          </Button>
        </>
      ) : (
        <PickEaten onSaved={setSaved} onBack={() => setMode('ask')} />
      )}
    </div>
  )
}

type Pick = { all: boolean; leftText: string }

/** The inventory to tick (leftovers and the fridge first); nothing changes before "Update the inventory". */
function PickEaten({ onSaved, onBack }: { onSaved: (count: number) => void; onBack: () => void }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const { items, canEdit } = useInventory()
  const apply = useApplyOperations()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Map<string, Pick>>(() => new Map())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const shown = useMemo(() => eatenOrder(items ?? [], query, locale), [items, query, locale])

  const set = (id: string, pick: Pick | null) =>
    setPicked((prev) => {
      const next = new Map(prev)
      if (pick) next.set(id, pick)
      else next.delete(id)
      return next
    })

  const choices: EatenChoice[] = (items ?? []).flatMap((item) => {
    const p = picked.get(item.id)
    return p ? [{ item, ...p }] : []
  })
  const bad = choices.some((c) => !c.all && badLeft(c.leftText))

  async function save() {
    setBusy(true)
    setError(null)
    const ops = eatenOperations(choices, items ?? [])
    try {
      await apply(ops)
      onSaved(ops.length)
    } catch (e) {
      // What was saved leaves the picks, so trying again does not take it off twice.
      if (e instanceof ApplyError) setPicked((prev) => new Map([...prev].filter(([id]) => !e.saved.includes(id))))
      const code = e instanceof ApplyError ? e.reason.code : e instanceof ServiceError ? e.code : 'unknown'
      setError(t(`errors.${code}`))
      setBusy(false)
    }
  }

  if (items === null) return <Spinner className="size-8 self-center text-accent" />
  return (
    <section aria-labelledby="eaten-pick-title" className="flex flex-col gap-3">
      <h2 id="eaten-pick-title" className="text-lg font-bold">
        {t('eaten.pickTitle')}
      </h2>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" width={20} height={20} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('eaten.search')}
          aria-label={t('eaten.search')}
          className="min-h-touch w-full rounded-pill border border-border bg-card pr-4 pl-11 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
        />
      </div>
      {shown.length === 0 ? (
        <p className="text-muted">{t(query.trim() ? 'eaten.noMatch' : 'eaten.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((item) => {
            const p = picked.get(item.id)
            const fieldId = `eaten-left-${item.id}`
            return (
              <li key={item.id} className="flex flex-col gap-2 rounded-card bg-card px-3 py-2">
                <label className="flex min-h-touch items-center gap-3">
                  <input
                    type="checkbox"
                    checked={Boolean(p)}
                    disabled={!canEdit}
                    onChange={(e) => set(item.id, e.target.checked ? { all: true, leftText: '' } : null)}
                    className="size-6 shrink-0 accent-[var(--color-accent)]"
                  />
                  <FoodIcon category={item.category} name={item.name} canonicalName={item.canonicalName} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium wrap-anywhere">{item.name}</span>
                    <span className="block text-sm text-muted">
                      {[t(`location.${item.location}`), item.quantity !== null ? formatQuantity(item, locale) : null].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </label>
                {p && (
                  <div className="flex flex-col gap-2 pb-1">
                    <Segmented
                      label={t('eaten.howMuch', { name: item.name })}
                      value={p.all ? 'all' : 'some'}
                      options={[
                        { value: 'all', label: t('eaten.all') },
                        { value: 'some', label: t('eaten.some') },
                      ]}
                      onChange={(v) => set(item.id, { ...p, all: v === 'all' })}
                    />
                    {!p.all && (
                      <>
                        <TextField
                          id={fieldId}
                          label={item.unit ? t('cooked.leftIn', { unit: unitLabel(item.unit, item.quantity, locale) }) : t('cooked.left')}
                          value={p.leftText}
                          inputMode="decimal"
                          aria-invalid={badLeft(p.leftText) || undefined}
                          aria-describedby={badLeft(p.leftText) ? `${fieldId}-note` : undefined}
                          onChange={(e) => set(item.id, { ...p, leftText: e.target.value })}
                        />
                        {badLeft(p.leftText) && (
                          <p id={`${fieldId}-note`} role="alert" className="text-sm text-warn">
                            {t('cooked.badAmount')}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
      <Button busy={busy} disabled={!canEdit || choices.length === 0 || bad} onClick={() => void save()}>
        {t('cooked.confirm')}
      </Button>
      <Button variant="ghost" disabled={busy} onClick={onBack}>
        {t('pages.back')}
      </Button>
    </section>
  )
}
