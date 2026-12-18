import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { Recipe } from '../services/types'
import { Button } from './ui'
import { CloseIcon } from './icons'

type WakeLock = { release(): Promise<void> }
type WakeLockNavigator = Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLock> } }

/** Keeps the screen on while `active` (Screen Wake Lock API); true once the phone said yes. */
function useWakeLock(active: boolean): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const api = (navigator as WakeLockNavigator).wakeLock
    if (!active || !api) return
    let lock: WakeLock | null = null
    let stopped = false
    const ask = () => {
      api
        .request('screen')
        .then((l) => {
          if (stopped) void l.release()
          else {
            lock = l
            setOn(true)
          }
        })
        .catch(() => setOn(false))
    }
    ask()
    // The phone drops the lock when the app is hidden: ask again when it comes back.
    const again = () => {
      if (document.visibilityState === 'visible') ask()
    }
    document.addEventListener('visibilitychange', again)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', again)
      void lock?.release().catch(() => {})
      setOn(false)
    }
  }, [active])
  return on
}

/**
 * Cooking mode (owner idea, 2026-12-18): the recipe full screen, in big text, one step at a time,
 * with the screen kept on. The first page lists the ingredients (amounts for the servings chosen
 * on the card). Close, Escape or Done leaves it; at the end, "I made it" opens the review on the card.
 */
export function CookingMode({ recipe, onClose, onCooked }: { recipe: Recipe; onClose: () => void; onCooked?: () => void }) {
  const { t } = useTranslation()
  const [page, setPage] = useState(0)
  const pages = recipe.steps.length + 1
  const last = page === pages - 1
  const awake = useWakeLock(true)
  const box = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  // The page behind can't be reached (screen readers, Tab) or scrolled while cooking.
  useEffect(() => {
    const others = [...document.body.children].filter((el) => el !== box.current && !el.hasAttribute('inert'))
    for (const el of others) el.setAttribute('inert', '')
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      for (const el of others) el.removeAttribute('inert')
      document.body.style.overflow = before
    }
  }, [])
  // Each page starts at the top, and a screen reader reads the new step.
  useEffect(() => {
    heading.current?.focus()
  }, [page])

  function trap(e: React.KeyboardEvent) {
    if (e.key === 'Escape') onClose()
    if (e.key !== 'Tab' || !box.current) return
    const all = [...box.current.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex="-1"]')]
    if (!all.length) return
    const first = all[0]
    const end = all[all.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      end.focus()
    } else if (!e.shiftKey && document.activeElement === end) {
      e.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label={t('cooking.title', { title: recipe.title })}
      onKeyDown={trap}
      className="fixed inset-0 z-50 flex flex-col bg-bg text-text pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="flex items-center gap-2 px-page pt-2">
        <p className="flex-1 truncate text-sm text-muted">{recipe.title}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('cooking.close')}
          className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted"
        >
          <CloseIcon />
        </button>
      </div>
      <div className="h-1 bg-card-raised mx-page rounded-pill" aria-hidden="true">
        <div className="h-1 rounded-pill bg-accent" style={{ width: `${((page + 1) / pages) * 100}%` }} />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-page py-6">
        <h2 ref={heading} tabIndex={-1} className="text-base font-semibold text-accent outline-none">
          {page === 0 ? t('cooking.ingredients', { count: recipe.servings }) : t('cooking.step', { n: page, total: pages - 1 })}
        </h2>
        {page === 0 ? (
          <ul className="flex flex-col gap-3 text-xl leading-snug">
            {recipe.ingredients.map((g, i) => (
              <li key={i}>
                <span className="font-semibold">{g.name}</span>
                {g.quantity && <span className="text-muted"> · {g.quantity}</span>}
                {g.status === 'missing' && <span className="block text-base text-warn">{t('cooking.missing')}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-2xl leading-relaxed" aria-live="polite">
            {recipe.steps[page - 1]}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-border px-page pt-3 pb-4">
        {awake && <p className="text-center text-sm text-muted">{t('cooking.awake')}</p>}
        {last && onCooked && (
          <Button onClick={onCooked}>{t('cooked.button')}</Button>
        )}
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            {t('cooking.previous')}
          </Button>
          {last ? (
            <Button variant={onCooked ? 'secondary' : 'primary'} className="flex-1" onClick={onClose}>
              {t('cooking.done')}
            </Button>
          ) : (
            <Button className="flex-1" onClick={() => setPage((p) => p + 1)}>
              {t(page === 0 ? 'cooking.start' : 'cooking.next')}
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
