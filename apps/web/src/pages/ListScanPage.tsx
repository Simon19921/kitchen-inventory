import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { LoadError } from '../components/LoadError'
import { PageHeader } from '../components/PageHeader'
import { CameraIcon, ImageIcon } from '../components/icons'
import { Button, Spinner } from '../components/ui'
import { useServices } from '../services/ServicesContext'
import { MAX_LIST_PHOTOS, ServiceError, type WrittenLine } from '../services/types'
import { PAGE_MAX_SIDE, prepareImage } from '../lib/photos'
import { fromMemory, keepInMemory } from '../lib/memory'
import { useMounted } from '../lib/useMounted'
import { sameToBuy } from '../lib/shoppingList'
import { useCan, useMyHousehold } from '../state/household'
import { useShopping } from '../state/shopping'

/** A line as read, then as the person changed it. `ticked`: null until they choose. */
type Line = { name: string; quantity: string; crossedOut: boolean; unsure: boolean; ticked: boolean | null; /** What it said when it was on the list already. */ listedAs?: string }
type Step = { kind: 'pick' } | { kind: 'reading' } | { kind: 'review'; lines: Line[]; /** More photos were chosen than one reading takes. */ cut: boolean }

/** A read in flight: `send` reaches the screen, or what is kept in memory once it is left. */
type Run = { send: (step: Step, error?: string) => void }
/** A read or a review left before adding, shown again on return: its photos are already counted. */
type Unsaved = { step: Step; run?: Run; /** Why adding failed, after the screen was left. */ error?: string }
const KEEP_MS = 2 * 3_600_000

const toLine = (l: WrittenLine): Line => ({ name: l.name, quantity: l.quantity ?? '', crossedOut: l.crossedOut, unsure: l.unsure, ticked: null })
const asTyped = (l: Line) => ({ name: l.name.trim(), quantity: l.quantity.trim() || null })

const field = 'min-h-touch w-full rounded-card border border-border bg-card-raised px-3 text-base text-text focus:border-accent focus:outline-none'

/**
 * Scan a written list (owner request 2026-12-23): a photo of a grocery list on paper; the AI reads
 * its lines, the person checks them, and the ticked ones go on the shared list. The photos are never saved.
 */
