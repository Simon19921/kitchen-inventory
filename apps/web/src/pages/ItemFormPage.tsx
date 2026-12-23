import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { FoodIcon } from '../components/FoodIcon'
import { Button, Segmented, SelectField, TextField } from '../components/ui'
import { formatQuantity, parseQuantity, todayIso, unitFromText, unitSuggestions, unitText } from '../lib/inventory'
import { worthACheck } from '../lib/bestBefore'
import { expiryForChange, expiryForNew, fridgeOnceOpened, normalizeFoodName, openedDays, openedUntil, roughDuration, shelfLifeDays } from '../lib/shelfLife'
import { CATEGORIES, LOCATIONS, ServiceError, type Category, type InventoryItem, type ItemLocation, type ItemPatch, type ItemSuggestion, type NewItem, type RemovedAs } from '../services/types'
import { useMyProfile } from '../state/household'
import { useInventory } from '../state/inventory'
import { useShopping } from '../state/shopping'
import { setFinished } from '../state/finished'
import { useKeepTyped, useTypedBefore } from '../state/typed'
import { BarcodeScan } from '../components/BarcodeScan'
import { canScanBarcodes, type FoundProduct } from '../lib/barcode'
import { RenameSuggestion, useRenameCheck } from '../components/RenameCheck'
import { guessCategory, usualPlace } from '../lib/guessCategory'
import { LEFTOVERS_KEY, PORTION } from '../lib/leftovers'
import { addAmounts, beforeTry, fold, openedOne, opensOne, type Tried } from '../lib/proposals'
import { useMounted } from '../lib/useMounted'

/** What the form holds, kept when it is left without saving. */
type Typed = {
  opened?: InventoryItem
  name: string
  location: ItemLocation
  category: Category
  categoryPicked: boolean
  categoryGuessed: boolean
  placePicked: boolean
  quantity: string
  unit: string
  expiresOn: string
  dateTouched: boolean
  openedOn: string | null
  tried: Tried[]
  openId: string
  openSent: ItemPatch
  unitWas: string | null
}

/** Add (/inventory/new) or edit (/inventory/:id) one item. Moving = changing its location. */
export function ItemFormPage() {
  const { t } = useTranslation()
  const { id } = useParams()
  const { items, allowed } = useInventory()
  const here = useMounted()
  const editing = id !== undefined && id !== 'new'
  const item = editing ? items?.find((i) => i.id === id) : undefined

  if (editing && !item) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={t(allowed ? 'item.editTitle' : 'item.title')} back />
        <p className="text-muted">{items === null ? t('common.loading') : t('item.gone')}</p>
      </div>
    )
  }
  // Keyed so the form resets if another item is opened.
  return <ItemForm key={item?.id ?? 'new'} item={item} here={here} />
}

