import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type InventoryItem, type RegularItem, type RemovedAs } from '../services/types'
import { useMyHousehold } from '../state/household'
import { useShopping } from '../state/shopping'
import { useInventory } from '../state/inventory'
import { amountAtHome, atHome, notCounted, runningOut, type AtHome } from '../lib/atHome'
import { useExactFoods } from '../state/exactFoods'
import { HomeMatches } from './HomeMatches'
import { ExpiryLabel } from './ExpiryLabel'
import { datedOn } from '../lib/bestBefore'
import { normalizeFoodName } from '../lib/shelfLife'
import { AISLES, byAisle, pickedAisles, type Aisle } from '../lib/aisles'
import { Button, SelectField, TextField } from './ui'
import { Disclosure } from './Disclosure'
import { EditIcon } from './icons'
import { shoppingPictureUrl } from '../lib/foodPictures'

/**
 * Regulars (owner idea, 2026-12-18): the household's weekly basics (milk, bread, eggs), shared,
 * added to the shopping list in one tap; those already on it (not ticked) are skipped. Each has
 * its usual amount, and they are grouped by aisle like the list (owner request 2026-12-22).
 * The main button adds only what is running out, so what is still in the fridge isn't bought twice.
 */
export function Regulars({
  onChange,
  onFinished,
  order,
  orderLink = false,
}: {
  onChange?: (regulars: RegularItem[]) => void
  /** A food at home was said to be finished, from what is listed under a regular. */
  onFinished: (item: InventoryItem, as: RemovedAs) => void
  order: readonly Aisle[]
  orderLink?: boolean
}) {
  const { t } = useTranslation()
  const { shopping: service } = useServices()
  const { household } = useMyHousehold()
  const shopping = useShopping()
  const [regulars, setRegulars] = useState<RegularItem[] | null>(null)
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  /** The regular whose form is open, as it was then. */
  const [editing, setEditing] = useState<RegularItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const canEdit = shopping.canEdit
  // The list page suggests them while an item is typed.
  useEffect(() => {
    if (regulars) onChange?.(regulars)
  }, [regulars, onChange])
  // A load that ends after a change made here would bring back the old list: it is dropped.
  const changes = useRef(0)

  useEffect(() => {
    let live = true
    const load = () => {
      const at = changes.current
      service
        .regulars(household.id)
        .then((r) => {
          if (live && changes.current === at) setRegulars(r)
        })
        .catch(() => {})
    }
    load()
    // Back in front (the phone was on another app): catch up with the other phone.
    const catchUp = () => {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', catchUp)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', catchUp)
    }
  }, [service, household.id, canEdit])

  async function run(action: () => Promise<void>) {
    setError(null)
    setMessage(null)
    setBusy(true)
    try {
      await action()
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setBusy(false)
    }
  }

  const onList = new Set((shopping.items ?? []).filter((l) => !l.checked).map((l) => normalizeFoodName(l.name)))
  const missing = (regulars ?? []).filter((r) => !onList.has(normalizeFoodName(r.name)))

  // Until the inventory is loaded, nothing is known: every regular counts as needed.
  const inventory = useInventory().items
  const { names: exact } = useExactFoods()
  const home = new Map((regulars ?? []).map((r) => [r.id, inventory ? atHome(r.name, inventory, undefined, exact) : null]))
  const low = new Set((regulars ?? []).filter((r) => !inventory || runningOut(r, inventory, undefined, exact)).map((r) => r.id))
  const out = missing.filter((r) => low.has(r.id))

  function addToList(wanted: RegularItem[]) {
    void run(async () => {
      await shopping.add(wanted.map((r) => ({ name: r.name, quantity: r.quantity })))
      setMessage(t('regulars.added', { count: wanted.length }))
    })
  }

  function addRegular(e: FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    void run(async () => {
      const added = await service.addRegular(household.id, { name: n, quantity: quantity.trim() || null })
      changes.current++
      setRegulars((prev) => [...(prev ?? []), added])
      // The next one may be typed already when the answer comes: that stays.
      setName((now) => (now === name ? '' : now))
      setQuantity((now) => (now === quantity ? '' : now))
    })
  }

  /** The regular whose form just closed, and the one beside it, for when it was removed. */
  const closed = useRef<[string, string | undefined] | null>(null)
  function close(id: string) {
    const ids = [...document.querySelectorAll('[id^="regular-row-"]')].map((row) => row.id.slice('regular-row-'.length))
    closed.current = [id, ids[ids.indexOf(id) + 1] ?? ids[ids.indexOf(id) - 1]]
    // Another one may have been opened while this one was saving: that form stays.
    setEditing((now) => (now?.id === id ? null : now))
  }
  // The form is off the screen: the focus goes back on that regular, unless the person went elsewhere.
  useEffect(() => {
    if (editing !== null || !closed.current) return
    const [id, beside] = closed.current
    closed.current = null
    if (document.activeElement !== document.body) return
    const there = document.getElementById(`regular-${id}`) ?? document.getElementById(`regular-${beside}`)
    there?.focus()
  }, [editing])

  function change(id: string, patch: Partial<Omit<RegularItem, 'id'>>) {
    void run(async () => {
      const saved = await service.updateRegular(id, patch)
      changes.current++
      setRegulars((prev) => (prev ?? []).map((r) => (r.id === id ? saved : r)))
      close(id)
    })
  }

  function removeRegular(id: string) {
    void run(async () => {
      await service.removeRegular(id)
      changes.current++
      close(id)
      setRegulars((prev) => (prev ?? []).filter((r) => r.id !== id))
    })
  }

  // The open one stays in its place when the other phone renames it or picks another aisle:
  // moved to another aisle, its form would start over and lose what is typed.
  const placed = (regulars ?? []).map((r) => (r.id === editing?.id ? editing : r))

  return (
    <section aria-label={t('regulars.title')} className="flex flex-col gap-2 rounded-card bg-card px-4 py-2">
      {/* The regulars fold away; adding them to the list stays in view (owner request 2026-12-19). */}
      <Disclosure title={regulars?.length ? t('regulars.titleCount', { count: regulars.length }) : t('regulars.title')}>
          <p className="text-sm text-muted">{t('regulars.intro')}</p>
          {regulars === null ? (
            <p className="text-sm text-muted">{t('regulars.offline')}</p>
          ) : (
            <>
              {regulars.length > 0 && (
                <>
                  {missing.length === 0 && !message && <p className="text-sm">{t('regulars.allThere')}</p>}
                  {byAisle(placed, order, pickedAisles(placed)).map(({ aisle, list }) => (
                    <section key={aisle}>
                      <h3 id={`regulars-${aisle}`} className="text-sm font-semibold text-muted">
                        {t(`aisle.${aisle}`)}
                      </h3>
                      <ul className="divide-y divide-border" aria-labelledby={`regulars-${aisle}`}>
                        {list.map((p) => {
                          const r = regulars.find((now) => now.id === p.id) ?? p
                          const have = home.get(r.id)
                          const others = inventory ? notCounted(r.name, inventory, exact) : []
                          return (
                          <li
                            key={r.id}
                            id={`regular-row-${r.id}`}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape' && editing?.id === r.id && !busy) close(r.id)
                            }}
                          >
                            {editing?.id === r.id ? (
                              <EditRegular regular={r} busy={busy} disabled={!canEdit} onSave={(patch) => change(r.id, patch)} onRemove={() => removeRegular(r.id)} onCancel={() => close(r.id)} />
                            ) : (
                              <>
                                <button
                                  id={`regular-${r.id}`}
                                  type="button"
                                  disabled={!canEdit}
                                  aria-label={t('regulars.edit', { name: r.quantity ? `${r.name}, ${r.quantity}` : r.name })}
                                  aria-describedby={have || others.length ? `at-home-${r.id}` : undefined}
                                  onClick={() => {
                                    setError(null)
                                    setEditing(r)
                                  }}
                                  className="flex min-h-touch w-full items-center gap-2 text-left"
                                >
                                  <img src={shoppingPictureUrl(r.name)} alt="" width={24} height={24} draggable={false} loading="lazy" decoding="async" className="shrink-0" />
                                  <span className="min-w-0 flex-1 py-1 wrap-anywhere">
                                    {r.name}
                                    {r.quantity && <span className="text-muted"> · {r.quantity}</span>}
                                  </span>
                                  <EditIcon width={18} height={18} className="shrink-0 text-muted" />
                                </button>
                                <HomeMatches
                                  asked={r.name}
                                  counted={have?.items ?? []}
                                  others={others}
                                  line={have && <AtHomeLine have={have} low={low.has(r.id)} />}
                                  lineId={`at-home-${r.id}`}
                                  tone={have && low.has(r.id) ? 'text-warn [&_span]:text-warn' : 'text-muted'}
                                  // Under the name, past the picture.
                                  lineClass="w-full pl-8"
                                  onFinished={onFinished}
                                  fallback={() => document.getElementById(`regular-${r.id}`)?.focus()}
                                />
                              </>
                            )}
                          </li>
                          )
                        })}
                      </ul>
                    </section>
                  ))}
                  {orderLink && (
                    <Link to="/list/aisles" className="flex min-h-touch items-center self-start text-sm text-accent">
                      {t('aisles.link')}
                    </Link>
                  )}
                </>
              )}
              <form onSubmit={addRegular} className="flex flex-wrap items-end gap-2">
                <div className="min-w-[8rem] flex-1">
                  <TextField label={t('regulars.addLabel')} value={name} maxLength={120} autoComplete="off" onChange={(e) => setName(e.target.value)} disabled={!canEdit} className="w-full" />
                </div>
                <div className="w-20 shrink-0">
                  <TextField id="regular-amount" label={t('regulars.amount')} placeholder={t('shopping.quantityPlaceholder')} value={quantity} maxLength={40} autoComplete="off" onChange={(e) => setQuantity(e.target.value)} disabled={!canEdit} className="w-full px-3!" />
                </div>
                <Button type="submit" variant="secondary" className="ml-auto shrink-0 px-4! whitespace-nowrap" aria-label={t('regulars.add')} disabled={!canEdit || busy || !name.trim()}>
                  {t('regulars.addShort')}
                </Button>
              </form>
            </>
          )}
      </Disclosure>
      {inventory === null
        ? missing.length > 0 && (
            <Button disabled={!canEdit} busy={busy} onClick={() => addToList(missing)}>
              {t('regulars.addAll', { count: missing.length })}
            </Button>
          )
        : missing.length > 0 && (
            <>
              {out.length > 0 ? (
                <>
                  <p className="text-sm text-muted wrap-anywhere">{out.map((r) => r.name).join(', ')}</p>
                  <Button disabled={!canEdit} busy={busy} onClick={() => addToList(out)}>
                    {t('regulars.addOut', { count: out.length })}
                  </Button>
                </>
              ) : (
                // Those running out may be on the list already: then "all at home" wouldn't be true.
                !message && <p className="text-sm">{t(low.size === 0 ? 'regulars.allHome' : 'regulars.outOnList')}</p>
              )}
              {missing.length > out.length && (
                <Button variant="ghost" disabled={!canEdit || busy} onClick={() => addToList(missing)}>
                  {t('regulars.addEvery', { count: missing.length })}
                </Button>
              )}
            </>
          )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </section>
  )
}

