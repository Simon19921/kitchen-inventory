import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Segmented, TextField } from './ui'
import { leftoverItem, suggestedPortions } from '../lib/leftovers'
import { RESTAURANT_NAME_MAX, ServiceError, type InventoryItem, type ItemLocation } from '../services/types'
import { useMyHousehold } from '../state/household'
import { useInventory } from '../state/inventory'

const PORTIONS = ['0', '1', '2', '3', '4', '5', '6'] as const
const PLACES: ItemLocation[] = ['fridge', 'freezer']

type Props =
  | { title: string; servings: number; restaurant?: undefined }
  /** Back from a restaurant (part 3): the name is typed (it starts with the planned meal's name),
   *  one portion is suggested, and No leftovers answers the question. */
  | { title: string; servings?: undefined; restaurant: { onAnswered: (answer: 'added' | 'none' | 'undone') => void } }

/**
 * After I made it: "Any leftovers?" (owner request 2026-12-19, docs/PLANS-LEFTOVERS.md, part 1).
 * The leftovers become an inventory item in portions, with the leftovers keeping time, so Home
 * and the morning alerts remind the household to eat them. Nothing is added without a tap.
 */
export function LeftoversPrompt({ title, servings, restaurant }: Props) {
  const { t, i18n } = useTranslation()
  const { household } = useMyHousehold()
  const { add, remove, canEdit } = useInventory()
  const [portions, setPortions] = useState(
    () => (restaurant ? '1' : String(Math.min(suggestedPortions(servings ?? 0, household.defaultServings), 6))) as (typeof PORTIONS)[number],
  )
  const [dish, setDish] = useState(restaurant ? title : '')
  const [place, setPlace] = useState<ItemLocation>('fridge')
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState<InventoryItem | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The food name is in the household's language, like every food name (More → Household).
  // In mine when that file could not be loaded yet: never the bare key.
  const food = i18n.getFixedT(i18n.hasResourceBundle(household.language, 'translation') ? household.language : (i18n.resolvedLanguage ?? 'en'))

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
              restaurant?.onAnswered('undone')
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
  // A restaurant meal's leftovers are named as typed, or "Restaurant leftovers".
  const name = restaurant ? (dish.trim() ? food('leftovers.name', { title: dish.trim() }) : food('leftovers.restaurant')) : food('leftovers.name', { title })
  const Heading = restaurant ? 'h3' : 'h4'
  return (
    <section aria-labelledby="leftovers-title" className="flex flex-col gap-2 rounded-card bg-card p-3">
      <Heading id="leftovers-title" className="font-semibold">
        {t(restaurant ? 'leftovers.broughtHome' : 'leftovers.question')}
      </Heading>
      {restaurant && (
        <TextField
          id="leftovers-dish"
          label={t('leftovers.dish')}
          hint={t('leftovers.dishHint')}
          value={dish}
          maxLength={RESTAURANT_NAME_MAX}
          autoComplete="off"
          onChange={(e) => setDish(e.target.value)}
        />
      )}
      <Segmented
        scroll
        label={t('leftovers.portions')}
        value={portions}
        onChange={setPortions}
        options={(restaurant ? PORTIONS.slice(1) : PORTIONS).map((p) => ({ value: p, label: p === '0' ? t('leftovers.none') : p }))}
      />
      {count > 0 && (
        <>
          <Segmented label={t('leftovers.place')} value={place} onChange={setPlace} options={PLACES.map((p) => ({ value: p, label: t(`location.${p}`) }))} />
          <Button
            busy={busy}
            disabled={!canEdit}
            onClick={() =>
              void run(async () => {
                setAdded(await add(leftoverItem(name, count, place)))
                restaurant?.onAnswered('added')
              })
            }
          >
            {t('leftovers.add', { count })}
          </Button>
        </>
      )}
      {restaurant && (
        <Button variant="ghost" disabled={busy} onClick={() => restaurant.onAnswered('none')}>
          {t('leftovers.noneBrought')}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </section>
  )
}
