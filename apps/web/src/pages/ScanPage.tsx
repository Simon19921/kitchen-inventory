import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { PhotoReview, type SaveEnd } from '../components/PhotoReview'
import { CameraIcon, ImageIcon } from '../components/icons'
import { Disclosure } from '../components/Disclosure'
import { Button, Segmented, Spinner } from '../components/ui'
import { AIErrorMessage } from '../components/AIErrorMessage'
import { MAX_PHOTOS_PER_SCAN, PARALLEL_REQUESTS, REQUESTS_PER_MINUTE, preparePhoto, runLimited } from '../lib/photos'
import { fromMemory, keepInMemory, onClearMemory } from '../lib/memory'
import { foundByRetry, mergeDetected, type ReviewItem } from '../lib/proposals'
import { addByHand, listedIn } from '../lib/photoReport'
import { othersOf, receiptTally, shownRead } from '../lib/receiptCount'
import type { Look } from '../components/PhotoReport'
import { useServices } from '../services/ServicesContext'
import { PHOTO_SOURCES, ServiceError, type PhotoSource, type ProposedItem, type ReceiptRead } from '../services/types'
import { useInventory } from '../state/inventory'
import { aiLanguage } from '../lib/aiLanguage'
import { useMyHousehold } from '../state/household'

type Shot = { id: string; file: Blob; url: string; location: PhotoSource }

/** `unread`: photos not read while others were (their results are still shown), by place in `shots`. */
type Unread = { shots: number[]; reason?: ServiceError }
/** For the photo report, by photo: packages not recognized, the last look again, the one going on.
 *  `receipts`: what each receipt photo said besides its food (a review kept from before may have none). */
type Report = { unnamed: Record<number, number>; receipts?: Record<number, ReceiptRead>; looks: Record<number, Look>; looking?: number }
/** `read`: the items as the AI gave them, before any change here: what a second try compares with. */
type Step =
  | { kind: 'capture'; error?: ServiceError }
  | { kind: 'analyzing'; done: number; total: number; waiting?: boolean }
  | { kind: 'review'; items: ReviewItem[]; read: ProposedItem[]; unread?: Unread; retrying?: boolean } & Report

/** An analysis in flight: `send` reaches the screen, or what is kept in memory once it is left. */
type Run = { stopped: boolean; over?: boolean; stop: () => void; send: (update: (s: Step) => Step) => void }

/** An analysis or a review left before Confirm (Back, a tab), shown again on return: its photos are already counted. */
type Unfinished = { shots: Shot[]; step: Step; run?: Run; save?: Save; saveError?: string | null }

/** Confirm going on: `end` reaches the screen, or what is kept in memory once it is left. */
type Save = { end: (r: SaveEnd) => void }
const endsWith = (save: Save, end: Save['end']) => {
  save.end = end
}
const KEEP_MS = 2 * 3_600_000

// Previews kept with a review: freed when it is dropped by sign-out or age, not only by the screen.
const held = new Map<string, Shot[]>()
const free = (shots: Shot[] = []) => shots.forEach((s) => URL.revokeObjectURL(s.url))
onClearMemory(() => {
  held.forEach(free)
  held.clear()
})

