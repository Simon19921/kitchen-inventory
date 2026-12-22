import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type RegularItem } from '../services/types'
import { useMyHousehold } from '../state/household'
import { useShopping } from '../state/shopping'
import { normalizeFoodName } from '../lib/shelfLife'
import { Button, TextField } from './ui'
import { CloseIcon } from './icons'
import { shoppingPictureUrl } from '../lib/foodPictures'

/**
 * Regulars (owner idea, 2026-12-18): the household's weekly basics (milk, bread, eggs), shared,
 * added to the shopping list in one tap; those already on it (not ticked) are skipped.
 */
export function Regulars({ onChange }: { onChange?: (regulars: RegularItem[]) => void } = {}) {
  const { t } = useTranslation()
  const { shopping: service } = useServices()
  const { household } = useMyHousehold()
  const shopping = useShopping()
  const [regulars, setRegulars] = useState<RegularItem[] | null>(null)
  const [name, setName] = useState('')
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
    const at = changes.current
    service
      .regulars(household.id)
      .then((r) => {
        if (live && changes.current === at) setRegulars(r)
      })
      .catch(() => {})
    return () => {
      live = false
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

  function addAll() {
    void run(async () => {
      await shopping.add(missing.map((r) => ({ name: r.name, quantity: r.quantity })))
      setMessage(t('regulars.added', { count: missing.length }))
    })
  }

  function addRegular(e: FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    void run(async () => {
      const added = await service.addRegular(household.id, { name: n })
      changes.current++
      setRegulars((prev) => [...(prev ?? []), added])
      setName('')
    })
  }

  return (
    <section aria-label={t('regulars.title')} className="flex flex-col gap-2 rounded-card bg-card p-4">
      {/* The regulars fold away; adding them to the list stays in view (owner request 2026-12-19). */}
      <details>
        <summary className="min-h-touch cursor-pointer content-center font-semibold">
          {regulars?.length ? t('regulars.titleCount', { count: regulars.length }) : t('regulars.title')}
        </summary>
        <div className="mt-2 flex flex-col gap-3">
          <p className="text-sm text-muted">{t('regulars.intro')}</p>
          {regulars === null ? (
            <p className="text-sm text-muted">{t('regulars.offline')}</p>
          ) : (
            <>
              {regulars.length > 0 && (
                <>
                  {missing.length === 0 && !message && <p className="text-sm">{t('regulars.allThere')}</p>}
                  <ul className="flex flex-col" aria-label={t('regulars.title')}>
                    {regulars.map((r) => (
                      <li key={r.id} className="flex items-center gap-2 border-b border-border last:border-b-0">
                        <img src={shoppingPictureUrl(r.name)} alt="" width={24} height={24} draggable={false} loading="lazy" decoding="async" className="shrink-0" />
                        <span className="flex-1">
                          {r.name}
                          {r.quantity && <span className="text-muted"> ({r.quantity})</span>}
                        </span>
                        <button
                          type="button"
                          disabled={!canEdit}
                          aria-label={t('regulars.remove', { name: r.name })}
                          onClick={() =>
                            void run(async () => {
                              await service.removeRegular(r.id)
                              changes.current++
                              setRegulars((prev) => (prev ?? []).filter((x) => x.id !== r.id))
                            })
                          }
                          className="flex size-touch items-center justify-center text-muted disabled:opacity-50"
                        >
                          <CloseIcon width={18} height={18} />
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <form onSubmit={addRegular} className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <TextField label={t('regulars.addLabel')} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} disabled={!canEdit} />
                </div>
                <Button type="submit" variant="secondary" className="shrink-0 whitespace-nowrap" aria-label={t('regulars.add')} disabled={!canEdit || busy || !name.trim()}>
                  {t('regulars.addShort')}
                </Button>
              </form>
            </>
          )}
        </div>
      </details>
      {regulars && regulars.length > 0 && missing.length > 0 && (
        <Button disabled={!canEdit} busy={busy} onClick={addAll}>
          {t('regulars.addAll', { count: missing.length })}
        </Button>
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
