import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PageHeader } from './PageHeader'
import { FoodIcon } from './FoodIcon'
import { EditIcon } from './icons'
import { Button, ConfirmAction, Segmented, SelectField, TextField } from './ui'
import { formatQuantity, parseQuantity } from '../lib/inventory'
import { changeReviewed, needsAnswer, noteTried, planPhotos, toCheck, type MatchedUpdate, type ReviewItem } from '../lib/proposals'
import { CATEGORIES, LOCATIONS, ServiceError, type Category, type InventoryItem, type ItemSuggestion } from '../services/types'
import { useInventory } from '../state/inventory'
import { ApplyError, useApplyOperations } from '../state/applyOperations'
import { useShopping } from '../state/shopping'
import { useTickBought } from '../state/tickBought'
import { useExactFoods } from '../state/exactFoods'
import { boughtLines } from '../lib/bought'
import { OldDate, pastItsDate } from './OldDate'
import { PhotoZoom } from './PhotoZoom'
import { PhotoReport } from './PhotoReport'
import { RenameSuggestion, useRenameCheck } from './RenameCheck'
import { useMyHousehold } from '../state/household'
import { useStores } from '../state/stores'
import { setManualPrice } from '../lib/prices'
import { readCache, writeCache } from '../lib/cache'
import { isWeightOrVolume, sameSize, type PackageSize } from '../lib/barcode'
import { usePackageSizes } from '../state/packageSizes'
import { joinNames } from '../lib/joinNames'
import type { ReceiptTally } from '../lib/receiptCount'
import type { ComponentProps } from 'react'
import type { TFunction } from 'i18next'

/** "$6.49" or "$1.74/kg": the price on the receipt. */
function paidText(price: NonNullable<ReviewItem['price']>, locale: string, t: TFunction): string {
  const amount = new Intl.NumberFormat(locale === 'fr-CA' ? 'fr-CA' : 'en-CA', { style: 'currency', currency: 'CAD' }).format(price.amount)
  return price.per === 'kg' ? t('review.pricePerKg', { price: amount }) : amount
}

type Props = {
  items: ReviewItem[]
  /** Photos that could not be read in this scan, and why. */
  unread?: { count: number; reason?: ServiceError }
  /** Analyzes the unread photos again; `retrying` while it does. */
  onRetryUnread?: () => void
  retrying?: boolean
  /** A receipt: every item read on it, to compare with the count it prints (null: no receipt). */
  receipt?: ReceiptTally | null
  photoUrls: string[]
  /** What was found in each photo, with Look again and Add food. */
  report: Omit<ComponentProps<typeof PhotoReport>, 'items' | 'disabled'>
  onChange: (items: ReviewItem[]) => void
  onRetake: () => void
  /** Confirm is going on, maybe since before this screen was left and opened again. */
  saving: boolean
  saveError: string | null
  /** Confirm starts; what it gives back is called at the end, even if the screen was left. */
  onSave: () => (r: SaveEnd) => void
}

/** All saved (`ticked`: shopping list lines ticked off because that food was bought), or what is left to save and why. */
export type SaveEnd = { left: null; ticked: string[] } | { left: ReviewItem[]; error: string }

/**
 * Review of what the AI saw: every item can be edited or left out, unsure items ask a
 * question, food that freezes well offers the freezer, and food already in the inventory is
 * proposed as an update (bought groceries add to it). Nothing is saved until Confirm (Spec
 * section 11, deviation 6).
 */
