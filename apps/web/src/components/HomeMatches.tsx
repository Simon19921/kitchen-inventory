import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { countsFor } from '../lib/atHome'
import { formatQuantity, parseQuantity, unitText } from '../lib/inventory'
import { titleKey } from '../lib/recipes'
import { ServiceError, type InventoryItem, type RemovedAs } from '../services/types'
import { useExactFoods } from '../state/exactFoods'
import { useInventory } from '../state/inventory'
import { useShopping } from '../state/shopping'
import { ExpiryLabel } from './ExpiryLabel'
import { ChevronRightIcon } from './icons'
import { Button, TextField } from './ui'

/**
 * The line that says what is at home of a food the list asks for; tapped, it lists those foods, to
 * put the inventory right there, or to say that one of them isn't that food ("Pain fesse" is not
 * "Pain"), and to take that back (owner request 2026-12-23). Shopping list only.
 */
export function HomeMatches({
  asked,
  counted,
  others,
  line,
  lineId,
  tone,
  lineClass,
  status = false,
  after,
  onFinished,
  fallback,
}: {
  asked: string
  /** The food that counts for that name, and the food left out of it. */
  counted: readonly InventoryItem[]
  others: readonly InventoryItem[]
  /** What the line says of the counted food. */
  line: ReactNode
  lineId?: string
  tone: string
  lineClass: string
  /** The line is read out when it changes. */
  status?: boolean
  after?: ReactNode
  onFinished: (item: InventoryItem, as: RemovedAs) => void
  /** Where the focus goes when the line itself is gone. */
  fallback: () => void
}) {
  const { t } = useTranslation()
  const uid = useId()
  const { countOnlyAs, countAgain } = useExactFoods()
  const canExclude = useShopping().canEdit
  /** The name the list was opened for: another one typed closes it. */
  const [openFor, setOpenFor] = useState<string | null>(null)
  const [food, setFood] = useState<string | null>(null)
  /** A save that failed, and the name it was made under: another one typed hides it. */
  const [failed, setFailed] = useState<{ asked: string; text: string } | null>(null)
  const error = failed?.asked === asked ? failed.text : null
  const now = useRef(asked)
  useEffect(() => {
    now.current = asked
  }, [asked])

  const any = counted.length > 0 || others.length > 0
  const open = any && openFor === asked
  const text = counted.length > 0 ? line : others.length > 0 ? t('atHome.notCountedLine', { names: [...new Set(others.map((i) => i.name))].join(', ') }) : null
  const toggleId = `${uid}-line`
  const panelId = `${uid}-panel`
  const rowId = (id: string) => `${uid}-food-${id}`
  const againId = (id: string) => `${uid}-again-${id}`

  /** After what had the focus is gone: the first of these still there. */
  function focusOn(...ids: string[]) {
    requestAnimationFrame(() => {
      const there = ids.map((id) => document.getElementById(id)).find(Boolean)
      if (there) there.focus()
      else fallback()
    })
  }

  /** `back`: where the focus goes if the save fails and the food returns there. */
  function save(done: Promise<void>, back: string) {
    done.catch((e: unknown) => {
      setFailed({ asked, text: t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`) })
      if (now.current === asked) focusOn(back, toggleId)
    })
  }

  const toggle = text !== null && (
    <button
      id={toggleId}
      type="button"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      onClick={() => {
        setOpenFor(open ? null : asked)
        setFood(null)
        setFailed(null)
      }}
      className={`flex min-h-touch max-w-full items-center gap-1 text-left text-sm ${tone} ${lineClass}`}
    >
      <span id={lineId} className={`min-w-0 wrap-anywhere ${tone}`}>
        {text}
      </span>
      <ChevronRightIcon width={16} height={16} className={`shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} />
    </button>
  )

  return (
    <div className={toggle || after ? 'flex flex-wrap items-center gap-x-3' : 'contents'}>
      {status ? (
        <p role="status" className={toggle ? 'max-w-full min-w-0' : 'sr-only'}>
          {toggle}
        </p>
      ) : (
        toggle
      )}
      {after}
      {open && (
        <div id={panelId} className="mb-2 flex w-full basis-full flex-col gap-2 rounded-card border border-border bg-bg px-3 py-2">
          {counted.length > 0 && (
            <ul className="divide-y divide-border" aria-label={t('atHome.foods', { name: asked })}>
              {counted.map((item) => (
                <li
                  key={item.id}
                  onKeyDown={(e) => {
                    if (e.key !== 'Escape' || food !== item.id) return
                    setFood(null)
                    focusOn(rowId(item.id))
                  }}
                >
                  <button
                    id={rowId(item.id)}
                    type="button"
                    aria-expanded={food === item.id}
                    onClick={() => {
                      setFailed(null)
                      setFood(food === item.id ? null : item.id)
                    }}
                    className="flex min-h-touch w-full items-center gap-2 py-1 text-left"
                  >
                    <FoodLine item={item} />
                    <ChevronRightIcon width={16} height={16} className={`shrink-0 text-muted transition-transform ${food === item.id ? 'rotate-90' : ''}`} />
                  </button>
                  {food === item.id && (
                    <FoodActions
                      item={item}
                      // Saying it is only that food makes no sense when that is what is asked.
                      canSetApart={!countsFor(asked, item.name, [item.name]) && titleKey(item.name) !== ''}
                      onSaved={() => {
                        setFood(null)
                        focusOn(rowId(item.id), toggleId)
                      }}
                      onFinished={(as) => {
                        setFood(null)
                        onFinished(item, as)
                      }}
                      onSetApart={() => {
                        setFailed(null)
                        setFood(null)
                        save(countOnlyAs(item.name), rowId(item.id))
                        focusOn(againId(item.id), toggleId)
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {others.length > 0 && (
            <div>
              <p id={`${uid}-others`} className="text-sm font-semibold text-muted">
                {t('atHome.notCounted')}
              </p>
              <ul className="divide-y divide-border" aria-labelledby={`${uid}-others`}>
                {others.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-x-2 py-1">
                    <span id={`${againId(item.id)}-food`} className="flex min-w-[8rem] flex-1">
                      <FoodLine item={item} />
                    </span>
                    <Button
                      id={againId(item.id)}
                      variant="ghost"
                      className="ml-auto px-2! text-sm font-semibold"
                      disabled={!canExclude}
                      aria-describedby={`${againId(item.id)}-food`}
                      onClick={() => {
                        setFailed(null)
                        save(countAgain(item.name), againId(item.id))
                        focusOn(rowId(item.id), toggleId)
                      }}
                    >
                      {t('atHome.countAgain')}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="w-full text-sm text-warn">
          {error}
        </p>
      )}
    </div>
  )
}

/** Name, then place, amount and date. */
function FoodLine({ item }: { item: InventoryItem }) {
  const { t, i18n } = useTranslation()
  const amount = formatQuantity(item, i18n.resolvedLanguage ?? 'en')
  return (
    <span className="min-w-0 flex-1 wrap-anywhere">
      <span className="block">{item.name}</span>
      <span className="block text-sm text-muted">
        {t(`location.${item.location}`)}
        {amount && ` · ${amount}`}
        {' · '}
        <ExpiryLabel item={item} />
      </span>
    </span>
  )
}

/** A food opened in place: its amount, finished, its full page, and "only under its own name". */
function FoodActions({
  item,
  canSetApart,
  onSaved,
  onFinished,
  onSetApart,
}: {
  item: InventoryItem
  canSetApart: boolean
  onSaved: () => void
  onFinished: (as: RemovedAs) => void
  onSetApart: () => void
}) {
  const { t, i18n } = useTranslation()
  const { update, remove, canEdit, allowed } = useInventory()
  const canExclude = useShopping().canEdit
  const language = i18n.resolvedLanguage ?? 'en'
  const uid = useId()
  const inBox = (quantity: number | null) => (quantity === null ? '' : String(quantity).replace('.', language.startsWith('fr') ? ',' : '.'))
  /** As the food was opened: the other phone may change it meanwhile. */
  const [opened, setOpened] = useState({ quantity: item.quantity, unit: item.unit })
  const [amount, setAmount] = useState(() => inBox(item.quantity))
  const [busy, setBusy] = useState<RemovedAs | 'save' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const unit = unitText(item.unit, language)

  async function run(what: RemovedAs | 'save', action: () => Promise<void>) {
    setBusy(what)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
      setBusy(null)
    }
  }

  const finish = (as: RemovedAs) =>
    void run(as, async () => {
      await remove(item.id, as)
      onFinished(as)
    })

  function saveAmount(e: FormEvent) {
    e.preventDefault()
    if (item.quantity !== opened.quantity || item.unit !== opened.unit) {
      // The number typed was for the amount seen, maybe in another unit.
      setOpened({ quantity: item.quantity, unit: item.unit })
      setAmount(inBox(item.quantity))
      return setError(t('atHome.changed'))
    }
    const quantity = parseQuantity(amount, item.unit)
    if (Number.isNaN(quantity)) return setError(t('item.quantityInvalid'))
    if (quantity === opened.quantity) return onSaved()
    // None left: finished, with its Undo, not a food at 0 that no line shows.
    if (quantity === 0) return finish('used')
    void run('save', async () => {
      await update(item.id, { quantity })
      onSaved()
    })
  }

  return (
    <div role="group" aria-label={item.name} className="flex flex-col gap-2 pb-3">
      {allowed && (
        <>
          <form onSubmit={saveAmount} className="flex flex-wrap items-end gap-2">
            <div className="min-w-[5rem] flex-1">
              <TextField
                id={`${uid}-amount`}
                label={unit ? t('atHome.amountIn', { unit }) : t('item.quantity')}
                value={amount}
                inputMode="decimal"
                autoComplete="off"
                disabled={!canEdit}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full"
              />
            </div>
            <Button type="submit" variant="secondary" className="px-4!" busy={busy === 'save'} disabled={!canEdit || busy !== null}>
              {t('common.save')}
            </Button>
          </form>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" className="flex-auto px-2! whitespace-nowrap" busy={busy === 'used'} disabled={!canEdit || busy !== null} onClick={() => finish('used')}>
              {t('item.usedUp')}
            </Button>
            <Button variant="secondary" className="flex-auto border-warn px-2! whitespace-nowrap text-warn" busy={busy === 'thrown'} disabled={!canEdit || busy !== null} onClick={() => finish('thrown')}>
              {t('item.thrownOut')}
            </Button>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
      {canSetApart && (
        <div>
          <Button variant="ghost" className="justify-start px-0! text-left text-sm font-semibold wrap-anywhere" disabled={!canExclude || busy !== null} aria-describedby={`${uid}-apart`} onClick={onSetApart}>
            {t('atHome.countsOnly', { name: item.name })}
          </Button>
          <p id={`${uid}-apart`} className="text-sm text-muted">
            {t('atHome.countsOnlyHint', { name: item.name })}
          </p>
        </div>
      )}
      <Link to={`/inventory/${item.id}`} className="flex min-h-touch items-center self-start text-sm font-semibold text-accent">
        {t('atHome.fullPage')}
      </Link>
    </div>
  )
}
