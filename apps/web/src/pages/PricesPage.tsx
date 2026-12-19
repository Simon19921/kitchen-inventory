import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/EmptyState'
import { ChevronRightIcon, TagIcon } from '../components/icons'
import { Button, Spinner, TextField } from '../components/ui'
import type { ShoppingItem, Store } from '../services/types'
import { compare, GROCERYPULSE, isStale, parsePrice, quotesFor, setManualPrice, type PriceQuote, type Quotes, type UnitPrice } from '../lib/prices'
import { CITIES, savedCity, saveCity, type City } from '../lib/grocerypulse'
import { useMyHousehold } from '../state/household'
import { useShopping } from '../state/shopping'
import { useStores } from '../state/stores'

/**
 * Price Check (M8, Spec section 7): what is left on the shopping list, its price at each of the
 * household's stores, the best price per item, each store's total, the cheapest single store and
 * what splitting the list saves. Prices are typed on this phone (docs/PRICES.md).
 */
export function PricesPage() {
  const { t, i18n } = useTranslation()
  const { household } = useMyHousehold()
  const { items } = useShopping()
  const { stores } = useStores(household.id)
  const [quotes, setQuotes] = useState<Quotes | null>(null)
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState<{ item: ShoppingItem; store: Store } | null>(null)
  const [city, setCity] = useState<City | null>(savedCity)

  const locale = i18n.resolvedLanguage === 'fr-CA' ? 'fr-CA' : 'en-CA'
  const money = useMemo(() => new Intl.NumberFormat(locale, { style: 'currency', currency: 'CAD' }), [locale])
  const day = useMemo(() => new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }), [locale])
  const toBuy = useMemo(() => (items ?? []).filter((i) => !i.checked), [items])

  useEffect(() => {
    if (!stores) return
    let live = true
    void quotesFor(household.id, stores, toBuy).then((q) => live && setQuotes(q))
    return () => {
      live = false
    }
  }, [household.id, stores, toBuy, version])

  const result = useMemo(() => (stores && quotes ? compare(toBuy, stores, quotes) : null), [toBuy, stores, quotes])

  const perUnit = (u: UnitPrice) => t(u.per === 'kg' ? 'prices.perKg' : u.per === 'L' ? 'prices.perL' : 'prices.perUnit', { price: money.format(u.value) })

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
      {/* Open until a city is chosen; then one line, so the prices come first. */}
      <details open={!city} aria-labelledby="prices-source" className="group flex flex-col gap-2 rounded-card border border-accent/40 bg-card p-4">
        <summary className="flex min-h-touch cursor-pointer items-center justify-between gap-2 font-semibold">
          <span>
            <span id="prices-source">{t('prices.sourceTitle')}</span>
            {city && <span className="block text-sm font-normal text-muted">{CITIES.find(([slug]) => slug === city)?.[1]}</span>}
          </span>
          <ChevronRightIcon width={20} height={20} className="shrink-0 text-muted transition-transform group-open:rotate-90" />
        </summary>
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-sm text-muted">{t('prices.onlineNote')}</p>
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
          <p className="text-sm text-muted">{t('prices.manualNote')}</p>
          {city && (
            <p className="text-xs text-muted">
              {t('prices.privacyNote')}{' '}
              <a href={GROCERYPULSE} target="_blank" rel="noopener noreferrer" className="text-accent underline">
                GroceryPulse.ca
              </a>
            </p>
          )}
        </div>
      </details>

      {!stores || !result ? (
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
            <p className="font-semibold">
              {result.cheapestStore ? t('prices.cheapest', { store: result.cheapestStore.store.name, total: money.format(result.cheapestStore.total) }) : t('prices.noCheapest')}
            </p>
            {result.split.priced > 0 && (
              <p>
                {result.split.priced === toBuy.length
                  ? t('prices.split', { total: money.format(result.split.total) })
                  : t('prices.splitPartial', { total: money.format(result.split.total), count: toBuy.length - result.split.priced })}
              </p>
            )}
            {result.saving !== null && <p className="text-accent">{result.saving > 0 ? t('prices.saving', { amount: money.format(result.saving) }) : t('prices.noSaving')}</p>}
            <h3 className="mt-2 text-sm font-semibold text-muted">{t('prices.totals')}</h3>
            <ul className="flex flex-col gap-1">
              {result.totals.map((s) => (
                <li key={s.store.id} className="flex justify-between gap-2">
                  <span>{s.store.name}</span>
                  <span className="text-right">
                    {s.priced > 0 ? money.format(s.total) : '—'}
                    {s.missing > 0 && <span className="block text-sm text-muted">{t('prices.missing', { count: s.missing })}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <h2 className="font-semibold">{t('prices.items')}</h2>
          {toBuy.map((item) => (
            <section key={item.id} aria-labelledby={`price-item-${item.id}`} className="flex flex-col gap-2 rounded-card bg-card p-4">
              <h3 id={`price-item-${item.id}`} className="font-semibold">
                {item.name}
                {item.quantity && <span className="font-normal text-muted"> · {item.quantity}</span>}
              </h3>
              <ul className="flex flex-col gap-1">
                {stores.map((store) => {
                  const quote = quotes?.get(store.id)?.get(item.id) ?? null
                  const best = result.best.get(item.id)?.includes(store.id) ?? false
                  const open = editing?.item.id === item.id && editing.store.id === store.id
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
                          <span className="sr-only">{t(quote ? 'prices.changePrice' : 'prices.addPrice')}</span>{' '}
                          <span className="block font-medium">{store.name}</span>{' '}
                          {quote && <QuoteDetails quote={quote} day={day} perUnit={perUnit} />}
                        </span>{' '}
                        <span className="flex flex-col items-end">
                          <span className={quote ? 'font-semibold' : 'text-sm text-muted'}>{quote ? money.format(quote.price) : t('prices.noPrice')}</span>{' '}
                          {best && <span className="rounded-pill bg-accent px-2 text-xs font-semibold text-on-accent">{t('prices.best')}</span>}
                        </span>
                      </button>
                      {open && (
                        <PriceForm
                          key={`${item.id}-${store.id}`}
                          householdId={household.id}
                          item={item}
                          store={store}
                          quote={quote}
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
            </section>
          ))}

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
        </>
      )}
    </div>
  )
}

function QuoteDetails({ quote, day, perUnit }: { quote: PriceQuote; day: Intl.DateTimeFormat; perUnit: (u: UnitPrice) => string }) {
  const { t } = useTranslation()
  const date = day.format(new Date(quote.at))
  const parts = [quote.size, quote.unitPrice && perUnit(quote.unitPrice), quote.onSale && t('prices.onSale')].filter(Boolean)
  return (
    <>
      {parts.length > 0 && <span className="block text-sm">{parts.join(' · ')}</span>}{' '}
      {quote.source === 'manual' ? (
        <span className={`block text-xs ${isStale(quote.at) ? 'text-warn' : 'text-muted'}`}>{t(isStale(quote.at) ? 'prices.old' : 'prices.entered', { date })}</span>
      ) : (
        <span className="block text-xs text-muted">{t('prices.online', { date })}</span>
      )}
    </>
  )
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
    setManualPrice(householdId, store.id, item.name, { price: value, size: size.trim().slice(0, 40) || null, onSale })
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
