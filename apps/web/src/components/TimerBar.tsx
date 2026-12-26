import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { holdUpdates } from '../lib/appUpdate'
import { clock } from '../lib/cookTimers'
import { useWakeLock } from '../lib/wakeLock'
import { removeTimer, useCookTimers, type Dish } from '../state/cookTimers'
import type { CookingMode } from './CookingMode'
import { reloadOnce } from '../lib/lazyPage'
import { CloseIcon } from './icons'

/**
 * The step timers on every screen once cooking mode is left (owner decision 2026-12-22), at the
 * top: the bottom has the navigation and the floating buttons. While one runs the screen stays on
 * (a phone that sleeps can't ring) and no new version of the app reloads the page. A tap opens the
 * recipe again at the timer's step (2026-12-23).
 */
/** `inside`: the one in a full-screen recipe, which holds it in place itself. */
export function TimerBar({ inside = false }: { inside?: boolean }) {
  const { t } = useTranslation()
  const { timers, rang } = useCookTimers()
  const running = timers.some((x) => x.endsAt !== null)
  useWakeLock(running)
  useEffect(() => (running ? holdUpdates() : undefined), [running])
  const [open, setOpen] = useState<(Dish & { step: number; Screen: typeof CookingMode }) | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  // What the app scrolls to stops under this bar, not behind it.
  const bar = useRef<HTMLElement>(null)
  const shown = timers.length > 0
  useEffect(() => {
    const el = bar.current
    if (inside || !shown || !el) return
    const page = document.documentElement
    const fit = () => void (page.style.scrollPaddingTop = `${el.offsetHeight}px`)
    fit()
    // Its height also changes with the text size and when the phone is turned (the notch's room is padding).
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null
    watch?.observe(el, { box: 'border-box' })
    return () => {
      watch?.disconnect()
      page.style.removeProperty('scroll-padding-top')
    }
  }, [shown, inside])
  if (!shown && !open) return null
  return (
    <>
      {open && (
        <open.Screen
          recipe={open.recipe}
          version={open.version}
          atStep={open.step}
          openedFrom={opener}
          onClose={() => setOpen(null)}
        />
      )}
      {shown && <section ref={bar} aria-label={t('cooking.timers')} className={`border-b border-border bg-card ${inside ? '' : 'sticky top-0 z-10 pt-[env(safe-area-inset-top)]'}`}>
        <ul className="mx-auto max-w-[480px] px-page">
          {timers.map((x) => (
            <li key={x.id} className="flex items-center gap-3">
              <TimerText
                onOpen={
                  x.dish &&
                  ((e) => {
                    opener.current = e.currentTarget
                    const { dish, step } = x
                    // Loaded on the first tap: this bar is on every screen.
                    import('./CookingMode').then((m) => setOpen({ ...dish!, step, Screen: m.CookingMode }), reloadOnce)
                  })
                }
              >
                <span className={`shrink-0 font-mono text-lg tabular-nums ${x.left <= 0 ? 'font-semibold text-accent' : ''}`}>
                  {x.left <= 0 ? t('cooking.timerOver') : clock(x.left)}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-muted">
                  {x.recipe} · {t('cooking.timerOf', { label: x.label, n: x.step + 1 })}
                </span>
              </TimerText>
              <button
                type="button"
                onClick={() => removeTimer(x.id)}
                aria-label={t('cooking.timerRemove', { label: x.label, n: x.step + 1 })}
                className="-mr-[12px] flex size-touch shrink-0 items-center justify-center rounded-pill text-muted"
              >
                <CloseIcon width={20} height={20} />
              </button>
            </li>
          ))}
        </ul>
      </section>}
      <p role="alert" className="sr-only">
        {rang && t('cooking.timerDone', { label: rang.label, n: rang.step + 1 })}
      </p>
    </>
  )
}

/** The time and the dish: a button when its recipe can open again (named by what it shows, for voice control). */
function TimerText({ onOpen, children }: { onOpen?: (e: MouseEvent<HTMLButtonElement>) => void; children: ReactNode }) {
  const row = 'flex min-h-touch min-w-0 flex-1 items-center gap-3 text-left'
  const { t } = useTranslation()
  if (!onOpen) return <span className={row}>{children}</span>
  return (
    <button type="button" onClick={onOpen} className={row}>
      {children}
      <span className="sr-only">{t('cooking.timerOpen')}</span>
    </button>
  )
}
