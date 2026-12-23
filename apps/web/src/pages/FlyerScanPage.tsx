import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Disclosure } from '../components/Disclosure'
import { PageHeader } from '../components/PageHeader'
import { CameraIcon, ImageIcon } from '../components/icons'
import { LoadError } from '../components/LoadError'
import { Button, Spinner } from '../components/ui'
import { useServices } from '../services/ServicesContext'
import { MAX_FLYER_PAGES, ServiceError, type FlyerDeal, type Language, type Store } from '../services/types'
import { FLYER_MAX_SIDE, prepareImage } from '../lib/photos'
import { fromMemory, keepInMemory } from '../lib/memory'
import { cheapestDeals, setManualPrice } from '../lib/prices'
import { useOnline } from '../lib/online'
import { useCan, useMyHousehold } from '../state/household'
import { useShopping } from '../state/shopping'
import { useStores } from '../state/stores'

type Step = { kind: 'pick' } | { kind: 'reading' } | { kind: 'review'; deals: FlyerDeal[]; ended: number; ticked: Set<number> }

/** A read in flight: `send` reaches the screen, or what is kept in memory once it is left. */
type Run = { send: (step: Step, error?: string) => void }
/** A read or a review left before saving, shown again on return: its pages are already counted. */
type Unsaved = { step: Step; storeId: string; run?: Run }
const KEEP_MS = 2 * 3_600_000

/** The most list lines one reading compares with (the server refuses more). */
const MAX_LIST = 100

/**
 * Scan a flyer (A1, owner approval 2026-12-20): a photo or screenshot of a flyer page from one
 * chain; the AI reads the deals and matches them to the shopping list; the ones kept become that
 * chain's sale prices on this phone, until the flyer's last day. The pages are never saved.
 */
export function FlyerScanPage() {
  // Trying again is opening the screen again: the stores are asked for once more.
  const [attempt, setAttempt] = useState(0)
  return <FlyerScan key={attempt} onRetry={() => setAttempt((n) => n + 1)} />
}

