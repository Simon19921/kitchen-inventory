import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { FoodIcon } from '../components/FoodIcon'
import { Button, ConfirmAction, Segmented, SelectField, TextField } from '../components/ui'
import { parseQuantity, unitSuggestions } from '../lib/inventory'
import { roughDuration, shelfLifeDays } from '../lib/shelfLife'
import { CATEGORIES, LOCATIONS, ServiceError, type Category, type InventoryItem, type ItemLocation, type NewItem } from '../services/types'
import { useMyProfile } from '../state/household'
import { useInventory } from '../state/inventory'

/** Add (/inventory/new) or edit (/inventory/:id) one item. Moving = changing its location. */
export function ItemFormPage() {
  const { t } = useTranslation()
  const { id } = useParams()
  const { items } = useInventory()
  const editing = id !== undefined && id !== 'new'
  const item = editing ? items?.find((i) => i.id === id) : undefined

  if (editing && !item) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={t('item.editTitle')} back />
        <p className="text-muted">{items === null ? t('common.loading') : t('item.gone')}</p>
      </div>
    )
  }
  // Keyed so the form resets if another item is opened.
  return <ItemForm key={item?.id ?? 'new'} item={item} />
}

function ItemForm({ item }: { item?: InventoryItem }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const routerLocation = useLocation()
  const [params] = useSearchParams()
  const { canEdit, allowed, add, update, remove } = useInventory()
  const units = useMyProfile()?.units ?? 'metric'

  const startLocation = (LOCATIONS as readonly string[]).includes(params.get('in') ?? '') ? (params.get('in') as ItemLocation) : 'fridge'
  const [name, setName] = useState(item?.name ?? '')
  const [location, setLocation] = useState<ItemLocation>(item?.location ?? startLocation)
  const [category, setCategory] = useState<Category>(item?.category ?? 'other')
  const [quantity, setQuantity] = useState(item?.quantity === null || item?.quantity === undefined ? '' : String(item.quantity).replace('.', i18n.resolvedLanguage === 'fr-CA' ? ',' : '.'))
  const [unit, setUnit] = useState(item?.unit ?? '')
  const [expiresOn, setExpiresOn] = useState(item?.expiresOn ?? '')
  // Only a date the person picks or clears is saved as theirs; otherwise the app estimates it.
  const [dateTouched, setDateTouched] = useState(false)
  const pickDate = (value: string) => {
    setExpiresOn(value)
    setDateTouched(true)
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [quantityError, setQuantityError] = useState<string | null>(null)

  const done = () => {
    // Back to where the person came from; straight to the list when opened directly.
    if (routerLocation.key !== 'default') navigate(-1)
    else navigate('/inventory', { replace: true })
  }

  const fail = (e: unknown) => setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))

  async function save(e: FormEvent) {
    e.preventDefault()
    const q = parseQuantity(quantity)
    setNameError(name.trim() ? null : t('item.nameRequired'))
    setQuantityError(Number.isNaN(q) ? t('item.quantityInvalid') : null)
    if (!name.trim() || Number.isNaN(q)) return
    const values: NewItem = {
      name: name.trim(),
      location,
      category,
      quantity: q,
      unit: unit.trim() || null,
      ...(dateTouched && (item || expiresOn) ? { expiresOn: expiresOn || null } : {}),
    }
    setBusy(true)
    setError(null)
    try {
      // A renamed item's old simple name (from a scan) may no longer fit: the AI then goes by the name.
      if (item) await update(item.id, values.name === item.name ? values : { ...values, canonicalName: null })
      else await add(values)
      done()
    } catch (err) {
      fail(err)
      setBusy(false)
    }
  }

  // What the date field says about estimates.
  const estimating = !dateTouched && (item ? item.expiryEstimated : !expiresOn)
  let dateHint: string | undefined
  if (estimating) {
    const days = shelfLifeDays({ name: name || (item?.name ?? ''), canonicalName: name === item?.name ? item?.canonicalName : null, category }, location)
    const place = t(`clear.place.${location}`)
    const keeps =
      days === 'never'
        ? t('item.keepsLong', { place })
        : t('item.keepsAbout', { duration: t(`item.duration.${roughDuration(days).unit}`, { count: roughDuration(days).count }), place })
    dateHint = item ? `${t('item.estimated')} ${keeps}` : `${t('item.leaveEmpty')} ${keeps}`
  }

  const categoryOptions = CATEGORIES.map((c) => ({ value: c, label: t(`category.${c}`) })).sort((a, b) =>
    a.value === 'other' ? 1 : b.value === 'other' ? -1 : a.label.localeCompare(b.label, i18n.resolvedLanguage),
  )

  return (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5" noValidate>
      <PageHeader title={item ? t('item.editTitle') : t('item.addTitle')} back />

      {!canEdit && (
        <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t(allowed ? 'inventory.readOnly' : 'roles.recipesOnly')}
        </p>
      )}

      <fieldset disabled={!canEdit || busy} className="flex flex-col gap-5">
        <div className="flex items-end gap-3">
          <FoodIcon category={category} size={32} />
          <div className="flex-1">
            <TextField
              label={t('item.name')}
              value={name}
              maxLength={120}
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
              error={nameError}
              placeholder={t('item.namePlaceholder')}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="font-medium" aria-hidden="true">
            {t('item.location')}
          </span>
          <Segmented
            label={t('item.location')}
            value={location}
            onChange={setLocation}
            options={LOCATIONS.map((l) => ({ value: l, label: t(`location.${l}`) }))}
          />
        </div>

        <SelectField
          label={t('item.category')}
          value={category}
          onChange={(e) => setCategory(e.target.value as Category)}
          options={categoryOptions}
        />

        <div className="grid grid-cols-2 gap-3">
          <TextField
            label={t('item.quantity')}
            value={quantity}
            inputMode="decimal"
            autoComplete="off"
            onChange={(e) => setQuantity(e.target.value)}
            error={quantityError}
            placeholder={t('item.quantityPlaceholder')}
          />
          <div>
            <TextField
              label={t('item.unit')}
              value={unit}
              maxLength={20}
              autoComplete="off"
              list="unit-suggestions"
              onChange={(e) => setUnit(e.target.value)}
              placeholder={units === 'imperial' ? 'lb' : 'g'}
            />
            <datalist id="unit-suggestions">
              {unitSuggestions(units).map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <TextField
            label={t('item.expiresOn')}
            type="date"
            value={expiresOn}
            onChange={(e) => pickDate(e.target.value)}
            hint={dateHint}
          />
          {expiresOn && (
            <Button variant="ghost" className="self-start" onClick={() => pickDate('')}>
              {t('item.clearDate')}
            </Button>
          )}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="text-warn">
          {error}
        </p>
      )}

      <Button type="submit" busy={busy} disabled={!canEdit}>
        {item ? t('item.save') : t('item.addButton')}
      </Button>

      {item && (
        <ConfirmAction
          label={t('item.remove')}
          question={t('item.removeQuestion', { name: item.name })}
          confirmLabel={t('item.removeConfirm')}
          cancelLabel={t('common.cancel')}
          disabled={!canEdit}
          onConfirm={async () => {
            try {
              await remove(item.id)
              done()
            } catch (err) {
              fail(err)
            }
          }}
        />
      )}
    </form>
  )
}
