import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/EmptyState'
import { CameraIcon, ChevronRightIcon, TagIcon } from '../components/icons'
import { Disclosure } from '../components/Disclosure'
import { LoadError } from '../components/LoadError'
import { Button, Fold, Spinner, TextField } from '../components/ui'
import type { ShoppingItem, Store } from '../services/types'
import { withEstimates } from '../lib/priceEstimates'
import { byName } from '../lib/inventory'
import { buyingPlan, compare, GROCERYPULSE, manualPrice, parsePrice, priceHistory, priceInsight, quoteStale, quotesFor, setManualPrice, upcomingFlyer, type PriceInsight, type PriceQuote, type Quotes, type UnitPrice } from '../lib/prices'
import { shareText } from '../lib/share'
import { shoppingPictureUrl } from '../lib/foodPictures'
import { CITIES, parseDay, savedCity, saveCity, type City } from '../lib/grocerypulse'
import { useCan, useMyHousehold } from '../state/household'
import { useShopping } from '../state/shopping'
import { useStores } from '../state/stores'

/**
 * Price Check (M8, Spec section 7): what is left on the shopping list, its price at each of the
 * household's stores, the best price per item, each store's total, the cheapest single store and
 * what splitting the list saves. Prices are typed on this phone (docs/PRICES.md).
 */
export function PricesPage() {
  // Trying again is opening the screen again: the stores are asked for once more.
  const [attempt, setAttempt] = useState(0)
  return <PriceCheck key={attempt} onRetry={() => setAttempt((n) => n + 1)} />
}