/** `here`: this page is still shown (the form itself goes as soon as its food is removed). */
function ItemForm({ item, here }: { item?: InventoryItem; here: RefObject<boolean> }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const navigate = useNavigate()
  const routerLocation = useLocation()
  const [params] = useSearchParams()
  const { items, canEdit, allowed, latest, add, update, openOne, remove } = useInventory()
  const units = useMyProfile()?.units ?? 'metric'

  // What the form opened with: only what the person changes is saved, so a change made on
  // another phone meanwhile is not overwritten.
  const typedName = `item:${item?.id ?? 'new'}`
  const before = useTypedBefore<Typed>(typedName)
  const [opened] = useState(before ? before.opened : item)
  const startLocation = (LOCATIONS as readonly string[]).includes(params.get('in') ?? '') ? (params.get('in') as ItemLocation) : 'fridge'
  const [name, setName] = useState(before?.name ?? item?.name ?? '')
  const [location, setLocation] = useState<ItemLocation>(before?.location ?? item?.location ?? startLocation)
  const [category, setCategory] = useState<Category>(before?.category ?? item?.category ?? 'other')
  // A new food's category follows its name until the person picks one (owner request 2026-12-19).
  const [categoryPicked, setCategoryPicked] = useState(before?.categoryPicked ?? false)
  const [categoryGuessed, setCategoryGuessed] = useState(before?.categoryGuessed ?? false)
  // So does its place (rice goes in the pantry), unless the add came from one place's list.
  const [placePicked, setPlacePicked] = useState(before?.placePicked ?? params.has('in'))
  const typeName = (value: string) => {
    setName(value)
    if (item || categoryPicked) return
    const guess = guessCategory(value)
    setCategory(guess ?? 'other')
    setCategoryGuessed(guess !== null)
    if (!placePicked) setLocation(usualPlace(guess ?? 'other', value))
  }
  const [quantity, setQuantity] = useState(before ? before.quantity : item?.quantity === null || item?.quantity === undefined ? '' : String(item.quantity).replace('.', i18n.resolvedLanguage === 'fr-CA' ? ',' : '.'))
  const [unit, setUnit] = useState(before?.unit ?? unitText(item?.unit ?? null, locale))
  // The unit the text stands for: stored, or filled in for the person ("pot" is a jar or a tub).
  const [unitWas, setUnitWas] = useState<string | null>(before?.unitWas ?? item?.unit ?? null)
  const fillUnit = (code: string | null) => {
    setUnit(unitText(code, locale))
    setUnitWas(code)
  }
  const unitToSave = unitFromText(unit, unitWas, locale)
  const [expiresOn, setExpiresOn] = useState(before?.expiresOn ?? item?.expiresOn ?? '')
  // Only a date the person picks or clears is saved as theirs; otherwise the app estimates it.
  const [dateTouched, setDateTouched] = useState(before?.dateTouched ?? false)
  const pickDate = (value: string) => {
    setExpiresOn(value)
    setDateTouched(true)
  }
  // null: not opened. '': the date field is shown but emptied, which saves as not opened.
  const [openedOn, setOpenedOn] = useState<string | null>(before ? before.openedOn : (item?.openedOn ?? null))
  const openedInput = useRef<HTMLInputElement>(null)
  const openButton = useRef<HTMLButtonElement>(null)
  const expiryInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // More of a food already there whose saving got no answer, not to add it twice.
  const [tried, setTried] = useState<Tried[]>(before?.tried ?? [])
  // The opened package's own number, when it is one of several: saving again never takes a second one.
  const [openId] = useState(() => before?.openId ?? crypto.randomUUID())
  // What a try without an answer may have saved on the closed ones: sent again as the form has it now.
  const [openSent, setOpenSent] = useState<ItemPatch>(before?.openSent ?? {})
  useKeepTyped(typedName, { opened, name, location, category, categoryPicked, categoryGuessed, placePicked, quantity, unit, expiresOn, dateTouched, openedOn, tried, openId, openSent, unitWas } satisfies Typed, busy)
  const [nameError, setNameError] = useState<string | null>(null)
  const [quantityError, setQuantityError] = useState<string | null>(null)
  const [fromBarcode, setFromBarcode] = useState(false)
  const showQuantity = (n: number) => String(n).replace('.', i18n.resolvedLanguage === 'fr-CA' ? ',' : '.')
  // For a barcode found later: what the form holds then, and what it held when the scan started.
  const typedNow = useRef({ name, quantity, unit, placePicked })
  useEffect(() => {
    typedNow.current = { name, quantity, unit, placePicked }
  }, [name, quantity, unit, placePicked])
  const atScan = useRef({ name, quantity, unit })
  const rename = useRenameCheck(opened?.name, canEdit)
  const suggestionRef = useRef<HTMLParagraphElement>(null)
  const checkName = () => {
    const q = parseQuantity(quantity, unitToSave)
    return rename.check({ name, category, quantity: Number.isNaN(q) ? null : q, unit: unitToSave, location })
  }
  function applySuggestion(s: ItemSuggestion) {
    if (s.category) setCategory(s.category)
    if (s.quantity !== undefined) {
      setQuantity(showQuantity(s.quantity))
      fillUnit(s.unit ?? null)
      setQuantityError(null)
    }
    rename.answer(true)
  }
  const fill = useCallback(
    (p: FoundProduct) => {
      // A name typed during a slow lookup is kept, with its category and amount.
      const now = typedNow.current
      const renamed = now.name !== atScan.current.name
      // So are an amount, a unit or a place given meanwhile.
      const amountKept = now.quantity !== atScan.current.quantity || now.unit !== atScan.current.unit || (renamed && (now.quantity || now.unit))
      if (renamed && amountKept) return
      if (!renamed) {
        setName(p.name)
        setCategory(p.category)
        if (!now.placePicked) setLocation(usualPlace(p.category, p.name, true))
        setCategoryPicked(true)
        setCategoryGuessed(false)
        setNameError(null)
      }
      if (!amountKept) {
        setQuantity(p.quantity === null ? '' : String(p.quantity).replace('.', i18n.resolvedLanguage === 'fr-CA' ? ',' : '.'))
        setUnit(unitText(p.unit ?? null, locale))
        setUnitWas(p.unit ?? null)
      }
      setFromBarcode(true)
    },
    [i18n.resolvedLanguage, locale],
  )

  const done = () => {
    // Gone elsewhere while it was saving: they stay there.
    if (!here.current) return
    // Back to where the person came from; straight to the list when opened directly.
    if (routerLocation.key !== 'default') navigate(-1)
    else navigate('/inventory', { replace: true })
  }

  const typedAmount = parseQuantity(quantity, unitToSave)

  const fail = (e: unknown) => setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))

  async function save(e: FormEvent) {
    e.preventDefault()
    const q = parseQuantity(quantity, unitToSave)
    setNameError(name.trim() ? null : t('item.nameRequired'))
    setQuantityError(Number.isNaN(q) ? t('item.quantityInvalid') : null)
    if (!name.trim() || Number.isNaN(q)) return
    const values: NewItem = {
      name: name.trim(),
      location,
      category,
      quantity: q,
      unit: unitToSave,
      // New leftovers keep like leftovers whatever the dish is called (2026-12-20).
      ...(!item && category === 'leftovers' ? { canonicalName: LEFTOVERS_KEY } : {}),
      ...(item || openedOn ? { openedOn: openedOn || null } : {}),
      ...(dateTouched && (item || expiresOn) ? { expiresOn: expiresOn || null } : {}),
    }
    setBusy(true)
    setError(null)
    // A new name not checked yet: the check first. A suggestion stops the save once, so the
    // person sees it; Save again (or Keep as is) keeps what they typed.
    if (item && rename.state.kind !== 'found') {
      const s = await checkName()
      if (s) {
        setBusy(false)
        requestAnimationFrame(() => suggestionRef.current?.focus())
        return
      }
    }
    try {
      // Saved before the list has loaded, the food may be in the freezer already: it waits to know.
      const joins = !item && location === 'freezer' ? joinsIn(await latest()) : null
      // A renamed item's old simple name (from a scan) may no longer fit: the AI then goes by the name.
      if (opened) {
        // What the form changes, for all the closed ones when one of several is opened: a corrected
        // name, category, amount or unit. A new place or a typed date is for the opened one.
        const rest = changedFields(opened, { ...values, location: opened.location, openedOn: undefined, expiresOn: undefined })
        if (rest.name !== undefined) rest.canonicalName = null
        for (const k of Object.keys(openSent) as (keyof ItemPatch)[]) {
          if (!(k in rest)) Object.assign(rest, { [k]: k === 'canonicalName' ? opened.canonicalName : values[k as keyof NewItem] })
        }
        const opens = !opened.openedOn && Boolean(openedOn) && location !== 'freezer'
        const list = opens ? await latest() : []
        const now = list.find((i) => i.id === opened.id)
        // Several by now, whatever the form showed: the other phone may have used or bought some.
        if (opens && (list.some((i) => i.id === openId) || (now ? opensOne({ ...now, ...rest }) : opening))) {
          await openOne(opened.id, openId, rest, (closed) => ({
            ...openedOne({ ...closed, location: location === opened.location ? closed.location : location }, openedOn!),
            ...(dateTouched ? { expiresOn: expiresOn || null, expiryEstimated: false } : {}),
          })).catch((e: unknown) => {
            if (e instanceof ServiceError && e.code === 'network') setOpenSent(rest)
            throw e
          })
        } else {
          const patch = changedFields(opened, values)
          if (Object.keys(patch).length > 0) await update(opened.id, patch.name === undefined ? patch : { ...patch, canonicalName: null })
        }
      } else if (joins && addAmounts(joins, values)) {
        const sent: Tried[] = []
        try {
          await update(joins.id, (now) => {
            const before = beforeTry(now, tried)
            const sum = addAmounts(before, values)
            if (!sum) throw new ServiceError('unknown')
            sent.push({ id: now.id, base: before.quantity, sent: sum.quantity })
            return sum
          })
        } catch (e) {
          if (e instanceof ServiceError && e.unsure) setTried((prev) => [...prev, ...sent])
          throw e
        }
      } else await add(values)
      done()
    } catch (err) {
      fail(err)
      setBusy(false)
    }
  }

  // Several closed packages (3 cans): opening means one of them, as in Tell the app.
  const opening = Boolean(item && !item.openedOn && openedOn) && location !== 'freezer' && opensOne({ quantity: typedAmount, unit: unitToSave })
  // More of a food already in the freezer adds to it (owner decision 2026-12-22), unless it has
  // something of its own to keep (a date typed, opened) or no amount to add.
  const typed = typedAmount
  function joinsIn(list: InventoryItem[]) {
    if (item || location !== 'freezer' || dateTouched || openedOn || typed === null || Number.isNaN(typed)) return null
    const same = list.filter((i) => i.location === 'freezer' && fold(i.name) === fold(name))
    return same.length === 1 ? same[0] : null
  }
  const joins = joinsIn(items ?? [])
  const joined = joins && addAmounts(joins, { quantity: typed, unit: unitToSave })

  // What the date field says about estimates.
  const estimating = !dateTouched && (item ? item.expiryEstimated : !expiresOn)
  const food = { name: name || (item?.name ?? ''), canonicalName: item ? (name === item.name ? item.canonicalName : null) : category === 'leftovers' ? LEFTOVERS_KEY : null, category }
  // Moved to another place: the old estimate no longer holds, and saving works out a new one.
  let shownDate = expiresOn
  if (opening && !dateTouched) {
    const one = openedOne({ ...item!, ...food, ...expiryForChange(item!, food), location }, openedOn!)
    shownDate = one.expiresOn ?? expiryForNew(one).expiresOn ?? ''
  } else if (estimating && item) {
    if (location !== item.location) shownDate = ''
    else if ((openedOn || null) !== (item.openedOn ?? null)) {
      const change = expiryForChange(item, { openedOn: openedOn || null })
      if (change.expiresOn !== undefined) shownDate = change.expiresOn ?? ''
    }
  }
  const place = t(`clear.place.${location}`)
  const duration = (days: number) => t(`item.duration.${roughDuration(days).unit}`, { count: roughDuration(days).count })
  const onceOpened = openedOn ? openedDays(food, location) : null
  const until = openedOn ? openedUntil(food, location, openedOn) : null
  // The person's own date, later than the food keeps once opened: offer the sooner one.
  const sooner = !estimating && (!opening || dateTouched) && until !== null && expiresOn > until ? until : null
  const shortDate = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number)
    return new Intl.DateTimeFormat(i18n.resolvedLanguage, { month: 'short', day: 'numeric' }).format(new Date(y, m - 1, d))
  }
  let dateHint: string | undefined
  if (estimating) {
    const days = shelfLifeDays(food, location)
    const keeps = days === 'never' ? t('item.keepsLong', { place }) : t('item.keepsAbout', { duration: duration(days), place })
    // Opened: the hint above already says how long it keeps.
    dateHint = [t(item ? 'item.estimated' : 'item.leaveEmpty'), ...(onceOpened === null ? [keeps] : [])].join(' ')
  }

  // Dry or canned, past its date: what to look at, and what to do if it is still good.
  // (A year being typed goes through 0002 and 0202.)
  if (item && canEdit && shownDate > '2000' && worthACheck({ ...item, ...food, location, expiresOn: shownDate, openedOn: openedOn || null, quantity: parseQuantity(quantity, unitToSave), unit: unitToSave })) {
    dateHint = [t('item.checkIt'), dateHint].filter(Boolean).join(' ')
  }

  const categoryOptions = CATEGORIES.map((c) => ({ value: c, label: t(`category.${c}`) })).sort((a, b) =>
    a.value === 'other' ? 1 : b.value === 'other' ? -1 : a.label.localeCompare(b.label, i18n.resolvedLanguage),
  )

  return (
    <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5" noValidate>
      <PageHeader title={item ? t(allowed ? 'item.editTitle' : 'item.title') : t('item.addTitle')} back />

      {!canEdit && (
        <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t(allowed ? 'inventory.readOnly' : 'roles.recipesOnly')}
        </p>
      )}

      <fieldset disabled={!canEdit || busy} className="flex min-w-0 flex-col gap-5">
        {!item && canEdit && canScanBarcodes() && <BarcodeScan onStart={() => (atScan.current = { name, quantity, unit })} onFound={fill} />}
        {fromBarcode && (
          <p role="status" className="text-sm text-muted">
            {t('barcode.filled')}
          </p>
        )}
        <div className="flex items-end gap-3">
          <FoodIcon category={category} name={name} canonicalName={name === item?.name ? item?.canonicalName : null} size={32} />
          <div className="min-w-0 flex-1">
            <TextField
              id="item-name"
              label={t('item.name')}
              value={name}
              maxLength={120}
              autoComplete="off"
              onChange={(e) => typeName(e.target.value)}
              onBlur={() => void checkName()}
              error={nameError}
              placeholder={t('item.namePlaceholder')}
            />
          </div>
        </div>
        {/* Leftovers (2026-12-20): counted in portions in the fridge, with the leftovers keeping time. */}
        {!item && canEdit && category !== 'leftovers' && (
          <button
            type="button"
            className="-mt-3 min-h-touch self-start text-sm font-semibold text-accent"
            onClick={() => {
              setCategory('leftovers')
              setCategoryPicked(true)
              setCategoryGuessed(false)
              setUnit(PORTION)
              setLocation('fridge')
              setPlacePicked(true)
              requestAnimationFrame(() => document.getElementById('item-name')?.focus())
            }}
          >
            {t('leftovers.formButton')}
          </button>
        )}
        <RenameSuggestion state={rename.state} onApply={applySuggestion} onKeep={() => rename.answer(false)} headingRef={suggestionRef} />

        <div className="flex flex-col gap-2">
          <span className="font-medium" aria-hidden="true">
            {t('item.location')}
          </span>
          <Segmented
            label={t('item.location')}
            value={location}
            onChange={(l) => {
              setLocation(l)
              setPlacePicked(true)
            }}
            options={LOCATIONS.map((l) => ({ value: l, label: t(`location.${l}`) }))}
          />
        </div>

        <div className="flex flex-col gap-1">
          <SelectField
            label={t('item.category')}
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as Category)
              setCategoryPicked(true)
              setCategoryGuessed(false)
            }}
            options={categoryOptions}
            aria-describedby={categoryGuessed ? 'category-guessed' : undefined}
          />
          {categoryGuessed && (
            <p id="category-guessed" className="text-sm text-muted">
              {t('item.categoryGuessed')}
            </p>
          )}
        </div>

        <div className="grid grid-cols-[2fr_3fr] gap-3 *:min-w-0">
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
                <option key={u} value={unitText(u, locale)} />
              ))}
            </datalist>
          </div>
        </div>

        {openedOn === null ? (
          // Not offered to who may only look; offline it stays, dimmed.
          allowed && location !== 'freezer' && (
            <button
              ref={openButton}
              type="button"
              className="-mt-3 min-h-touch self-start text-sm font-semibold text-accent disabled:opacity-50"
              onClick={() => {
                setOpenedOn(todayIso())
                requestAnimationFrame(() => openedInput.current?.focus())
              }}
            >
              {t('item.openedToday')}
            </button>
          )
        ) : (
          <div className="flex flex-col gap-1">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <TextField
                  ref={openedInput}
                  id="item-opened-on"
                  label={t('item.openedOn')}
                  type="date"
                  max={todayIso()}
                  value={openedOn}
                  onChange={(e) => setOpenedOn(e.target.value > todayIso() ? todayIso() : e.target.value)}
                  className="w-full"
                />
              </div>
              {allowed && (
                <button
                  type="button"
                  className="min-h-touch shrink-0 px-1 text-sm font-semibold text-accent disabled:opacity-50"
                  onClick={() => {
                    setOpenedOn(null)
                    // In the freezer the button doesn't come back: the expiry date is next.
                    requestAnimationFrame(() => (openButton.current ?? expiryInput.current)?.focus())
                  }}
                >
                  {t('item.notOpened')}
                </button>
              )}
            </div>
            {/* The button sits beside the hint when both fit on one line, else under it. */}
            <div className="flex flex-wrap items-center gap-x-3">
              {onceOpened !== null && (
                <p className="text-sm text-muted">
                  {location === 'pantry' && fridgeOnceOpened(food) !== null
                    ? t('item.openedToFridge', { duration: duration(onceOpened) })
                    : t('item.openedKeeps', { duration: duration(onceOpened), place })}
                </p>
              )}
              {opening && (
                <p className="text-sm">{t('item.opensOne', { count: typedAmount! - 1 })}</p>
              )}
              {sooner && (
                <button
                  type="button"
                  className="min-h-touch text-sm font-semibold text-accent"
                  onClick={() => {
                    pickDate(sooner)
                    expiryInput.current?.focus()
                  }}
                >
                  {t('item.useDate', { date: shortDate(sooner) })}
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <TextField
            ref={expiryInput}
            label={t('item.expiresOn')}
            type="date"
            value={shownDate}
            onChange={(e) => pickDate(e.target.value)}
            hint={dateHint}
          />
          {shownDate && (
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

      {joins && joined && (
        <p role="status" className="text-sm text-ok">
          {t('review.addsTo', { name: joins.name, qty: formatQuantity(joins, i18n.resolvedLanguage ?? 'en') || '—', total: formatQuantity(joined, i18n.resolvedLanguage ?? 'en') || '—' })}
        </p>
      )}
      <Button type="submit" busy={busy} disabled={!canEdit}>
        {item ? t('item.save') : t('item.addButton')}
      </Button>

      {item && <ToShoppingList item={item} />}
      {item && <RemoveItem item={item} disabled={!canEdit} onRemove={async (as) => {
        await remove(item.id, as)
        setFinished({ item, as: as ?? 'mistake' })
      }} onDone={done} onError={fail} />}
    </form>
  )
}

/** The fields that differ from the item as the form opened it. */
function changedFields(opened: InventoryItem, values: NewItem): ItemPatch {
  const patch: ItemPatch = {}
  if (values.name !== opened.name.trim()) patch.name = values.name
  if (values.location !== opened.location) patch.location = values.location
  if (values.category !== opened.category) patch.category = values.category
  if (values.quantity !== opened.quantity) patch.quantity = values.quantity
  if (values.unit !== (opened.unit?.trim() || null)) patch.unit = values.unit
  if (values.openedOn !== undefined && values.openedOn !== (opened.openedOn ?? null)) patch.openedOn = values.openedOn
  // Set only when the person touched the date. The estimated date picked by hand becomes theirs: the app stops changing it.
  if (values.expiresOn !== undefined && (values.expiresOn !== opened.expiresOn || opened.expiryEstimated)) patch.expiresOn = values.expiresOn
  return patch
}

/** The shopping list line already there for this food (unticked), if any. */
function useListed(name: string) {
  const { items } = useShopping()
  const key = normalizeFoodName(name)
  return items?.find((l) => !l.checked && normalizeFoodName(l.name) === key) ?? null
}

/** Running low (owner idea, 2026-12-18): put the food on the shopping list without removing it. */
function ToShoppingList({ item }: { item: InventoryItem }) {
  const { t } = useTranslation()
  const shopping = useShopping()
  const listed = useListed(item.name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (listed) {
    return (
      <p role="status" className="min-h-touch content-center text-center text-sm text-muted">
        {t('item.onList')}
      </p>
    )
  }
  return (
    <>
      <Button
        variant="ghost"
        busy={busy}
        disabled={!shopping.canEdit}
        onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            await shopping.add([{ name: item.name }])
          } catch (e) {
            setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
          } finally {
            setBusy(false)
          }
        }}
      >
        {t('item.runningLow')}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </>
  )
}

/**
 * Remove, saying why (owner idea, 2026-12-18): used it all or threw it out are counted for the
 * month on Home; added by mistake is not. It can go on the shopping list at the same time.
 */
function RemoveItem({
  item,
  disabled,
  onRemove,
  onDone,
  onError,
}: {
  item: InventoryItem
  disabled: boolean
  onRemove: (as?: RemovedAs) => Promise<void>
  onDone: () => void
  onError: (e: unknown) => void
}) {
  const { t } = useTranslation()
  const shopping = useShopping()
  const listed = useListed(item.name)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState<RemovedAs | 'mistake' | null>(null)
  const [toList, setToList] = useState(false)

  if (!asking) {
    return (
      <Button variant="ghost" className="text-warn" disabled={disabled} onClick={() => setAsking(true)}>
        {t('item.remove')}
      </Button>
    )
  }

  async function go(why: RemovedAs | 'mistake') {
    setBusy(why)
    try {
      await onRemove(why === 'mistake' ? undefined : why)
      // The list is a nice extra: a failure there doesn't undo the removal.
      if (toList && why !== 'mistake') await shopping.add([{ name: item.name }]).catch(() => {})
      onDone()
    } catch (e) {
      onError(e)
      setBusy(null)
    }
  }

  return (
    <div role="group" aria-label={t('item.remove')} className="flex flex-col gap-3 rounded-card border border-warn p-4">
      <p>{t('item.removeWhy', { name: item.name })}</p>
      {!listed && shopping.canEdit && (
        <label className="flex min-h-touch items-center gap-3">
          <input type="checkbox" checked={toList} onChange={(e) => setToList(e.target.checked)} className="size-5 accent-accent" />
          {t('item.alsoList')}
        </label>
      )}
      <Button variant="secondary" busy={busy === 'used'} disabled={busy !== null} onClick={() => void go('used')}>
        {t('item.usedUp')}
      </Button>
      <Button variant="secondary" className="border-warn text-warn" busy={busy === 'thrown'} disabled={busy !== null} onClick={() => void go('thrown')}>
        {t('item.thrownOut')}
      </Button>
      <Button variant="secondary" busy={busy === 'mistake'} disabled={busy !== null} onClick={() => void go('mistake')}>
        {t('item.mistake')}
      </Button>
      <Button variant="ghost" disabled={busy !== null} onClick={() => setAsking(false)}>
        {t('common.cancel')}
      </Button>
    </div>
  )
}