export function PhotoReview({ items, unread, onRetryUnread, retrying = false, receipt, photoUrls, report, onChange, onRetake, saving: busy, saveError: error, onSave }: Props) {
  const { t } = useTranslation()
  const { canEdit, items: inventory } = useInventory()
  const sizes = usePackageSizes(items)
  const apply = useApplyOperations()
  const shopping = useShopping()
  const tick = useTickBought()
  const exact = useExactFoods()
  // Photos are being read again: what they add must be in the list before Confirm.
  const reading = retrying || report.looking !== undefined
  const householdId = useMyHousehold().household.id
  const { stores } = useStores(householdId)
  // Receipt prices go to Price Check on this phone only, for the store the person picks.
  // The store picked last time is proposed again (on this phone only).
  const storeKey = `receipt-store:${householdId}`
  const [pickedStore, setPickedStore] = useState(() => readCache<string>(storeKey) ?? '')
  const priceStore = stores?.some((s) => s.id === pickedStore) ? pickedStore : ''
  const priced = items.filter((i) => i.include && i.price)

  // A new name (an answer or an edit) or a new place is a different item: it updates the item with
  // that name in that place, if no other reviewed item already does.
  const takenBy = (key: string) => new Set(items.flatMap((o) => (o.key !== key && o.include && o.matchId ? [o.matchId] : [])))
  const set = (key: string, patch: Partial<ReviewItem>) =>
    onChange(items.map((i) => (i.key === key ? changeReviewed(i, patch, inventory ?? [], takenBy(key)) : i)))
  // What Confirm will do, as each row says it.
  const plan = useMemo(() => planPhotos(items, inventory ?? []), [items, inventory])
  const included = items.filter((i) => i.include)
  const open = items.filter(needsAnswer).length
  // A name erased while editing: nothing to save under until one is typed.
  const unnamed = items.filter((i) => i.include && !i.name.trim()).length
  const badAmounts = included.some((i) => i.badAmount !== undefined)

  // “Next to check” floats over the bottom of the list: not while the row it goes to is in view.
  const nextKey = items.find(needsAnswer)?.key
  const nextInView = useInView(nextKey)

  /** Scrolls to the first item still waiting for an answer and puts focus on its first choice. */
  function goToNextQuestion() {
    const next = items.find(needsAnswer)
    const group = next && document.getElementById(`ask-${next.key}`)
    if (!group) return
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    // The whole row: its name, then the question and the photo.
    ;(group.closest('li') ?? group).scrollIntoView?.({ behavior: calm ? 'auto' : 'smooth', block: 'start' })
    group.querySelector<HTMLButtonElement>('button[data-choice]')?.focus({ preventScroll: true })
  }

  // Over every try: a Confirm that stops partway is finished by the next one.
  const ticked = useRef<string[]>([])
  /** Groceries photo: the list lines for food just bought are ticked off (a failure only skips one). */
  async function tickBought(saved?: string[]) {
    const bought = items.filter((i) => i.include && i.bought && (!saved || saved.includes(i.key)))
    ticked.current.push(...(await tick(bought)))
  }

  /** The receipt's prices, under the food's name and the list lines it covers (Price Check reads by line). */
  function keepPrices(saved?: string[]) {
    if (!priceStore) return
    for (const item of priced.filter((i) => !saved || saved.includes(i.key))) {
      const { amount, per } = item.price!
      // Lines already ticked in the store count too: Price Check keeps the price under their names.
      const lines = (shopping.items ?? []).map((l) => ({ ...l, checked: false }))
      const names = new Set([item.name, ...boughtLines(lines, [item], exact.names).map((l) => l.name)])
      for (const name of names) setManualPrice(householdId, priceStore, name, { price: amount, size: per === 'kg' ? '1 kg' : null, onSale: false, from: 'receipt' })
    }
  }

  async function confirm() {
    const end = onSave()
    try {
      await apply(plan.ops)
      // Prices are kept only once the change is saved: a failed Confirm leaves typed prices as they were.
      keepPrices()
      await tickBought()
      end({ left: null, ticked: ticked.current })
    } catch (e) {
      let left = items
      // What was saved leaves the list, so trying again does not save it twice; its price is kept now.
      if (e instanceof ApplyError) {
        keepPrices(e.saved)
        await tickBought(e.saved)
        // Frozen food already added to the freezer: only its fridge entry is left, never added twice.
        left = noteTried(items.filter((i) => !e.saved.includes(i.key)), e).map((i) => (e.half.includes(i.key) ? { ...i, joined: true, tried: undefined } : i))
      }
      const code = e instanceof ApplyError ? e.reason.code : e instanceof ServiceError ? e.code : 'unknown'
      end({ left, error: t(`errors.${code}`) })
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('review.title')} back />

      {unread && (
        <div className="flex flex-col gap-2 rounded-card border border-warn/60 p-3 text-sm">
          <p role="alert">
            {t('review.unread', { count: unread.count })} {unread.reason && t(`errors.${unread.reason.code}`)}
          </p>
          {onRetryUnread && (
            <Button variant="secondary" busy={retrying} disabled={!canEdit || busy || report.looking !== undefined} onClick={onRetryUnread}>
              {t('review.tryUnread', { count: unread.count })}
            </Button>
          )}
        </div>
      )}

      <PhotoReport {...report} items={items} disabled={!canEdit || busy || retrying} />

      {receipt && <ReceiptCount tally={receipt} />}

      {items.length === 0 ? (
        <p className="rounded-card bg-card p-4 text-muted">{t('review.nothingFound')}</p>
      ) : (
        <>
          <p className="text-muted">{t(items.some((i) => i.bought) ? 'review.introGroceries' : 'review.intro')}</p>
          <ul className="flex flex-col gap-2" aria-label={t('review.listLabel')}>
            {items.map((item) => (
              <ReviewRow key={item.key} item={item} photoUrl={photoUrls[item.photo]} sizes={sizes.get(item.key)} onChange={(p) => set(item.key, p)} update={plan.updates.get(item.key)} />
            ))}
          </ul>
          {open > 0 && (
            // Stays above the bottom bar while scrolling: jumps to the next item the AI asks about.
            // Hidden, not removed: the list doesn't move when it comes and goes.
            <div className={`sticky bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+8px)] z-[5] flex justify-center ${nextInView ? 'invisible' : ''}`}>
              <Button variant="secondary" onClick={goToNextQuestion} className="bg-bg shadow-lg">
                {t('review.nextQuestion', { count: open })}
              </Button>
            </div>
          )}
        </>
      )}

      {priced.length > 0 && (
        <section aria-labelledby="receipt-prices" className="flex flex-col gap-2 rounded-card bg-card p-3">
          <h2 id="receipt-prices" className="font-semibold">
            {t('review.pricesTitle', { count: priced.length })}
          </h2>
          <SelectField
            label={t('review.pricesStore')}
            value={priceStore}
            onChange={(e) => {
              setPickedStore(e.target.value)
              writeCache(storeKey, e.target.value)
            }}
            options={[{ value: '', label: t('review.pricesNone') }, ...(stores ?? []).map((st) => ({ value: st.id, label: st.name }))]}
          />
          <p className="text-sm text-muted">{t('review.pricesHint')}</p>
        </section>
      )}

      {open > 0 && (
        <p role="status" className="text-sm text-warn">
          {t('review.answerFirst', { count: open })}
        </p>
      )}
      {error && (
        <p role="alert" className="text-warn">
          {error}
        </p>
      )}

      {items.length > 0 && (
        // Once nothing is left to check, Confirm stays above the bottom bar (as "Next to check" does before).
        <div className={open > 0 ? 'flex flex-col' : 'sticky bottom-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+8px)] z-[5] flex flex-col rounded-pill bg-bg shadow-lg'}>
          <Button busy={busy} disabled={!canEdit || reading || open > 0 || unnamed > 0 || badAmounts || included.length === 0} onClick={() => void confirm()}>
            {t('review.confirm', { count: included.length })}
          </Button>
        </div>
      )}
      {items.length === 0 ? (
        <Button variant="secondary" onClick={onRetake} disabled={reading}>
          {t('review.retake')}
        </Button>
      ) : (
        // Retaking throws away what was found and fixed here: ask first.
        <ConfirmAction
          quiet
          label={t('review.retake')}
          question={t('review.retakeQuestion')}
          confirmLabel={t('review.retakeConfirm')}
          cancelLabel={t('common.cancel')}
          disabled={busy || reading}
          onConfirm={async () => onRetake()}
        />
      )}
    </div>
  )
}

