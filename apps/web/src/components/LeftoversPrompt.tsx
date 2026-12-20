import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Segmented } from './ui'
import { leftoverItem, suggestedPortions } from '../lib/leftovers'
import { ServiceError, type InventoryItem, type ItemLocation } from '../services/types'
import { useMyHousehold } from '../state/household'
import { useInventory } from '../state/inventory'

const PORTIONS = ['0', '1', '2', '3', '4', '5', '6'] as const
const PLACES: ItemLocation[] = ['fridge', 'freezer']

/**
 * After I made it: "Any leftovers?" (owner request 2026-12-19, docs/PLANS-LEFTOVERS.md, part 1).
 * The leftovers become an inventory item in portions, with the leftovers keeping time, so Home
 * and the morning alerts remind the household to eat them. Nothing is added without a tap.
 */
export function LeftoversPrompt({ title, servings }: { title: string; servings: number }) {
  const { t, i18n } = useTranslation()
  const { household } = useMyHousehold()
  const { add, remove, canEdit } = useInventory()
  const [portions, setPortions] = useState(() => String(Math.min(suggestedPortions(servings, household.defaultServings), 6)) as (typeof PORTIONS)[number])
  const [place, setPlace] = useState<ItemLocation>('fridge')
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState<InventoryItem | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The food name is in the household's language, like every food name (More → Household).
  const food = i18n.getFixedT(household.language)

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (err) {
      setError(t(`errors.${err instanceof ServiceError ? err.code : 'unknown'}`))
    } finally {
      setBusy(false)
    }
  }

  if (added) {
    return (
      <div className="flex flex-col gap-2 rounded-card bg-card p-3">
        <p role="status" className="text-sm">
          {t(added.location === 'freezer' ? 'leftovers.addedFreezer' : 'leftovers.addedFridge', { name: added.name, count: added.quantity ?? 0 })}
        </p>
        <Button
          variant="ghost"
          busy={busy}
          disabled={!canEdit}
          onClick={() =>
            void run(async () => {
              await remove(added.id)
              setAdded(null)
            })
          }
        >
          {t('leftovers.undo')}
        </Button>
        {error && (
          <p role="alert" className="text-sm text-warn">
            {error}
          </p>
        )}
      </div>
    )
  }

  const count = Number(portions)
  return (
    <section aria-labelledby="leftovers-title" className="flex flex-col gap-2 rounded-card bg-card p-3">
      <h4 id="leftovers-title" className="font-semibold">
        {t('leftovers.question')}
      </h4>
      <Segmented
        scroll
        label={t('leftovers.portions')}
        value={portions}
        onChange={setPortions}
        options={PORTIONS.map((p) => ({ value: p, label: p === '0' ? t('leftovers.none') : p }))}
      />
      {count > 0 && (
        <>
          <Segmented label={t('leftovers.place')} value={place} onChange={setPlace} options={PLACES.map((p) => ({ value: p, label: t(`location.${p}`) }))} />
          <Button
            busy={busy}
            disabled={!canEdit}
            onClick={() =>
              void run(async () => {
                setAdded(await add(leftoverItem(food('leftovers.name', { title }), count, place)))
              })
            }
          >
            {t('leftovers.add', { count })}
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </section>
  )
}
