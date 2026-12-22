import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { holdUpdates } from '../lib/appUpdate'
import { clock } from '../lib/cookTimers'
import { useWakeLock } from '../lib/wakeLock'
import { removeTimer, useCookTimers } from '../state/cookTimers'
import { CloseIcon } from './icons'

/**
 * The step timers on every screen once cooking mode is left (owner decision 2026-12-22), at the
 * top: the bottom has the navigation and the floating buttons. While one runs the screen stays on
 * (a phone that sleeps can't ring) and no new version of the app reloads the page.
 */
export function TimerBar() {
  const { t } = useTranslation()
  const { timers, rang } = useCookTimers()
  const running = timers.some((x) => x.endsAt !== null)
  useWakeLock(running)
  useEffect(() => (running ? holdUpdates() : undefined), [running])
  if (!timers.length) return null
  return (
    <>
      <section aria-label={t('cooking.timers')} className="sticky top-0 z-10 border-b border-border bg-card pt-[env(safe-area-inset-top)]">
        <ul className="mx-auto max-w-[480px] px-page">
          {timers.map((x) => (
            <li key={x.id} className="flex items-center gap-3">
              <span className={`shrink-0 font-mono text-lg tabular-nums ${x.left <= 0 ? 'font-semibold text-accent' : ''}`}>
                {x.left <= 0 ? t('cooking.timerOver') : clock(x.left)}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-muted">
                {x.recipe} · {t('cooking.timerOf', { label: x.label, n: x.step + 1 })}
              </span>
              <button
                type="button"
                onClick={() => removeTimer(x.id)}
                aria-label={t('cooking.timerRemove', { label: x.label, n: x.step + 1 })}
                className="-mr-3 flex size-touch shrink-0 items-center justify-center rounded-pill text-muted"
              >
                <CloseIcon width={20} height={20} />
              </button>
            </li>
          ))}
        </ul>
      </section>
      <p role="alert" className="sr-only">
        {rang && t('cooking.timerDone', { label: rang.label, n: rang.step + 1 })}
      </p>
    </>
  )
}