/** Photo → analysis → review (Spec section 5, feature 2). Photos are never stored. */
export function ScanPage() {
  const { t, i18n } = useTranslation()
  const householdId = useMyHousehold().household.id
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { ai } = useServices()
  const { canEdit, allowed, items: inventory } = useInventory()
  const startPlace = (PHOTO_SOURCES as readonly string[]).includes(params.get('in') ?? '') ? (params.get('in') as PhotoSource) : 'fridge'
  const [location, setLocation] = useState<PhotoSource>(startPlace)
  const sourceLabel = (s: PhotoSource) => (s === 'groceries' || s === 'receipt' ? t(`scan.${s}`) : t(`location.${s}`))
  const memoryKey = `scan:${householdId}`
  const [kept] = useState(() => fromMemory<Unfinished>(memoryKey, KEEP_MS))
  const [shots, setShots] = useState<Shot[]>(kept?.shots ?? [])
  const [step, setStep] = useState<Step>(kept?.step ?? { kind: 'capture' })
  const runRef = useRef<Run | undefined>(kept?.run)
  const [save, setSave] = useState<Save | undefined>(kept?.save)
  const [saveError, setSaveError] = useState<string | null>(kept?.saveError ?? null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const galleryInput = useRef<HTMLInputElement>(null)

  // Free the photo previews when leaving the screen, unless the review is kept for later.
  const shotsRef = useRef(shots)
  useEffect(() => {
    // An old review that expired: its previews go now.
    if (!fromMemory<Unfinished>(memoryKey, KEEP_MS)) free(held.get(memoryKey))
    held.delete(memoryKey)
  }, [memoryKey])
  useEffect(() => {
    shotsRef.current = shots
    const run = runRef.current?.over ? undefined : runRef.current
    const keep = step.kind === 'review' || (step.kind === 'analyzing' && run)
    keepInMemory(memoryKey, keep ? ({ shots, step, run, save, saveError } satisfies Unfinished) : null)
    if (keep) held.set(memoryKey, shots)
  }, [shots, step, save, saveError, memoryKey])
  useEffect(() => {
    if (!save) return
    // Back while Confirm is still going: its end comes to this screen.
    endsWith(save, (r) => {
      if (r.left) {
        setSave(undefined)
        const items = r.left
        setStep((s) => (s.kind === 'review' ? { ...s, items } : s))
        setSaveError(r.error)
        return
      }
      keepInMemory(memoryKey, null)
      navigate('/inventory', { replace: true, state: r.ticked.length ? { ticked: r.ticked } : null })
    })
    return () => {
      // Left before the end: what is saved goes from the review kept, so it is never saved twice.
      endsWith(save, (r) => {
        const entry = fromMemory<Unfinished>(memoryKey, KEEP_MS)
        if (entry?.save !== save || entry.step.kind !== 'review') return
        if (r.left) keepInMemory(memoryKey, { ...entry, step: { ...entry.step, items: r.left }, save: undefined, saveError: r.error })
        else {
          keepInMemory(memoryKey, null)
          held.delete(memoryKey)
          free(entry.shots)
        }
      })
    }
  }, [save, memoryKey, navigate])
  useEffect(() => {
    // Back while photos are still being read: their results come to this screen.
    if (runRef.current) runRef.current.send = setStep
    return () => {
      const run = runRef.current
      if (run && !run.over) {
        run.send = (update) => {
          const entry = fromMemory<Unfinished>(memoryKey, KEEP_MS)
          // Signed out meanwhile: nothing to keep.
          if (entry?.run !== run) return
          const next = update(entry.step)
          keepInMemory(memoryKey, next.kind === 'capture' ? null : { shots: entry.shots, step: next, run: run.over ? undefined : run })
          if (next.kind === 'capture') free(entry.shots)
        }
        // Left the screen: the photos not sent yet don't count against today's.
        run.stop()
      }
      if (fromMemory<Unfinished>(memoryKey, KEEP_MS)?.shots !== shotsRef.current) free(shotsRef.current)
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
    setSaveError(null)
    setStep({ kind: 'capture' })
  }

  function startRun(): Run {
    const run: Run = { stopped: false, stop: () => (run.stopped = true), send: setStep }
    runRef.current = run
    return run
  }

  /** Sends these photos, one request each, until done or the screen is left. */
  async function readShots(which: number[], run: Run, progress?: (done: number, waiting: boolean) => void, listed?: string[]) {
    const read: ProposedItem[][] = []
    const unnamed: Record<number, number> = {}
    const receipts: Record<number, ReceiptRead> = {}
    const failures: ServiceError[] = []
    // Over the limit or offline: the photos not yet sent would fail the same way.
    let stop: ServiceError | null = null
    let done = 0
    let waiting = false
    let sending = 0
    // Once left, only the requests already sent are waited for, not the pacing of the rest.
    let settle = () => {}
    const left = new Promise<void>((resolve) => {
      settle = resolve
      run.stop = () => {
        run.stopped = true
        if (!sending) resolve()
      }
    })
    const all = runLimited(
      which.map((n) => async () => {
        if (run.stopped) return
        sending++
        try {
          if (stop) throw stop
          const prepared = await preparePhoto(shots[n].file, shots[n].location)
          if (run.stopped) return
          const r = await ai.analyzePhotos(householdId, [prepared], aiLanguage(i18n.resolvedLanguage), listed)
          unnamed[n] = r.unnamed ?? 0
          if (r.receipt) receipts[n] = r.receipt
          // One photo per request: point each item at its photo in the whole scan.
          read[n] = r.items.map((it) => ({ ...it, photo: n }))
        } catch (e) {
          const reason = e instanceof ServiceError ? e : new ServiceError('unknown')
          if (reason.code === 'household_limit' || reason.code === 'network') stop ??= reason
          failures.push(reason)
        } finally {
          sending--
          if (run.stopped && !sending) settle()
        }
        done++
        if (!run.stopped) progress?.(done, waiting)
      }),
      PARALLEL_REQUESTS,
      {
        perMinute: REQUESTS_PER_MINUTE,
        onWait: (w) => {
          if (w === waiting || run.stopped) return
          waiting = w
          progress?.(done, waiting)
        },
      },
    )
    await Promise.race([all, left])
    return { read: read.filter(Boolean), unnamed, receipts, unread: which.filter((n) => !read[n]), reason: stop ?? failures[0] }
  }

  const receiptPhotos = () => new Set(shots.flatMap((s, n) => (s.location === 'receipt' ? [n] : [])))
  const asReview = (it: ProposedItem, key: string): ReviewItem => ({ ...it, key, readAs: it.name, include: true, answered: false })

  async function analyze() {
    const total = shots.length
    const run = startRun()
    setStep({ kind: 'analyzing', done: 0, total })
    const { read, unnamed, receipts, unread, reason } = await readShots([...shots.keys()], run, (done, waiting) => run.send(() => ({ kind: 'analyzing', done, total, waiting })))
    run.over = true
    if (read.length === 0) {
      run.send(() => ({ kind: 'capture', error: reason ?? new ServiceError('unknown') }))
      return
    }
    // Photos that were read are kept even if others failed: their requests are already counted.
    const items = mergeDetected(read, receiptPhotos(), othersOf(receipts)).map((it, i) => asReview(it, `d${i}`))
    run.send(() => ({ kind: 'review', items, read: read.flat(), unnamed, receipts, looks: {}, unread: unread.length ? { shots: unread, reason } : undefined }))
  }

  /** Only the unread photos again; what is on the review stays as the person left it. */
  async function retryUnread(which: number[]) {
    const run = startRun()
    setStep((s) => (s.kind === 'review' ? { ...s, retrying: true } : s))
    const got = await readShots(which, run)
    run.over = true
    const again = got.read.flat()
    const receipts = receiptPhotos()
    run.send((s) => {
      if (s.kind !== 'review') return s
      const added = foundByRetry(s.items, s.read, again, receipts, othersOf({ ...s.receipts, ...got.receipts })).map((it, i) => asReview(it, `r${s.read.length}-${i}`))
      const unread = got.unread.length ? { shots: got.unread, reason: got.reason ?? s.unread?.reason } : undefined
      return { ...s, items: [...s.items, ...added], read: [...s.read, ...again], unnamed: { ...s.unnamed, ...got.unnamed }, receipts: { ...s.receipts, ...got.receipts }, unread, retrying: false }
    })
  }

  /** "Look again" at photo `n`: the AI gets what is listed there and gives only the rest. */
  async function lookAgain(n: number, listed: string[]) {
    const run = startRun()
    setStep((s) => (s.kind === 'review' ? { ...s, looking: n } : s))
    const got = await readShots([n], run, undefined, listed)
    run.over = true
    const again = got.read.flat()
    const receipts = receiptPhotos()
    run.send((s) => {
      if (s.kind !== 'review') return s
      const done = { ...s, looking: undefined }
      if (got.unread.length) return got.reason ? { ...done, looks: { ...s.looks, [n]: { names: [], error: got.reason } } } : done
      const added = foundByRetry(s.items, s.read, again, receipts, othersOf(s.receipts ?? {})).map((it, i): ReviewItem => ({ ...asReview(it, `l${s.read.length}-${i}`), added: 'look' }))
      const left = s.unread?.shots.filter((x) => x !== n) ?? []
      return {
        ...done,
        items: [...s.items, ...added],
        read: [...s.read, ...again],
        unnamed: { ...s.unnamed, ...got.unnamed },
        // A first read of a photo not read before; Look again at a receipt says nothing more.
        receipts: { ...s.receipts, ...got.receipts },
        looks: { ...s.looks, [n]: { names: added.map((a) => a.name) } },
        unread: left.length ? { ...s.unread, shots: left } : undefined,
      }
    })
  }

  if (step.kind === 'review') {
    return (
      <PhotoReview
        items={step.items}
        photoUrls={shots.map((s) => s.url)}
        unread={step.unread && { count: step.unread.shots.length, reason: step.unread.reason }}
        onRetryUnread={step.unread && (() => void retryUnread(step.unread!.shots))}
        receipt={receiptTally(step.read, receiptPhotos(), step.receipts ?? {})}
        retrying={step.retrying}
        report={{
          photos: shots,
          // Without the cut lines another part holds whole: they aren't in the list (2027-01-01).
          read: shownRead(step.read, receiptPhotos(), step.receipts ?? {}),
          unnamed: step.unnamed,
          unread: step.unread?.shots ?? [],
          looks: step.looks,
          looking: step.looking,
          onLookAgain: (n) => void lookAgain(n, listedIn(n, shownRead(step.read, receiptPhotos(), step.receipts ?? {}), step.items)),
          onAdd: (n, name) => {
            const r = addByHand(step.items, name, n, shots[n].location, inventory ?? [], `h${Date.now().toString(36)}`)
            setStep((s) => (s.kind === 'review' ? { ...s, items: r.items } : s))
            return r.added
          },
        }}
        onChange={(items) => setStep((s) => (s.kind === 'review' ? { ...s, items } : s))}
        onRetake={retake}
        saving={save !== undefined}
        saveError={saveError}
        onSave={() => {
          const going: Save = { end: () => {} }
          setSaveError(null)
          setSave(going)
          return (r) => going.end(r)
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
                onChange={(e) => placeShot(s.id, PHOTO_SOURCES.find((p) => p === e.target.value) ?? s.location)}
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

      {step.kind === 'capture' && step.error && <AIErrorMessage error={step.error} />}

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
          className="flex-auto px-3"
          onClick={() => cameraInput.current?.click()}
          disabled={analyzing || shots.length >= MAX_PHOTOS_PER_SCAN}
        >
          <CameraIcon width={20} height={20} className="shrink-0" />
          {t('scan.takePhoto')}
        </Button>
        <Button
          variant="secondary"
          className="flex-auto px-3"
          onClick={() => galleryInput.current?.click()}
          disabled={analyzing || shots.length >= MAX_PHOTOS_PER_SCAN}
        >
          <ImageIcon width={20} height={20} className="shrink-0" />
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
