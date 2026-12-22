import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { PhotoReview } from '../components/PhotoReview'
import { CameraIcon, ImageIcon } from '../components/icons'
import { Disclosure } from '../components/Disclosure'
import { Button, Segmented, Spinner } from '../components/ui'
import { AIErrorMessage } from '../components/AIErrorMessage'
import { MAX_PHOTOS_PER_SCAN, PARALLEL_REQUESTS, REQUESTS_PER_MINUTE, preparePhoto, runLimited } from '../lib/photos'
import { fromMemory, keepInMemory } from '../lib/memory'
import { mergeDetected, type ReviewItem } from '../lib/proposals'
import { useServices } from '../services/ServicesContext'
import { PHOTO_SOURCES, ServiceError, type PhotoSource, type ProposedItem } from '../services/types'
import { useInventory } from '../state/inventory'
import { aiLanguage } from '../lib/aiLanguage'
import { useMyHousehold } from '../state/household'

type Shot = { id: string; file: Blob; url: string; location: PhotoSource }

/** `unread`: photos whose request failed while others worked (their results are still shown). */
type Step =
  | { kind: 'capture' }
  | { kind: 'analyzing'; done: number; total: number; waiting?: boolean }
  | { kind: 'review'; items: ReviewItem[]; unread?: { count: number; reason: ServiceError } }

/** A review left before Confirm (Back, a tab), shown again on return: its photos are already counted. */
type Unfinished = { shots: Shot[]; step: Extract<Step, { kind: 'review' }> }
const KEEP_MS = 2 * 3_600_000