/**
 * How many items were read on the receipt (owner request 2026-12-31): the list shows each food
 * once, this counts every article, so it can be compared with the count the receipt prints.
 */
function ReceiptCount({ tally }: { tally: ReceiptTally }) {
  const { t, i18n } = useTranslation()
  const same = tally.printed === tally.total
  const others = tally.others.map((o) => (o.units > 1 ? t('review.receiptOtherUnits', { name: o.name, units: o.units }) : o.name))
  return (
    <section aria-labelledby="receipt-count" className="flex flex-col gap-1 rounded-card bg-card p-3">
      <h2 id="receipt-count" className="font-semibold">
        {t('review.receiptCountTitle', { count: tally.total })}
      </h2>
      <p className={`text-sm ${tally.printed === null || same ? 'text-muted' : 'text-warn'}`}>
        {tally.printed === null ? t('review.receiptCountNotPrinted') : t(same ? 'review.receiptCountSame' : 'review.receiptCountDiffers', { printed: tally.printed })}
      </p>
      {others.length > 0 && <p className="text-sm text-muted">{t('review.receiptOthers', { names: joinNames(others, i18n.resolvedLanguage) })}</p>}
      {tally.cutTwice.length > 0 && <p className="text-sm text-muted">{t('review.receiptCutTwice', { count: tally.cutTwice.length, names: joinNames(tally.cutTwice, i18n.resolvedLanguage) })}</p>}
    </section>
  )
}