function FlyerScan({ onRetry }: { onRetry: () => void }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { ai } = useServices()
  const { household } = useMyHousehold()
  const { editInventory } = useCan()
  const online = useOnline()
  const { items } = useShopping()
  const { stores, failed } = useStores(household.id)
  const memoryKey = `flyer:${household.id}`
  const [kept] = useState(() => fromMemory<Unsaved>(memoryKey, KEEP_MS))
  const [storeId, setStoreId] = useState<string | null>(kept?.storeId ?? null)
  const [step, setStep] = useState<Step>(kept?.step ?? { kind: 'pick' })
  const [error, setError] = useState<string | null>(null)
  const runRef = useRef<Run | undefined>(kept?.run)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)

  const language: Language = i18n.resolvedLanguage === 'fr-CA' ? 'fr-CA' : 'en'
  const locale = language === 'fr-CA' ? 'fr-CA' : 'en-CA'
  const money = useMemo(() => new Intl.NumberFormat(locale, { style: 'currency', currency: 'CAD' }), [locale])
  const day = useMemo(() => new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }), [locale])
  const toBuy = useMemo(() => [...new Set((items ?? []).filter((i) => !i.checked).map((i) => i.name))], [items])
  const store: Store | null = stores?.find((s) => s.id === storeId) ?? (stores?.length === 1 ? stores[0] : null)
  const canRead = online && editInventory && !!store

  /** What a run sends while the screen is open. */
  const show = useCallback((next: Step, message?: string) => {
    if (next.kind !== 'reading') runRef.current = undefined
    setStep(next)
    setError(message ?? null)
  }, [])

  const shownStore = store?.id
  useEffect(() => {
    keepInMemory(memoryKey, step.kind !== 'pick' && shownStore ? ({ step, storeId: shownStore, run: runRef.current } satisfies Unsaved) : null)
  }, [step, shownStore, memoryKey])
  useEffect(() => {
    const run = runRef.current
    if (run) run.send = show
    return () => {
      const run = runRef.current
      if (!run) return
      run.send = (next) => {
        const entry = fromMemory<Unsaved>(memoryKey, KEEP_MS)
        // Signed out or replaced meanwhile: nothing to keep.
        if (entry?.run !== run) return
        keepInMemory(memoryKey, next.kind === 'review' ? { step: next, storeId: entry.storeId } : null)
      }
    }
  }, [memoryKey, show])

  async function read(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])].slice(0, MAX_FLYER_PAGES)
    e.target.value = ''
    if (!files.length || !store) return
    setError(null)
    const run: Run = { send: show }
    runRef.current = run
    setStoreId(store.id)
    setStep({ kind: 'reading' })
    try {
      // The pages stay in memory only: resized, sent once, then dropped.
      const pages = await Promise.all(files.map((f) => prepareImage(f, FLYER_MAX_SIDE)))
      const { deals, ended } = await ai.readFlyer(household.id, pages, toBuy.slice(0, MAX_LIST), language)
      run.send({ kind: 'review', deals, ended, ticked: new Set(cheapestDeals(deals)) })
    } catch (err) {
      run.send({ kind: 'pick' }, t(`errors.${err instanceof ServiceError ? err.code : 'unknown'}`))
    }
  }

  function save() {
    if (step.kind !== 'review' || !store) return
    for (const i of step.ticked) {
      const d = step.deals[i]
      if (!d.listItem) continue
      setManualPrice(household.id, store.id, d.listItem, { price: d.price, size: d.per === 'kg' ? '1 kg' : d.size, onSale: true, from: 'flyer', until: d.until, startsOn: d.from })
    }
    keepInMemory(memoryKey, null)
    navigate('/prices', { replace: true })
  }

  const dealText = (d: FlyerDeal) =>
    [d.brand ? `${d.name} (${d.brand})` : d.name, d.size, t(d.per === 'kg' ? 'prices.perKg' : 'flyer.price', { price: money.format(d.price) })].filter(Boolean).join(' · ')
  const date = (d: string) => day.format(new Date(`${d}T12:00:00`))
  const datesText = (d: FlyerDeal) => [d.from && t('flyer.from', { date: date(d.from) }), d.until ? t('flyer.until', { date: date(d.until) }) : t('flyer.noUntil')].filter(Boolean).join(' · ')

  if (step.kind === 'review' && store) {
    const matched = step.deals.map((d, i) => [d, i] as const).filter(([d]) => d.listItem)
    const others = step.deals.filter((d) => !d.listItem)
    const count = [...step.ticked].filter((i) => step.deals[i].listItem).length
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={t('flyer.reviewTitle', { store: store.name })} backTo="/prices" />
        {step.ended > 0 && (
          <p role="status" className={step.deals.length ? 'text-sm text-muted' : 'rounded-card bg-card p-4'}>
            {t('flyer.ended', { count: step.ended })}
          </p>
        )}
        {matched.length === 0 && (step.deals.length > 0 || !step.ended) && (
          <p role="status" className="rounded-card bg-card p-4">
            {t(step.deals.length ? 'flyer.noneOnList' : 'flyer.noDeals')}
          </p>
        )}
        {matched.length > 0 && (
          <>
            <p className="text-sm text-muted">{t('flyer.reviewIntro')}</p>
            <ul className="flex flex-col gap-2" aria-label={t('flyer.onYourList')}>
              {matched.map(([d, i]) => (
                <li key={i}>
                  <label className="flex min-h-touch cursor-pointer items-start gap-3 rounded-card bg-card p-3">
                    <input
                      type="checkbox"
                      checked={step.ticked.has(i)}
                      onChange={(e) => {
                        const ticked = new Set(step.ticked)
                        if (e.target.checked) {
                          // One price per item and store: ticking one brand unticks the other.
                          matched.forEach(([o, j]) => o.listItem === d.listItem && ticked.delete(j))
                          ticked.add(i)
                        }
                        else ticked.delete(i)
                        setStep({ ...step, ticked })
                      }}
                      className="mt-1 size-6 shrink-0 accent-[var(--color-accent)]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{d.listItem}</span>
                      <span className="block text-sm">{dealText(d)}</span>
                      <span className="block text-xs text-muted">{datesText(d)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
        {others.length > 0 && (
          <Disclosure level={null} title={t('flyer.others', { count: others.length })} className="rounded-card bg-card px-4">
            <ul className="flex flex-col gap-1 text-sm">
              {others.map((d, i) => (
                <li key={i}>{dealText(d)}</li>
              ))}
            </ul>
          </Disclosure>
        )}
        <div className="flex flex-col gap-2">
          {matched.length > 0 && (
            <Button onClick={save} disabled={count === 0}>
              {t('flyer.save', { count })}
            </Button>
          )}
          <Button variant="secondary" onClick={() => setStep({ kind: 'pick' })}>
            {t('flyer.another')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('flyer.title')} backTo="/prices" />
      <p className="text-sm text-muted">{t('flyer.intro')}</p>

      {(!online || !editInventory) && (
        <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t(editInventory ? 'scan.offline' : 'roles.recipesOnly')}
        </p>
      )}

      {!stores ? (
        failed ? (
          <LoadError error={failed} onRetry={onRetry} />
        ) : (
          online && <Spinner className="self-center text-accent" />
        )
      ) : (
        <fieldset className="flex min-w-0 flex-col gap-1">
          <legend className="mb-2 font-semibold">{t('flyer.whichChain')}</legend>
          {stores.map((s) => (
            <label key={s.id} className="flex min-h-touch cursor-pointer items-center gap-3 rounded-card bg-card px-3 py-2">
              <input
                type="radio"
                name="flyer-chain"
                checked={store?.id === s.id}
                onChange={() => setStoreId(s.id)}
                className="size-5 shrink-0 accent-[var(--color-accent)]"
              />
              <span className="font-medium">{s.name}</span>
            </label>
          ))}
        </fieldset>
      )}

      {toBuy.length === 0 && <p className="text-sm text-muted">{t('flyer.emptyList')}</p>}

      {step.kind === 'reading' ? (
        <p role="status" className="flex items-center gap-3 rounded-card bg-card p-4">
          <Spinner className="text-accent" />
          {t('flyer.reading')}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <Button onClick={() => camera.current?.click()} disabled={!canRead}>
            <CameraIcon width={20} height={20} />
            {t('flyer.takePhoto')}
          </Button>
          <Button variant="secondary" onClick={() => gallery.current?.click()} disabled={!canRead}>
            <ImageIcon width={20} height={20} />
            {t('flyer.choose')}
          </Button>
          <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void read(e)} data-testid="flyer-camera" />
          <input ref={gallery} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void read(e)} data-testid="flyer-gallery" />
          <p className="text-xs text-muted">{t('flyer.privacy')}</p>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </div>
  )
}
