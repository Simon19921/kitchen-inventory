import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from './ui'
import { CameraIcon } from './icons'
import { ServiceError, type ItemLocation } from '../services/types'
import { useInventory } from '../state/inventory'

/** Case and accents ignored: "congelateur" matches "Congélateur". */
export function sameWord(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .trim()
      .toLocaleLowerCase()
  return norm(a) !== '' && norm(a) === norm(b)
}

type Step = { name: 'idle' } | { name: 'asking' } | { name: 'done'; ids: string[] } | { name: 'undone'; count: number }

/**
 * Empties one place (fridge, freezer or pantry) before a big cleanup. A strong confirmation:
 * the item count is shown, the user types the place's name, and Undo is offered afterwards.
 */
export function ClearPlace({ location, count }: { location: ItemLocation; count: number }) {
  const { t } = useTranslation()
  const { items, clearLocation, restore } = useInventory()
  const [step, setStep] = useState<Step>({ name: 'idle' })
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** What the last try was to remove. */
  const [sent, setSent] = useState<string[] | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()

  const place = t(`clear.place.${location}`)
  const from = t(`clear.from.${location}`)
  const word = t(`location.${location}`)
  const matches = sameWord(typed, word)

  useEffect(() => {
    if (step.name !== 'asking') return
    // Bring the whole confirmation into view, clear of the floating Add button.
    input.current?.focus({ preventScroll: true })
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    panel.current?.scrollIntoView?.({ block: 'center', behavior: calm ? 'auto' : 'smooth' })
  }, [step.name])

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setBusy(false)
    }
  }

  const errorLine = error && (
    <p role="alert" className="text-sm text-warn">
      {error}
    </p>
  )

  // It failed here, yet the place is empty: it was cleared and only the answer got lost.
  if (step.name === 'asking' && error && sent && count === 0) {
    setError(null)
    setTyped('')
    setStep({ name: 'done', ids: sent })
  }

  if (step.name === 'done') {
    const n = step.ids.length
    return (
      <div className="flex flex-col gap-3 rounded-card border border-border bg-card p-4">
        <p role="status">{t('clear.done', { count: n, from })}</p>
        <div className="flex flex-col gap-2">
          <Link
            to={`/scan?in=${location}`}
            className="flex min-h-touch items-center justify-center gap-2 rounded-pill bg-accent px-4 font-semibold text-on-accent"
          >
            <CameraIcon width={20} height={20} className="shrink-0" />
            {t('clear.scan', { place })}
          </Link>
          <Button
            variant="secondary"
            busy={busy}
            onClick={() =>
              run(async () => {
                await restore(step.ids)
                setStep({ name: 'undone', count: n })
              })
            }
          >
            {t('clear.undo')}
          </Button>
        </div>
        {errorLine}
      </div>
    )
  }

  if (step.name === 'undone') {
    return (
      <p role="status" className="rounded-card border border-border bg-card p-4">
        {t('clear.undone', { count: step.count, place })}
      </p>
    )
  }

  if (count === 0) return null

  if (step.name === 'idle') {
    return (
      <Button variant="secondary" className="border-warn text-warn" onClick={() => setStep({ name: 'asking' })}>
        {t('clear.button', { place })}
      </Button>
    )
  }

  return (
    <div
      ref={panel}
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-warning`}
      className="flex flex-col gap-3 rounded-card border-2 border-warn bg-card p-4"
    >
      <h2 id={`${id}-title`} className="text-lg font-bold">
        {t('clear.title', { place })}
      </h2>
      <p id={`${id}-warning`} className="font-semibold">
        {t('clear.warning', { count, from })}
      </p>
      <p className="text-sm text-muted">{t('clear.why')}</p>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-word`} className="font-medium">
          {t('clear.typeLabel', { word })}
        </label>
        <input
          id={`${id}-word`}
          ref={input}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-describedby={`${id}-hint`}
          className="min-h-touch rounded-card border border-border bg-card-raised px-4 text-base text-text focus:border-accent focus:outline-none"
        />
        <p id={`${id}-hint`} className="text-sm text-muted">
          {t('clear.typeHint')}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          className="flex-1 whitespace-nowrap bg-warn text-on-accent"
          disabled={!matches}
          busy={busy}
          onClick={() =>
            run(async () => {
              setSent((items ?? []).filter((i) => i.location === location).map((i) => i.id))
              const ids = await clearLocation(location)
              // None of what an earlier try sent was left to remove: that try worked, its answer got lost.
              const before = sent?.some((x) => ids.includes(x)) ? [] : (sent ?? [])
              setTyped('')
              setSent(null)
              setStep({ name: 'done', ids: [...before, ...ids] })
            })
          }
        >
          {t('clear.confirm', { count })}
        </Button>
        <Button
          variant="ghost"
          className="flex-1"
          disabled={busy}
          onClick={() => {
            setTyped('')
            setError(null)
            setSent(null)
            setStep({ name: 'idle' })
          }}
        >
          {t('common.cancel')}
        </Button>
      </div>
      {errorLine}
    </div>
  )
}