/** Photo → analysis → review (Spec section 5, feature 2). Photos are never stored. */
export function ScanPage() {
  const { t, i18n } = useTranslation()
  const householdId = useMyHousehold().household.id
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { ai } = useServices()
  const { canEdit, allowed } = useInventory()
  const startPlace = (PHOTO_SOURCES as readonly string[]).includes(params.get('in') ?? '') ? (params.get('in') as PhotoSource) : 'fridge'
  const [location, setLocation] = useState<PhotoSource>(startPlace)
  const sourceLabel = (s: PhotoSource) => (s === 'groceries' || s === 'receipt' ? t(`scan.${s}`) : t(`location.${s}`))
  const memoryKey = `scan:${householdId}`
  const [kept] = useState(() => fromMemory<Unfinished>(memoryKey, KEEP_MS))
  const [shots, setShots] = useState<Shot[]>(kept?.shots ?? [])
  const [step, setStep] = useState<Step>(kept?.step ?? { kind: 'capture' })
  const [error, setError] = useState<ServiceError | null>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const galleryInput = useRef<HTMLInputElement>(null)

  // Free the photo previews when leaving the screen, unless the review is kept for later.
  const shotsRef = useRef(shots)
  const left = useRef(false)
  useEffect(() => {
    shotsRef.current = shots
    keepInMemory(memoryKey, step.kind === 'review' ? ({ shots, step } satisfies Unfinished) : null)
  }, [shots, step, memoryKey])
  useEffect(() => {
    left.current = false
    return () => {
      left.current = true
      if (fromMemory<Unfinished>(memoryKey, KEEP_MS)?.shots !== shotsRef.current) shotsRef.current.forEach((s) => URL.revokeObjectURL(s.url))
    }
  }, [memoryKey])

  function addFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])].filter((f) => f.type.startsWith('image/'))
    e.target.value = '' // allow picking the same photo again
    setShots((prev) => [
      ...prev,
      ...files.slice(0, MAX_PHOTOS_PER_SCAN - prev.length).map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), location })),
    ])
  }

  /** A photo tagged with the wrong place (the choice above was still on another one). */
  function placeShot(id: string, place: PhotoSource) {
    setShots((prev) => prev.map((s) => (s.id === id ? { ...s, location: place } : s)))
  }

  function removeShot(id: string) {
    setShots((prev) => {
      const gone = prev.find((s) => s.id === id)
      if (gone) URL.revokeObjectURL(gone.url)
      return prev.filter((s) => s.id !== id)
    })
  }

  function retake() {
    shots.forEach((s) => URL.revokeObjectURL(s.url))
    setShots([])
    setError(null)
    setStep({ kind: 'capture' })
  }

  async function analyze() {
    setError(null)
    const total = shots.length
    setStep({ kind: 'analyzing', done: 0, total })
    const read: ProposedItem[][] = []
    const failures: ServiceError[] = []
    // Over the limit or offline: the photos not yet sent would fail the same way.
    let stop: ServiceError | null = null
    let done = 0
    let waiting = false
    await runLimited(
      shots.map((shot, n) => async () => {
        try {
          // Left the screen: the photos not sent yet don't count against today's.
          if (left.current) return
          if (stop) throw stop
          const prepared = await preparePhoto(shot.file, shot.location)
          const r = await ai.analyzePhotos(householdId, [prepared], aiLanguage(i18n.resolvedLanguage))
          // One photo per request: point each item at its photo in the whole scan.
          read[n] = r.items.map((it) => ({ ...it, photo: n }))
        } catch (e) {
          const reason = e instanceof ServiceError ? e : new ServiceError('unknown')
          if (reason.code === 'household_limit' || reason.code === 'network') stop ??= reason
          failures.push(reason)
        }
        done++
        setStep({ kind: 'analyzing', done, total, waiting })
      }),
      PARALLEL_REQUESTS,
      {
        perMinute: REQUESTS_PER_MINUTE,
        onWait: (w) => {
          if (w === waiting) return
          waiting = w
          setStep({ kind: 'analyzing', done, total, waiting })
        },
      },
    )
    if (left.current) return
    const results = read.filter(Boolean)
    if (results.length === 0) {
      setError(stop ?? failures[0] ?? new ServiceError('unknown'))
      setStep({ kind: 'capture' })
      return
    }
    // Photos that were read are kept even if others failed: their requests are already counted.
    const unread = failures.length > 0 ? { count: failures.length, reason: stop ?? failures[0] } : undefined
    const receiptPhotos = new Set(shots.flatMap((s, n) => (s.location === 'receipt' ? [n] : [])))
    const items = mergeDetected(results, receiptPhotos).map((it, i) => ({ ...it, key: `d${i}`, include: true, answered: false }))
    setStep({ kind: 'review', items, unread })
  }

  if (step.kind === 'review') {
    return (
      <PhotoReview
        items={step.items}
        photoUrls={shots.map((s) => s.url)}
        unread={step.unread}
        onChange={(items) => setStep({ ...step, items })}
        onRetake={retake}
        onSaved={(ticked) => {
          keepInMemory(memoryKey, null)
          navigate('/inventory', { replace: true, state: ticked.length ? { ticked } : null })
        }}
      />
    )
  }

  const analyzing = step.kind === 'analyzing'
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('scan.title')} back />

      {!canEdit && (
        <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t(allowed ? 'scan.offline' : 'roles.recipesOnly')}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <span className="font-medium" aria-hidden="true">
          {t('scan.where')}
        </span>
        <Segmented
          label={t('scan.where')}
          value={location}
          onChange={setLocation}
          disabled={analyzing}
          options={PHOTO_SOURCES.map((s) => ({ value: s, label: sourceLabel(s) }))}
        />
      </div>

      {location === 'receipt' && (
        <p role="note" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t('scan.receiptWarning')}
        </p>
      )}

      {shots.length > 0 && (
        <ul className="grid grid-cols-3 gap-2" aria-label={t('scan.photosLabel')}>
          {shots.map((s, i) => (
            <li key={s.id} className="relative flex flex-col overflow-hidden rounded-card bg-card">
              <img src={s.url} alt={t('scan.photoAlt', { n: i + 1, place: sourceLabel(s.location) })} className="aspect-square w-full object-cover" />
              {/* Each photo's place can be changed until Analyze. */}
              <select
                value={s.location}
                onChange={(e) => placeShot(s.id, e.target.value as PhotoSource)}
                disabled={analyzing}
                aria-label={t('scan.photoPlace', { n: i + 1 })}
                className="min-h-touch w-full min-w-0 truncate border-t border-border bg-card-raised px-1 text-sm text-text focus:border-accent focus:outline-none disabled:opacity-70"
              >
                {PHOTO_SOURCES.map((p) => (
                  <option key={p} value={p}>
                    {sourceLabel(p)}
                  </option>
                ))}
              </select>
              {!analyzing && (
                <button
                  type="button"
                  onClick={() => removeShot(s.id)}
                  aria-label={t('scan.removePhoto', { n: i + 1 })}
                  className="absolute top-0 right-0 flex size-touch items-center justify-center text-lg font-bold text-text [text-shadow:0_0_4px_#000]"
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {error && <AIErrorMessage error={error} />}

      {/* With photos, Analyze is the one filled button, right under them. */}
      {analyzing ? (
        <div role="status" className="flex items-center justify-center gap-3 py-2">
          <Spinner className="text-accent" />
          <span className="flex flex-col">
            {t('scan.analyzing', { done: step.done, total: step.total })}
            {step.waiting && <span className="text-sm text-muted">{t('scan.pacing')}</span>}
          </span>
        </div>
      ) : (
        shots.length > 0 && (
          <Button onClick={() => void analyze()} disabled={!canEdit}>
            {t('scan.analyze', { count: shots.length })}
          </Button>
        )
      )}

      {/* Side by side once there are photos; they stack when the words don't fit (French, 360 px). */}
      <div className={shots.length > 0 ? 'flex flex-wrap gap-2' : 'flex flex-col gap-2'}>
        <Button
          variant={shots.length > 0 ? 'secondary' : 'primary'}
          className="flex-auto px-3 whitespace-nowrap"
          onClick={() => cameraInput.current?.click()}
          disabled={analyzing || shots.length >= MAX_PHOTOS_PER_SCAN}
        >
          <CameraIcon width={20} height={20} />
          {t('scan.takePhoto')}
        </Button>
        <Button
          variant="secondary"
          className="flex-auto px-3 whitespace-nowrap"
          onClick={() => galleryInput.current?.click()}
          disabled={analyzing || shots.length >= MAX_PHOTOS_PER_SCAN}
        >
          <ImageIcon width={20} height={20} />
          {t('scan.choosePhotos')}
        </Button>
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={addFiles} data-testid="camera-input" />
        <input ref={galleryInput} type="file" accept="image/*" multiple className="hidden" onChange={addFiles} data-testid="gallery-input" />
      </div>

      {/* What makes the AI find the most food (golden-photo eval, 2026-12-18): close, labels readable. */}
      <section aria-labelledby="photo-tips" className="rounded-card bg-card px-4 text-sm">
        <Disclosure id="photo-tips" title={t('scan.tips.title')} titleClass="font-medium">
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>{location === 'groceries' || location === 'receipt' ? t(`scan.tips.${location}`) : t('scan.tips.shelf')}</li>
            <li>{t('scan.tips.labels')}</li>
            <li>{t('scan.tips.light')}</li>
            <li>{t('scan.tips.place', { max: MAX_PHOTOS_PER_SCAN })}</li>
          </ul>
        </Disclosure>
      </section>

      <p className="text-xs text-muted">{t('scan.privacy')}</p>

      <Link to="/inventory/new" className="self-center py-2 text-accent">
        {t('scan.addByHand')}
      </Link>
    </div>
  )
}