/**
 * Whether the row asking about this item shows above the bottom bar. True until that is known, so
 * the button doesn't flash over it; false where the browser can't tell.
 */
function useInView(key: string | undefined): boolean {
  const can = typeof IntersectionObserver === 'function'
  const [seen, setSeen] = useState<{ key: string; visible: boolean }>()
  useEffect(() => {
    const row = key === undefined ? null : document.getElementById(`ask-${key}`)?.closest('li')
    if (!can || !row) return
    const watch = new IntersectionObserver((entries) => setSeen({ key: key!, visible: entries.at(-1)!.isIntersecting }), { rootMargin: '0px 0px -80px 0px' })
    watch.observe(row)
    return () => watch.disconnect()
  }, [can, key])
  return can && (seen === undefined || seen.key !== key || seen.visible)
}

function ReviewRow({ item, photoUrl, sizes, update, onChange }: { item: ReviewItem; photoUrl?: string; sizes?: PackageSize[]; update?: MatchedUpdate; onChange: (p: Partial<ReviewItem>) => void }) {
  const { t, i18n } = useTranslation()
  const { items: inventory } = useInventory()
  const [editing, setEditing] = useState(false)
  const [qtyText, setQtyText] = useState(item.badAmount ?? (item.quantity === null ? '' : String(item.quantity)))
  // A name typed over the AI's: the rename check suggests a category and amount (owner request 2026-12-19).
  const [aiName] = useState(item.name)
  const rename = useRenameCheck(aiName, true)
  const suggestionRef = useRef<HTMLParagraphElement>(null)
  function applySuggestion(s: ItemSuggestion) {
    const patch: Partial<ReviewItem> = {}
    if (s.category) patch.category = s.category
    if (s.quantity !== undefined) {
      patch.quantity = s.quantity
      patch.badAmount = undefined
      patch.unit = s.unit ?? null
      setQtyText(String(s.quantity))
    }
    onChange(patch)
    rename.answer(true)
  }
  const locale = i18n.resolvedLanguage ?? 'en'
  const match = item.matchId ? inventory?.find((i) => i.id === item.matchId) : undefined
  /** Food there already: where it is and how much ("Freezer · 1 kg"; owner request 2026-12-23). */
  const there = (i: Pick<InventoryItem, 'location' | 'quantity' | 'unit'>) => [t(`location.${i.location}`), formatQuantity(i, locale)].filter(Boolean).join(' · ')
  // Bought food that keeps in the freezer: say where it goes (Spec section 6, freezer prompt).
  const chooseCold = item.include && item.bought && item.couldFreeze && item.location !== 'pantry' && !editing
  const asking = needsAnswer(item)
  const checking = asking && toCheck(item)
  const sure = Math.round(item.confidence * 100)
  const nameId = `name-${item.key}`
  // Opening the edit panel puts the cursor in the name with all of it selected: typing replaces it.
  useEffect(() => {
    if (!editing) return
    const input = document.getElementById(`edit-name-${item.key}`) as HTMLInputElement | null
    input?.focus({ preventScroll: true })
    input?.select()
    // Not behind the Confirm button that floats at the bottom.
    input?.scrollIntoView?.({ block: 'center' })
  }, [editing, item.key])

  return (
    <li className={`flex scroll-mt-4 flex-col gap-3 rounded-card bg-card p-3 ${asking ? 'border border-warn' : ''}`}>
      <div className="flex flex-wrap items-center gap-x-3">
        <input
          type="checkbox"
          checked={item.include}
          onChange={(e) => onChange({ include: e.target.checked })}
          aria-labelledby={nameId}
          className="size-6 shrink-0 accent-[var(--color-accent)]"
        />
        <span className={item.include ? '' : 'opacity-50'}>
          <FoodIcon category={item.category} name={item.name} canonicalName={item.canonicalName} size={28} />
        </span>
        <div className="min-w-[6rem] flex-1">
          <p id={nameId} className={`font-semibold wrap-anywhere ${item.include ? '' : 'text-muted line-through'}`}>
            {item.name}
          </p>
          {/* How sure the AI is (owner request 2026-12-19), coloured only when low: checked below. */}
          <p className="text-sm text-muted">
            {[formatQuantity(item, locale), t(`location.${item.location}`), item.price && paidText(item.price, locale, t)].filter(Boolean).join(' · ')}
            <span aria-hidden="true"> · </span>
            {item.added && <span>{t(item.added === 'hand' ? 'review.byHand' : 'review.byLook', { n: item.photo + 1 })}</span>}
            {item.added === 'look' && <span aria-hidden="true"> · </span>}
            {item.added !== 'hand' && (
              <span className={`whitespace-nowrap ${toCheck(item) && !item.answered ? 'text-warn' : ''}`}>{t('review.sure', { percent: sure })}</span>
            )}
          </p>
          {item.include && !item.bought && item.couldFreeze && item.location === 'fridge' && !editing && (
            <button
              type="button"
              onClick={() => onChange({ location: 'freezer', freezing: true })}
              aria-label={t('review.freezeItem', { name: item.name })}
              className="-mb-2 min-h-touch min-w-touch text-left text-sm text-muted underline"
            >
              {t('review.freezeShort')}
            </button>
          )}
        </div>
        {/* A pencil, as on the shopping list: the word took a third of the row from the name. */}
        <Button variant="ghost" className={`-mr-2 ml-auto shrink-0 ${editing ? 'px-3!' : 'size-touch px-0!'}`} onClick={() => setEditing((v) => !v)} aria-expanded={editing} aria-label={t(editing ? 'review.doneItem' : 'review.editItem', { name: item.name })}>
          {editing ? t('review.done') : <EditIcon width={18} height={18} />}
        </Button>
      </div>
      {/* Said on the closed row too: it is what holds Confirm. */}
      {item.badAmount !== undefined && item.include && !editing && <p className="text-sm text-warn">{t('item.quantityInvalid')}</p>}
      {item.freezing && update && (
        <p className="text-sm text-ok">
          {update.moves
            ? t('review.freezes', { name: update.existing.name, qty: formatQuantity(update.next, locale) || '—' })
            : t('review.addsTo', { name: update.existing.name, qty: there(update.existing), total: formatQuantity(update.next, locale) || '—' })}
        </p>
      )}
      {/* Bought food can replace the old one even when the amounts don't add up (1 lb, 450 g). */}
      {match && (update || item.bought) && !item.freezing && item.include && pastItsDate(match) && (
        <OldDate item={match} replaced={Boolean(update?.fresh)} onChange={(on) => onChange({ replaces: on ? match.id : undefined })} />
      )}
      {match && update && !update.fresh && !item.bought && !item.freezing && (
        <p className="text-sm text-ok">
          {t('review.updates', { name: match.name, qty: there(match) })}
        </p>
      )}
      {match && item.bought && update && !update.fresh && (
        <p className="text-sm text-ok">
          {t('review.addsTo', { name: match.name, qty: there(match), total: formatQuantity(update.next, locale) || '—' })}
        </p>
      )}
      {match && item.include && item.bought && !update && (
        <p className="text-sm text-muted">{t('review.savedApart', { name: match.name, qty: there(match) })}</p>
      )}
      {/* The AI estimated or left out a branded package's amount: the sizes it is sold in (Open Food Facts). */}
      {sizes && item.brand && (item.quantity === null || isWeightOrVolume(item.unit)) && item.include && !editing &&
        (item.quantity !== null && sizes.some((s) => sameSize(s, { quantity: item.quantity!, unit: item.unit! })) ? (
          <p className="text-sm text-ok">{t('review.sizeOk', { brand: item.brand })}</p>
        ) : (
          <div role="group" aria-label={t('review.sizesLabel', { name: item.name })} className="mt-1 flex flex-col gap-1">
            <p className="text-sm">{t('review.sizesSold', { brand: item.brand })}</p>
            <div className="flex flex-wrap gap-2">
              {sizes.map((s) => (
                <button
                  key={`${s.quantity}${s.unit}`}
                  type="button"
                  onClick={() => {
                    onChange({ quantity: s.quantity, unit: s.unit, badAmount: undefined })
                    setQtyText(String(s.quantity))
                  }}
                  className="min-h-touch rounded-pill bg-card-raised px-4"
                >
                  {formatQuantity(s, locale)}
                </button>
              ))}
            </div>
          </div>
        ))}

      {checking && (
        <div id={`ask-${item.key}`} className="flex flex-col gap-2" role="group" aria-label={t('review.checkLabel', { name: item.name })}>
          <p className="font-medium">{t('review.check', { percent: sure })}</p>
          {photoUrl && !editing && <PhotoZoom src={photoUrl} box={item.box} name={item.name} caption={t('review.checkLabel', { name: item.name })} />}
          <div className="flex flex-wrap gap-2">
            <button type="button" data-choice onClick={() => onChange({ answered: true })} className="min-h-touch rounded-pill bg-card-raised px-4">
              {t('review.itsRight')}
            </button>
            <button type="button" onClick={() => setEditing(true)} className="min-h-touch rounded-pill bg-card-raised px-4">
              {t('review.fixIt')}
            </button>
            <button type="button" onClick={() => onChange({ include: false })} className="min-h-touch rounded-pill px-4 text-muted">
              {t('review.notThere')}
            </button>
          </div>
        </div>
      )}

      {asking && !checking && (
        <div id={`ask-${item.key}`} className="flex flex-col gap-2" role="group" aria-label={item.question ?? ''}>
          <p className="font-medium">{item.question}</p>
          {photoUrl && !editing && <PhotoZoom src={photoUrl} box={item.box} name={item.name} caption={item.question} />}
          <div className="flex flex-wrap gap-2">
            {item.choices.map((c) => (
              <button
                key={c}
                type="button"
                data-choice
                onClick={() => onChange({ name: c, canonicalName: c.toLowerCase(), answered: true })}
                className="min-h-touch rounded-pill bg-card-raised px-4"
              >
                {c}
              </button>
            ))}
            <button type="button" data-choice onClick={() => setEditing(true)} className="min-h-touch rounded-pill bg-card-raised px-4">
              {t('review.somethingElse')}
            </button>
            <button type="button" onClick={() => onChange({ include: false })} className="min-h-touch rounded-pill px-4 text-muted">
              {t('review.skip')}
            </button>
          </div>
        </div>
      )}

      {chooseCold && (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium" aria-hidden="true">
            {t('review.whereKeep')}
          </span>
          <Segmented
            label={t('review.whereKeepLabel', { name: item.name })}
            value={item.location}
            onChange={(location) => onChange({ location })}
            options={(['fridge', 'freezer'] as const).map((l) => ({ value: l, label: t(`location.${l}`) }))}
          />
        </div>
      )}

      {editing && (
        <div className="flex flex-col gap-3 border-t border-border pt-3">
          {/* The photo the AI wasn't sure about stays in view while the name is typed, until Done. */}
          {(item.question || toCheck(item)) && photoUrl && (
            <PhotoZoom src={photoUrl} box={item.box} name={item.name} caption={item.question ?? t('review.checkLabel', { name: item.name })} />
          )}
          <TextField
            label={t('item.name')}
            id={`edit-name-${item.key}`}
            value={item.name}
            maxLength={120}
            onChange={(e) => onChange({ name: e.target.value, canonicalName: e.target.value.trim().toLowerCase(), answered: e.target.value.trim() !== '' })}
            onBlur={() => void rename.check({ name: item.name, category: item.category, quantity: item.quantity, unit: item.unit, location: item.location })}
          />
          <RenameSuggestion state={rename.state} onApply={applySuggestion} onKeep={() => rename.answer(false)} headingRef={suggestionRef} />
          <Segmented
            label={t('item.location')}
            value={item.location}
            onChange={(location) => onChange({ location })}
            options={LOCATIONS.map((l) => ({ value: l, label: t(`location.${l}`) }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label={t('item.quantity')}
              id={`edit-qty-${item.key}`}
              value={qtyText}
              inputMode="decimal"
              onChange={(e) => {
                setQtyText(e.target.value)
                const q = parseQuantity(e.target.value, item.unit)
                onChange(Number.isNaN(q) ? { badAmount: e.target.value } : { quantity: q, badAmount: undefined })
              }}
              error={item.badAmount !== undefined ? t('item.quantityInvalid') : null}
            />
            <TextField
              label={t('item.unit')}
              id={`edit-unit-${item.key}`}
              value={item.unit ?? ''}
              maxLength={20}
              onChange={(e) => {
                const unit = e.target.value || null
                // "1,250" typed before its unit: 1250 g, but 1.25 kg.
                const q = parseQuantity(qtyText, unit)
                onChange({ unit, ...(!Number.isNaN(q) && q !== parseQuantity(qtyText, item.unit) ? { quantity: q } : {}) })
              }}
            />
          </div>
          <SelectField
            label={t('item.category')}
            id={`edit-cat-${item.key}`}
            value={item.category}
            onChange={(e) => onChange({ category: e.target.value as Category })}
            options={CATEGORIES.map((c) => ({ value: c, label: t(`category.${c}`) }))}
          />
        </div>
      )}
    </li>
  )
}