export function ListScanPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { ai } = useServices()
  const { household } = useMyHousehold()
  const { editInventory } = useCan()
  const { items, loadError, reload, canEdit: online, add } = useShopping()
  const mounted = useMounted()
  const memoryKey = `list-scan:${household.id}`
  const [kept] = useState(() => fromMemory<Unsaved>(memoryKey, KEEP_MS))
  const [step, setStep] = useState<Step>(kept?.step ?? { kind: 'pick' })
  const [error, setError] = useState<string | null>(kept?.error ?? null)
  const [saving, setSaving] = useState(false)
  const runRef = useRef<Run | undefined>(kept?.run)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const canRead = online && editInventory

  /** What a run sends while the screen is open. */
  const show = useCallback((next: Step, message?: string) => {
    if (next.kind !== 'reading') runRef.current = undefined
    setStep(next)
    setError(message ?? null)
  }, [])

  useEffect(() => {
    keepInMemory(memoryKey, step.kind !== 'pick' ? ({ step, run: runRef.current } satisfies Unsaved) : null)
  }, [step, memoryKey])
  useEffect(() => {
    const run = runRef.current
    if (run) run.send = show
    return () => {
      const run = runRef.current
      if (!run) return
      run.send = (next) => {
        // Signed out or replaced meanwhile: nothing to keep.
        if (fromMemory<Unsaved>(memoryKey, KEEP_MS)?.run !== run) return
        keepInMemory(memoryKey, next.kind === 'review' ? ({ step: next } satisfies Unsaved) : null)
      }
    }
  }, [memoryKey, show])

  async function read(e: ChangeEvent<HTMLInputElement>) {
    const chosen = [...(e.target.files ?? [])]
    e.target.value = ''
    if (!chosen.length) return
    setError(null)
    const run: Run = { send: show }
    runRef.current = run
    setStep({ kind: 'reading' })
    try {
      // The photos stay in memory only: resized, sent once, then dropped.
      const photos = await Promise.all(chosen.slice(0, MAX_LIST_PHOTOS).map((f) => prepareImage(f, PAGE_MAX_SIDE)))
      const { lines } = await ai.readList(household.id, photos)
      run.send({ kind: 'review', lines: lines.map(toLine), cut: chosen.length > MAX_LIST_PHOTOS })
    } catch (err) {
      run.send({ kind: 'pick' }, t(`errors.${err instanceof ServiceError ? err.code : 'unknown'}`))
    }
  }

  const already = (l: Line) => sameToBuy(items ?? [], asTyped(l)) !== undefined
  const said = (l: Line) => JSON.stringify(asTyped(l))
  /** Crossed out, or on the list already: left out unless the person ticks it. Bought meanwhile on
   *  the other phone, it stays left out. */
  const isTicked = (l: Line) => l.ticked ?? (!l.crossedOut && !already(l) && l.listedAs !== said(l))
  const newlyListed = (l: Line) => already(l) && l.listedAs !== said(l)
  if (step.kind === 'review' && step.lines.some(newlyListed)) {
    setStep({ ...step, lines: step.lines.map((l) => (newlyListed(l) ? { ...l, listedAs: said(l) } : l)) })
  }

  async function save(lines: Line[]) {
    setSaving(true)
    setError(null)
    // Left and opened again while it saves: not offered a second time.
    keepInMemory(memoryKey, null)
    try {
      await add(lines.map(asTyped))
      if (mounted.current) navigate('/list', { replace: true })
    } catch (err) {
      const why = t(`errors.${err instanceof ServiceError ? err.code : 'unknown'}`)
      // Not over another photo read meanwhile.
      if (!fromMemory(memoryKey, KEEP_MS)) keepInMemory(memoryKey, { step, error: why } satisfies Unsaved)
      setError(why)
      setSaving(false)
    }
  }

  const notice = (!online || !editInventory) && (
    <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
      {t(!editInventory ? 'errors.not_allowed' : step.kind === 'review' ? 'shopping.offline' : 'scan.offline')}
    </p>
  )
  const problem = error && (
    <p role="alert" className="text-sm text-warn">
      {error}
    </p>
  )

  if (step.kind === 'review') {
    const toAdd = step.lines.filter((l) => l.name.trim() && isTicked(l))
    const change = (at: number, patch: Partial<Line>) => setStep({ ...step, lines: step.lines.map((l, i) => (i === at ? { ...l, ...patch } : l)) })
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={t('listScan.reviewTitle')} backTo="/list" />
        {notice}
        {step.cut && <p role="status" className="text-sm text-muted">{t('listScan.cut', { count: MAX_LIST_PHOTOS })}</p>}
        {step.lines.length === 0 ? (
          <p role="status" className="rounded-card bg-card p-4">
            {t('listScan.nothing')}
          </p>
        ) : (
          <>
            <p className="text-sm text-muted">{t('listScan.reviewIntro')}</p>
            <ul className="flex flex-col gap-2" aria-label={t('listScan.lines')}>
              {step.lines.map((l, i) => {
                const notes = [l.crossedOut && t('listScan.crossedOut'), already(l) && t('listScan.already')].filter(Boolean).join(' · ')
                return (
                  <li key={i} className="flex items-start gap-1 rounded-card bg-card py-2 pr-3">
                    <label className="flex size-touch shrink-0 cursor-pointer items-center justify-center">
                      <input
                        type="checkbox"
                        aria-label={t('listScan.addLine', { name: l.name })}
                        checked={isTicked(l)}
                        disabled={saving}
                        onChange={(e) => change(i, { ticked: e.target.checked })}
                        className="size-6 accent-[var(--color-accent)]"
                      />
                    </label>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap gap-2">
                        <div className="min-w-[8rem] flex-1">
                          <input
                            aria-label={t('listScan.nameLabel', { n: i + 1 })}
                            aria-describedby={l.unsure ? `list-scan-unsure-${i}` : undefined}
                            value={l.name}
                            maxLength={120}
                            autoComplete="off"
                            disabled={saving}
                            onChange={(e) => change(i, { name: e.target.value, unsure: false })}
                            className={field}
                          />
                        </div>
                        <div className="w-24 shrink-0">
                          <input
                            aria-label={t('listScan.quantityLabel', { n: i + 1 })}
                            placeholder={t('shopping.quantityLabel')}
                            value={l.quantity}
                            maxLength={40}
                            autoComplete="off"
                            disabled={saving}
                            onChange={(e) => change(i, { quantity: e.target.value, unsure: false })}
                            className={field}
                          />
                        </div>
                      </div>
                      {l.unsure && (
                        <p id={`list-scan-unsure-${i}`} className="mt-1 text-sm text-warn">
                          {t('listScan.unsure')}
                        </p>
                      )}
                      {notes && <p className="mt-1 text-sm text-muted">{notes}</p>}
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )}
        {items === null && loadError !== null && <LoadError error={loadError} onRetry={() => void reload()} />}
        {problem}
        <div className="flex flex-col gap-2">
          {step.lines.length > 0 && (
            <Button busy={saving} disabled={!online || items === null || toAdd.length === 0} onClick={() => void save(toAdd)}>
              {t('listScan.add', { count: toAdd.length })}
            </Button>
          )}
          <Button variant="secondary" disabled={saving} onClick={() => show({ kind: 'pick' })}>
            {t('listScan.again')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('listScan.title')} backTo="/list" />
      <p className="text-sm text-muted">{t('listScan.intro')}</p>
      {notice}
      {step.kind === 'reading' ? (
        <p role="status" className="flex items-center gap-3 rounded-card bg-card p-4">
          <Spinner className="text-accent" />
          {t('listScan.reading')}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <Button onClick={() => camera.current?.click()} disabled={!canRead}>
            <CameraIcon width={20} height={20} />
            {t('flyer.takePhoto')}
          </Button>
          <Button variant="secondary" onClick={() => gallery.current?.click()} disabled={!canRead}>
            <ImageIcon width={20} height={20} />
            {t('listScan.choose')}
          </Button>
          <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void read(e)} data-testid="list-camera" />
          <input ref={gallery} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void read(e)} data-testid="list-gallery" />
          <p className="text-xs text-muted">{t('listScan.privacy', { count: MAX_LIST_PHOTOS })}</p>
        </div>
      )}
      {problem}
    </div>
  )
}