function PriceCheck({ onRetry }: { onRetry: () => void }) {
  const { t, i18n } = useTranslation()
  const { household } = useMyHousehold()
  const { editInventory } = useCan()
  const { items } = useShopping()
  const { stores, failed } = useStores(household.id)
  const [quotes, setQuotes] = useState<Quotes | null>(null)
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState<{ item: ShoppingItem; store: Store } | null>(null)
  const [city, setCity] = useState<City | null>(savedCity)
  // With no city when the screen opens, the choice is near the top; it stays put once chosen.
  const [askCity] = useState(() => !savedCity())
  const [updating, setUpdating] = useState(false)
  const [openItems, setOpenItems] = useState<ReadonlySet<string>>(new Set())
  const [bulk, setBulk] = useState<Store | null>(null)
  const [shared, setShared] = useState<'copied' | 'failed' | null>(null)

  const locale = i18n.resolvedLanguage === 'fr-CA' ? 'fr-CA' : 'en-CA'
  const money = useMemo(() => new Intl.NumberFormat(locale, { style: 'currency', currency: 'CAD' }), [locale])
  const day = useMemo(() => new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }), [locale])
  const toBuy = useMemo(() => (items ?? []).filter((i) => !i.checked).sort((a, b) => byName(a, b)), [items])

  useEffect(() => {
    if (!stores) return
    let live = true
    // Prices first, then the estimates for stores GroceryPulse doesn't follow (2026-12-21).
    void quotesFor(household.id, stores, toBuy)
      .then((q) => {
        if (live) setQuotes(q)
        return withEstimates(household.id, stores, toBuy, q, savedCity())
      })
      .then((q) => live && setQuotes(q))
    return () => {
      live = false
    }
  }, [household.id, stores, toBuy, version])

  const result = useMemo(() => (stores && quotes ? compare(toBuy, stores, quotes) : null), [toBuy, stores, quotes])
  const plan = useMemo(() => (stores && quotes && result ? buyingPlan(toBuy, stores, quotes, result.best) : null), [toBuy, stores, quotes, result])
  // A price read online is shown: say what such prices are and where they come from (GroceryPulse's request, 2026-12-21).
  const online = Boolean(quotes && [...quotes.values()].some((byItem) => [...byItem.values()].some((q) => q && q.source !== 'manual' && !q.estimate)))
  const estimated = Boolean(quotes && [...quotes.values()].some((byItem) => [...byItem.values()].some((q) => q?.estimate)))

  async function sharePlan() {
    if (!plan) return
    // GroceryPulse's prices are marked and credited, with a link (its request, 2026-12-21).
    const lines = plan.stops.map((stop) => [`${stop.store.name} (${money.format(stop.total)})`, ...stop.items.map((l) => `- ${l.item.name}${l.item.quantity ? ` (${l.item.quantity})` : ''}: ${money.format(l.price)}${l.derived ? ' ≈' : l.estimate ? ' *' : ''}`)].join('\n'))
    if (plan.unpriced.length) lines.push(t('prices.planUnpriced', { items: plan.unpriced.map((i) => i.name).join(', ') }))
    if (plan.stops.some((s) => s.items.some((l) => l.estimate && !l.derived))) lines.push(t('prices.planEstimates', { url: GROCERYPULSE }))
    if (plan.stops.some((s) => s.items.some((l) => l.derived))) lines.push(t('prices.planDerived'))
    const title = t('prices.planTitle')
    const got = await shareText(title, `${title}\n\n${lines.join('\n\n')}`)
    setShared(got === 'copied' || got === 'failed' ? got : null)
  }

  const perUnit = (u: UnitPrice) => t(u.per === 'kg' ? 'prices.perKg' : u.per === 'L' ? 'prices.perL' : 'prices.perUnit', { price: money.format(u.value) })

  const saves = result?.saving != null && result.saving > 0

  const citySelect = (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{t('prices.cityLabel')}</span>
      <select
        value={city ?? ''}
        onChange={(e) => {
          const next = (e.target.value || null) as City | null
          saveCity(next)
          setCity(next)
          setVersion((v) => v + 1)
        }}
        className="min-h-touch rounded-pill border border-border bg-card-raised px-4 text-base text-text"
      >
        <option value="">{t('prices.noCity')}</option>
        {CITIES.map(([slug, name]) => (
          <option key={slug} value={slug}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
  const sourceNotes = (
    <>
      <p className="text-sm text-muted">{t('prices.onlineNote')}</p>
      <p className="text-sm text-muted">{t('prices.manualNote')}</p>
      {city && (
        <p className="text-xs text-muted">
          {t('prices.privacyNote')}{' '}
          <a href={GROCERYPULSE} target="_blank" rel="noopener noreferrer" className="text-accent underline">
            GroceryPulse.ca
          </a>
        </p>
      )}
    </>
  )
  const source = askCity ? (
    <section aria-label={t('prices.sourceTitle')} className="rounded-card border border-accent/40 bg-card px-4 pt-3">
      {citySelect}
      <Disclosure title={t('prices.sourceTitle')} titleClass="text-sm font-medium">
        {sourceNotes}
      </Disclosure>
    </section>
  ) : (
    <section aria-label={t('prices.sourceTitle')} className="rounded-card bg-card px-4">
      <Disclosure title={t('prices.sourceTitle')}>
        {citySelect}
        {sourceNotes}
      </Disclosure>
    </section>
  )

  if (items !== null && toBuy.length === 0) {
    return (
      <>
        <PageHeader title={t('pages.prices')} back />
        <EmptyState icon={<TagIcon width={48} height={48} />}>
          {t('empty.prices')}{' '}
          <Link to="/list" className="text-accent underline">
            {t('pages.list')}
          </Link>
        </EmptyState>
      </>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('pages.prices')} back />
      {askCity && source}

      {!stores && failed ? (
        <LoadError error={failed} onRetry={onRetry} />
      ) : !stores || !result ? (
        <Spinner className="self-center text-accent" />
      ) : stores.length === 0 ? (
        <div className="flex flex-col gap-3 rounded-card bg-card p-4">
          <p className="text-muted">{t('prices.noStores')}</p>
          <Link to="/more/stores" className="flex min-h-touch items-center justify-center rounded-pill border border-accent px-5 font-semibold text-accent">
            {t('prices.addStores')}
          </Link>
        </div>
      ) : (
        <>
          <section aria-labelledby="price-summary" className="flex flex-col gap-2 rounded-card bg-card p-4">
            <h2 id="price-summary" className="font-semibold">
              {t('prices.summary')}
            </h2>
            {!result.cheapestStore && <p>{t('prices.noCheapest')}</p>}
            <ul className="flex flex-col gap-1" aria-label={t('prices.totals')}>
              {result.totals.map((s) => (
                <li key={s.store.id} className="flex flex-wrap items-baseline gap-x-2">
                  <span className={result.cheapestStore?.store.id === s.store.id ? 'font-semibold' : ''}>{s.store.name}</span>{' '}
                  {result.cheapestStore?.store.id === s.store.id && (
                    <span className="rounded-pill bg-accent px-2 text-xs font-semibold text-on-accent">{t('prices.cheapestTag')}</span>
                  )}{' '}
                  {s.missing > 0 && <span className="text-sm text-muted">{t('prices.missing', { count: s.missing })}</span>}{' '}
                  <span className="ml-auto">{s.priced > 0 ? money.format(s.total) : '—'}</span>
                </li>
              ))}
            </ul>
            {saves && (
              <>
                <p>{t('prices.split', { total: money.format(result.split.total) })}</p>
                <p className="text-accent">{t('prices.saving', { amount: money.format(result.saving!) })}</p>
              </>
            )}
            {estimated && <p className="text-xs text-muted">{t('prices.estimatedNote')}</p>}
            {online && (
              <p className="text-xs text-muted">
                {t('prices.estimates')}{' '}
                <a href={GROCERYPULSE} target="_blank" rel="noopener noreferrer" className="text-accent underline">
                  GroceryPulse.ca
                </a>
              </p>
            )}
          </section>

          {plan && plan.stops.length > 1 && (
            <section aria-labelledby="price-plan" className="flex flex-col gap-2 rounded-card bg-card p-4">
              <h2 id="price-plan" className="font-semibold">
                {t('prices.plan')}
              </h2>
              {plan.stops.map((stop) => (
                <div key={stop.store.id}>
                  <h3 className="flex justify-between gap-2 font-medium">
                    <span>{stop.store.name}</span>{' '}
                    <span className="text-sm text-muted">{t('prices.planStop', { count: stop.items.length, total: money.format(stop.total) })}</span>
                  </h3>
                  <ul className="text-sm">
                    {stop.items.map((l) => (
                      <li key={l.item.id} className="flex justify-between gap-2">
                        <span>{l.item.name}</span>{' '}
                        <span>{l.derived ? `≈ ${money.format(l.price)}` : money.format(l.price)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {plan.unpriced.length > 0 && <p className="text-sm text-muted">{t('prices.planUnpriced', { items: plan.unpriced.map((i) => i.name).join(', ') })}</p>}
              <Button variant="secondary" onClick={() => void sharePlan()}>
                {t('prices.planShare')}
              </Button>
              {shared && (
                <p role="status" className="text-sm text-muted">
                  {t(shared === 'copied' ? 'shopping.shareCopied' : 'shopping.shareFailed')}
                </p>
              )}
            </section>
          )}

          <h2 className="font-semibold">{t('prices.items')}</h2>
          {!bulk && toBuy.map((item) => {
            const open = openItems.has(item.id)
            const bestIds = result.best.get(item.id) ?? []
            const lowest = bestIds.length ? (quotes?.get(bestIds[0])?.get(item.id) ?? null) : null
            // Only an old sale: shown with its warning, not as "No price".
            const oldSale = lowest ? null : cheapestShown(stores.map((s) => ({ store: s, quote: quotes?.get(s.id)?.get(item.id) ?? null })))
            const where = stores.filter((s) => bestIds.includes(s.id)).map((s) => s.name).join(', ')
            return (
              <section key={item.id} aria-labelledby={`price-item-${item.id}`} className="flex flex-col rounded-card bg-card px-4">
                {/* One row per item: its best price; the stores open below. */}
                <h3>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => {
                      setEditing(null)
                      setOpenItems((prev) => {
                        const next = new Set(prev)
                        if (!next.delete(item.id)) next.add(item.id)
                        return next
                      })
                    }}
                    className="flex min-h-touch w-full items-center gap-3 py-2 text-left"
                  >
                    <img src={shoppingPictureUrl(item.name)} alt="" width={32} height={32} draggable={false} loading="lazy" decoding="async" className="shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold wrap-anywhere">
                        <span id={`price-item-${item.id}`}>{item.name}</span>
                        {item.quantity && <span className="font-normal text-muted"> · {item.quantity}</span>}
                      </span>{' '}
                      <span className="block text-sm text-muted">
                        {lowest ? t('prices.itemBest', { price: `${lowest.estimate ? '≈ ' : ''}${money.format(lowest.price)}`, store: where }) : oldSale ? <span className="text-warn">{t('prices.itemOldSale', { price: money.format(oldSale.quote.price), store: oldSale.store.name })}</span> : t('prices.noPrice')}
                      </span>
                    </span>
                    <ChevronRightIcon width={20} height={20} className={`shrink-0 text-accent transition-transform ${open ? 'rotate-90' : ''}`} />
                  </button>
                </h3>
                {open && (
              <ul className="flex flex-col gap-1 pb-4">
                {stores.map((store) => {
                  const quote = quotes?.get(store.id)?.get(item.id) ?? null
                  const best = result.best.get(item.id)?.includes(store.id) ?? false
                  const value = result.bestValue.get(item.id)
                  const bestValue = value?.stores.includes(store.id) ? value.per : null
                  const open = editing?.item.id === item.id && editing.store.id === store.id
                  const soon = upcomingFlyer(household.id, store.id, item.name)
                  return (
                    <li key={store.id} className="flex flex-col">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setEditing(open ? null : { item, store })}
                        className={`flex min-h-touch items-center gap-2 rounded-card bg-card-raised px-3 py-2 text-left ${open ? 'rounded-b-none border border-b-0 border-accent' : ''}`}
                      >
                        <span className="min-w-0 flex-1">
                          {/* Spoken as "Change the price at Metro, …, $3.99, Best price": the visible text stays part of the name. */}
                          <span className="sr-only">{t(quote && !quote.estimate ? 'prices.changePrice' : 'prices.addPrice')}</span>{' '}
                          <span className="block font-medium">{store.name}</span>{' '}
                          {quote && (
                            <QuoteDetails
                              quote={quote}
                              insight={priceInsight(priceHistory(household.id, store.id, item.name), quote)}
                              day={day}
                              money={money}
                              perUnit={perUnit}
                            />
                          )}
                          {soon && <span className="block text-xs text-muted">{t('prices.flyerFrom', { date: day.format(new Date(`${soon}T12:00:00`)) })}</span>}
                        </span>{' '}
                        <span className="flex flex-col items-end">
                          <span className={quote ? 'font-semibold' : 'text-sm text-muted'}>{quote ? (quote.estimate ? `≈ ${money.format(quote.price)}` : money.format(quote.price)) : t('prices.noPrice')}</span>{' '}
                          {best && <span className="rounded-pill bg-accent px-2 text-xs font-semibold text-on-accent">{t('prices.best')}</span>}{' '}
                          {bestValue && <span className="rounded-pill border border-accent px-2 text-xs font-semibold text-accent">{t(`prices.bestPer.${bestValue}`)}</span>}
                        </span>
                      </button>
                      {open && (
                        <PriceForm
                          key={`${item.id}-${store.id}`}
                          householdId={household.id}
                          item={item}
                          store={store}
                          // An online price is not the person's: nothing to correct or remove, they type their own.
                          quote={quote?.source === 'manual' && !quote.estimate ? quote : null}
                          onDone={() => {
                            setEditing(null)
                            setVersion((v) => v + 1)
                          }}
                        />
                      )}
                    </li>
                  )
                })}
              </ul>
                )}
              </section>
            )
          })}

          <Fold id="price-update" title={t('prices.update')} open={updating || bulk !== null} onToggle={() => {
            setUpdating(!(updating || bulk !== null))
            setBulk(null)
          }}>
            {editInventory && (
              <Link to="/prices/flyer" className="flex min-h-touch items-center gap-3 rounded-card bg-card-raised px-4 py-3">
                <CameraIcon width={22} height={22} className="shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t('flyer.open')}</span>
                  <span className="block text-sm text-muted">{t('flyer.openHint')}</span>
                </span>
                <ChevronRightIcon width={20} height={20} className="shrink-0 text-muted" />
              </Link>
            )}
            <section aria-labelledby="price-by-store" className="flex flex-col gap-2">
              <h3 id="price-by-store" className="text-sm font-semibold text-muted">
                {t('prices.byStore')}
              </h3>
              <ul className="flex flex-wrap gap-2">
                {stores.map((store) => (
                  <li key={store.id}>
                    <button
                      type="button"
                      aria-pressed={bulk?.id === store.id}
                      aria-label={t('prices.byStoreOpen', { store: store.name })}
                      onClick={() => {
                        setEditing(null)
                        setUpdating(true)
                        setBulk(bulk?.id === store.id ? null : store)
                      }}
                      className={`flex min-h-touch items-center rounded-pill border px-4 ${bulk?.id === store.id ? 'border-accent bg-accent font-semibold text-on-accent' : 'border-border text-accent'}`}
                    >
                      {store.name}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            {bulk && (
              <StorePriceForm
                key={bulk.id}
                householdId={household.id}
                store={bulk}
                items={toBuy}
                quotes={quotes}
                money={money}
                onDone={(saved) => {
                  setBulk(null)
                  if (saved) setVersion((v) => v + 1)
                }}
              />
            )}
          <section aria-labelledby="store-sites">
            <h2 id="store-sites" className="mb-2 text-sm font-semibold text-muted">
              {t('prices.websites')}
            </h2>
            <ul className="flex flex-wrap gap-2">
              {stores
                .filter((s) => s.website)
                .map((s) => (
                  <li key={s.id}>
                    <a
                      href={s.website!}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t('prices.openSite', { name: s.name })}
                      className="flex min-h-touch items-center rounded-pill border border-border px-4 text-accent"
                    >
                      {s.name}
                    </a>
                  </li>
                ))}
            </ul>
          </section>
          </Fold>
        </>
      )}

      {!askCity && source}
    </div>
  )
}

function QuoteDetails({
  quote,
  insight,
  day,
  money,
  perUnit,
}: {
  quote: PriceQuote
  insight: PriceInsight
  day: Intl.DateTimeFormat
  money: Intl.NumberFormat
  perUnit: (u: UnitPrice) => string
}) {
  const { t } = useTranslation()
  const date = day.format(parseDay(quote.at))
  const stale = quoteStale(quote)
  const parts = [quote.size, quote.unitPrice && perUnit(quote.unitPrice), quote.onSale && t('prices.onSale')].filter(Boolean)
  const when = quote.estimate
    ? t(quote.estimate.percent === 0 ? 'prices.estimatedSame' : quote.estimate.percent < 0 ? 'prices.estimatedLess' : 'prices.estimatedMore', {
        percent: Math.abs(quote.estimate.percent),
        chain: quote.estimate.reference,
        count: quote.estimate.foods,
      })
    : quote.source !== 'manual'
      ? t('prices.online', { date })
      : quote.from === 'flyer' && quote.until
        ? t('prices.flyerUntil', { date: day.format(new Date(`${quote.until}T12:00:00`)) })
        : quote.from === 'flyer'
          ? t(stale ? 'prices.saleOld' : 'prices.fromFlyer', { date })
          : quote.from === 'receipt'
            ? t(stale ? 'prices.receiptOld' : 'prices.fromReceipt', { date })
            : t(!stale ? 'prices.entered' : quote.onSale ? 'prices.saleOld' : 'prices.old', { date })
  return (
    <>
      {parts.length > 0 && <span className="block text-sm">{parts.join(' · ')}</span>}{' '}
      <span className={`block text-xs ${quote.source === 'manual' && stale ? 'text-warn' : 'text-muted'}`}>{when}</span>{' '}
      {insight.usual !== null && (
        <span className={`block text-xs ${insight.below ? 'font-semibold text-ok' : 'text-muted'}`}>
          {insight.below ? t('prices.belowUsual', { percent: insight.below, price: money.format(insight.usual) }) : t('prices.usual', { price: money.format(insight.usual) })}
        </span>
      )}{' '}
      {insight.paid && (
        <span className="block text-xs text-muted">{t('prices.lastPaid', { price: money.format(insight.paid.price), date: day.format(new Date(insight.paid.at)) })}</span>
      )}
    </>
  )
}

/** The lowest price there is, one that competes with nothing included. */
function cheapestShown(list: { store: Store; quote: PriceQuote | null }[]) {
  const priced = list.flatMap(({ store, quote }) => (quote ? [{ store, quote }] : []))
  return priced.length ? priced.reduce((a, b) => (b.quote.price < a.quote.price ? b : a)) : null
}

function PriceForm({ householdId, item, store, quote, onDone }: { householdId: string; item: ShoppingItem; store: Store; quote: PriceQuote | null; onDone: () => void }) {
  const { t, i18n } = useTranslation()
  const fr = i18n.resolvedLanguage === 'fr-CA'
  const [price, setPrice] = useState(() => (quote ? (fr ? quote.price.toFixed(2).replace('.', ',') : quote.price.toFixed(2)) : ''))
  const [size, setSize] = useState(quote?.size ?? '')
  const [onSale, setOnSale] = useState(quote?.onSale ?? false)
  const [error, setError] = useState<string | null>(null)
  const id = `price-${item.id}-${store.id}`

  function save(e: FormEvent) {
    e.preventDefault()
    const value = parsePrice(price)
    if (value === null) {
      setError(t('prices.badPrice'))
      return
    }
    // Saved with the same price and tick, a flyer's or a receipt's price stays one, with its dates. An old one was
    // checked: it becomes a price typed today.
    const kept = quote && manualPrice(householdId, store.id, item.name)
    const unchanged = kept && kept.from && kept.from !== 'typed' && kept.price === value && kept.onSale === onSale && !quoteStale(kept) ? kept : null
    setManualPrice(householdId, store.id, item.name, { ...unchanged, price: value, size: size.trim().slice(0, 40) || null, onSale })
    onDone()
  }

  return (
    <form onSubmit={save} aria-label={t('prices.formTitle', { item: item.name, store: store.name })} className="flex flex-col gap-3 rounded-b-card border border-t-0 border-accent bg-card-raised p-3">
      <TextField id={`${id}-price`} label={t('prices.priceLabel')} value={price} inputMode="decimal" autoComplete="off" maxLength={10} onChange={(e) => setPrice(e.target.value)} error={error} autoFocus />
      <TextField id={`${id}-size`} label={t('prices.sizeLabel')} value={size} autoComplete="off" maxLength={40} onChange={(e) => setSize(e.target.value)} hint={t('prices.sizeHint')} />
      <label className="flex min-h-touch items-center gap-3">
        <input type="checkbox" checked={onSale} onChange={(e) => setOnSale(e.target.checked)} className="size-5 accent-accent" />
        {t('prices.onSaleLabel')}
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit">{t('common.save')}</Button>
        {quote && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setManualPrice(householdId, store.id, item.name, null)
              onDone()
            }}
          >
            {t('prices.remove')}
          </Button>
        )}
        <Button type="button" variant="secondary" onClick={onDone}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}

/** Every item's price at one store on one screen, for typing them from the flyer or a receipt. */
function StorePriceForm({ householdId, store, items, quotes, money, onDone }: { householdId: string; store: Store; items: ShoppingItem[]; quotes: Quotes | null; money: Intl.NumberFormat; onDone: (saved: boolean) => void }) {
  const { t, i18n } = useTranslation()
  const fr = i18n.resolvedLanguage === 'fr-CA'
  const show = (n: number) => (fr ? n.toFixed(2).replace('.', ',') : n.toFixed(2))
  const [rows, setRows] = useState(() =>
    items.map((item) => {
      const typed = manualPrice(householdId, store.id, item.name)
      return { item, typed, price: typed ? show(typed.price) : '', onSale: typed?.onSale ?? false }
    }),
  )
  const [bad, setBad] = useState<Set<string>>(new Set())

  function save(e: FormEvent) {
    e.preventDefault()
    const wrong = new Set(rows.filter((r) => r.price.trim() !== '' && parsePrice(r.price) === null).map((r) => r.item.id))
    setBad(wrong)
    if (wrong.size > 0) return
    for (const r of rows) {
      const value = r.price.trim() === '' ? null : parsePrice(r.price)
      if (value === null) {
        if (r.typed) setManualPrice(householdId, store.id, r.item.name, null)
      } else if (!r.typed || r.typed.price !== value || r.typed.onSale !== r.onSale) {
        // The size isn't shown here: another price may be for another size, so it isn't kept.
        const size = r.typed?.price === value ? r.typed.size : null
        setManualPrice(householdId, store.id, r.item.name, { price: value, size, onSale: r.onSale })
      }
    }
    onDone(true)
  }

  return (
    <form onSubmit={save} aria-labelledby="store-prices-title" className="flex flex-col gap-3 rounded-card border border-accent bg-card p-4">
      <h3 id="store-prices-title" className="font-semibold">
        {t('prices.storeFormTitle', { store: store.name })}
      </h3>
      <p className="text-sm text-muted">{t('prices.byStoreHint')}</p>
      {bad.size > 0 && (
        <p role="alert" className="text-sm text-warn">
          {t('prices.badPrices')}
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {rows.map((r, i) => {
          const online = quotes?.get(store.id)?.get(r.item.id)
          const id = `store-price-${r.item.id}`
          const update = (patch: Partial<(typeof rows)[number]>) => setRows((all) => all.map((x, j) => (j === i ? { ...x, ...patch } : x)))
          return (
            <li key={r.item.id} className="flex flex-col gap-1 rounded-card bg-card-raised p-3">
              <label htmlFor={id} className="font-medium">
                {r.item.name}
                {r.item.quantity && <span className="font-normal text-muted"> · {r.item.quantity}</span>}
              </label>
              {online && online.source !== 'manual' && <span className="text-xs text-muted">{t(online.estimate ? 'prices.estimateNow' : 'prices.onlineNow', { price: money.format(online.price) })}</span>}
              <div className="flex items-center gap-3">
                <input
                  id={id}
                  value={r.price}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={10}
                  aria-invalid={bad.has(r.item.id) || undefined}
                  placeholder={t('prices.priceLabel')}
                  onChange={(e) => update({ price: e.target.value })}
                  className={`min-h-touch w-32 rounded-card border bg-card px-4 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none ${bad.has(r.item.id) ? 'border-warn' : 'border-border'}`}
                />
                <label className="flex min-h-touch items-center gap-2 text-sm">
                  <input type="checkbox" checked={r.onSale} onChange={(e) => update({ onSale: e.target.checked })} className="size-5 accent-accent" />
                  {t('prices.onSaleLabel')}
                </label>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="submit">{t('prices.saveAll')}</Button>
        <Button type="button" variant="secondary" onClick={() => onDone(false)}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}