/** What is at home of a regular. `low`: not enough, said in words before the color. */
function AtHomeLine({ have, low }: { have: AtHome; low: boolean }) {
  const { t, i18n } = useTranslation()
  const amount = amountAtHome(have, t, i18n.resolvedLanguage ?? 'en')
  return (
    <>
      {low && `${t('regulars.low')} · `}
      {amount ? t('regulars.atHome', { amount }) : t('regulars.atHomeNoAmount')}
      {have.expiresOn && (
        <>
          {' · '}
          <ExpiryLabel item={datedOn(have.items, have.expiresOn)} />
        </>
      )}
    </>
  )
}

/** A regular opened in place: its name, usual amount and aisle, or off the regulars. */
function EditRegular({
  regular,
  busy,
  disabled,
  onSave,
  onRemove,
  onCancel,
}: {
  regular: RegularItem
  busy: boolean
  disabled: boolean
  /** The fields the person changed. */
  onSave: (patch: Partial<Omit<RegularItem, 'id'>>) => void
  onRemove: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  /** As the form opened it: the other phone may change it meanwhile. */
  const [opened] = useState(regular)
  const [name, setName] = useState(opened.name)
  const [quantity, setQuantity] = useState(opened.quantity ?? '')
  const [aisle, setAisle] = useState(opened.aisle ?? '')
  return (
    <form
      aria-label={regular.name}
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return
        // Only what was changed here: the rest may have been changed on the other phone meanwhile.
        const patch: Partial<Omit<RegularItem, 'id'>> = {}
        if (name.trim() !== opened.name.trim()) patch.name = name.trim()
        if ((quantity.trim() || null) !== (opened.quantity?.trim() || null)) patch.quantity = quantity.trim() || null
        if ((aisle || null) !== (opened.aisle || null)) patch.aisle = aisle || null
        if (Object.keys(patch).length > 0) onSave(patch)
        else onCancel()
      }}
      className="flex flex-col gap-3 py-3"
    >
      <div className="flex flex-wrap gap-2">
        <div className="min-w-[8rem] flex-1">
          <TextField id="regular-edit-name" label={t('item.name')} value={name} maxLength={120} autoComplete="off" onChange={(e) => setName(e.target.value)} className="w-full" />
        </div>
        <div className="w-28 shrink-0">
          <TextField id="regular-edit-amount" autoFocus label={t('regulars.amount')} placeholder={t('shopping.quantityPlaceholder')} value={quantity} maxLength={40} autoComplete="off" onChange={(e) => setQuantity(e.target.value)} className="w-full" />
        </div>
      </div>
      <SelectField
        id="regular-edit-aisle"
        label={t('regulars.aisle')}
        value={aisle}
        onChange={(e) => setAisle(e.target.value)}
        options={[{ value: '', label: t('regulars.aisleAuto') }, ...AISLES.map((a) => ({ value: a, label: t(`aisle.${a}`) }))]}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy} disabled={disabled || !name.trim()}>
          {t('common.save')}
        </Button>
        <Button variant="ghost" className="px-3!" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button variant="ghost" className="ml-auto px-3!" disabled={disabled || busy} aria-label={t('regulars.remove', { name: regular.name })} onClick={onRemove}>
          {t('regulars.removeShort')}
        </Button>
      </div>
    </form>
  )
}
