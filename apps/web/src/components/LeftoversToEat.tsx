import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ExpiryLabel } from './ExpiryLabel'
import { FoodIcon } from './FoodIcon'
import { Button } from './ui'
import { leftoversToEat } from '../lib/leftovers'
import { formatQuantity } from '../lib/inventory'
import { ServiceError, type InventoryItem } from '../services/types'
import { useInventory } from '../state/inventory'

/**
 * Home: the leftovers in the fridge, the ones that go bad first first (owner request 2026-12-19,
 * docs/PLANS-LEFTOVERS.md, part 1). "Ate a portion" takes one off (the last one counts as used up
 * for This month); "Freeze" moves them to the freezer, where they keep about 2 months.
 * `reheat`: the same list in Recipes when No cooking is on (part 4), with how to reheat them.
 */
export function LeftoversToEat({ reheat = false }: { reheat?: boolean }) {
  const { t, i18n } = useTranslation()
  const { items, update, remove, canEdit } = useInventory()
  const leftovers = useMemo(() => leftoversToEat(items ?? []), [items])
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (leftovers.length === 0 && !message) return null
  const titleId = reheat ? 'leftovers-reheat-title' : 'leftovers-home-title'

  const run = async (item: InventoryItem, work: () => Promise<void>, done: string) => {
    setBusy(item.id)
    setError(null)
    setMessage(null)
    try {
      await work()
      setMessage(done)
    } catch (err) {
      setError(t(`errors.${err instanceof ServiceError ? err.code : 'unknown'}`))
    } finally {
      setBusy(null)
    }
  }

  const ate = (item: InventoryItem) => {
    const left = item.quantity !== null && item.quantity > 1 ? item.quantity - 1 : 0
    return run(
      item,
      () => (left > 0 ? update(item.id, { quantity: left }).then(() => undefined) : remove(item.id, 'used')),
      left > 0 ? t('leftovers.ateSome', { name: item.name, count: left }) : t('leftovers.ateAll', { name: item.name }),
    )
  }

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <h2 id={titleId} className="text-lg font-semibold">
        {t(reheat ? 'leftovers.reheatTitle' : 'leftovers.homeTitle')}
      </h2>
      {reheat && <p className="text-sm text-muted">{t('leftovers.reheatNote')}</p>}
      {leftovers.length > 0 && (
        <ul className="flex flex-col gap-2">
          {leftovers.map((item) => (
            <li key={item.id} className="flex flex-col gap-2 rounded-card bg-card p-3">
              <Link to={`/inventory/${item.id}`} className="flex items-center gap-3">
                <FoodIcon category={item.category} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{item.name}</span>
                  <span className="block text-sm">
                    {item.quantity !== null && <span className="text-muted">{formatQuantity(item, i18n.resolvedLanguage ?? 'en')} · </span>}
                    <ExpiryLabel expiresOn={item.expiresOn} />
                  </span>
                </span>
              </Link>
              <div className="flex gap-2">
                <Button
                  className="flex-1 px-3"
                  busy={busy === item.id}
                  disabled={!canEdit || (busy !== null && busy !== item.id)}
                  onClick={() => void ate(item)}
                  aria-label={t('leftovers.ateLabel', { name: item.name })}
                >
                  {t('leftovers.ate')}
                </Button>
                <Button
                  variant="secondary"
                  className="flex-1 px-3"
                  disabled={!canEdit || busy !== null}
                  onClick={() => void run(item, () => update(item.id, { location: 'freezer' }).then(() => undefined), t('leftovers.frozen', { name: item.name }))}
                  aria-label={t('leftovers.freezeLabel', { name: item.name })}
                >
                  {t('leftovers.freeze')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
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
