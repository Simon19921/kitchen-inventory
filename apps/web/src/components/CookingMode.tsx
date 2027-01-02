import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { Recipe } from '../services/types'
import { clock, ingredientsIn, timersIn } from '../lib/cookTimers'
import { isSearchResult, titleKey } from '../lib/recipes'
import { lowTemperatures, safeTemperature } from '../lib/safeTemp'
import { AskRecipe } from './AskRecipe'
import { holdUpdates } from '../lib/appUpdate'
import { useWakeLock } from '../lib/wakeLock'
import { clearRung, pauseTimer, removeTimer, startTimer, useCookTimers } from '../state/cookTimers'
import { useTemperature } from '../state/temperature'
import { Button } from './ui'
import { ArrowUpIcon, CloseIcon } from './icons'
import { useBackToClose } from './useBackToClose'

const ticksKey = (title: string) => `cook:${titleKey(title)}:`

/** The recipe was made: next time it starts with nothing ticked, at any number of servings. */
export function clearCookTicks(title: string) {
  clearRung(title)
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(ticksKey(title))) sessionStorage.removeItem(key)
  } catch {
    // Private mode: nothing was kept.
  }
}

/** Ticked ingredients and steps survive closing and reopening (this tab only). */
function useTicks(key: string): [Set<string>, (id: string) => void] {
  const [ticks, setTicks] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(sessionStorage.getItem(key) ?? '[]') as string[])
    } catch {
      return new Set()
    }
  })
  function toggle(id: string) {
    setTicks((old) => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      try {
        sessionStorage.setItem(key, JSON.stringify([...next]))
      } catch {
        // Private mode or full: the ticks just aren't kept.
      }
      return next
    })
  }
  return [ticks, toggle]
}

/**
 * Cooking mode (owner idea, 2026-12-18; one page, owner request 2026-12-19): the recipe full
 * screen in big text with the screen kept on, like recipe sites' cook modes. Ingredients (amounts
 * for the servings chosen on the card) and every step on one scrolling page; each can be ticked
 * off, the first step not ticked is "Now", a step shows the ingredients it uses, and its times
 * ("20 minutes") start timers in a bar at the bottom. Scrolled away from the current step, a
 * bubble goes back to it (owner request 2026-12-22). Close, Escape, Done or Back leaves it; "I made it"
 * opens the review on the card.
 */
/** Reads a step aloud with the phone's own voice (other apps' idea, 2026-12-21): hands-free
 *  cooking. Hidden where the browser has no voice. */
const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function'
function speak(text: string, lang: string) {
  if (!canSpeak()) return
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = lang
  window.speechSynthesis.speak(u)
}

export function CookingMode({ recipe, version = '', atStep, openedFrom, onClose, onCooked }: {
  recipe: Recipe
  /** Made for another food ("Which meat?"): other steps, so its own ticks. */
  version?: string
  /** Opened from a timer: this step is brought into view. */
  atStep?: number
  /** The button that opened it: gets the focus back. */
  openedFrom: RefObject<HTMLElement | null>
  onClose: () => void
  onCooked?: () => void
}) {
  const { t, i18n } = useTranslation()
  const awake = useWakeLock(true)
  useBackToClose(onClose)
  const [speaks] = useState(canSpeak)
  // Closing cooking mode stops the voice.
  useEffect(() => () => { if (canSpeak()) window.speechSynthesis.cancel() }, [])
  // No new version of the app while cooking: its reload would close this screen.
  useEffect(() => holdUpdates(), [])
  const box = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [ticks, toggle] = useTicks(`${ticksKey(recipe.title)}${recipe.servings}${version && `:${version}`}`)
  const stepTimers = useMemo(() => recipe.steps.map((s) => timersIn(s)), [recipe.steps])
  const stepIngredients = useMemo(() => recipe.steps.map((s) => ingredientsIn(s, recipe.ingredients)), [recipe.steps, recipe.ingredients])
  const temperature = useTemperature()
  const tooLow = useMemo(() => lowTemperatures({ steps: recipe.steps, ingredients: recipe.ingredients }), [recipe.steps, recipe.ingredients])
  const now = recipe.steps.findIndex((_, i) => !ticks.has(`s${i}`))
  const stepsDone = recipe.steps.filter((_, i) => ticks.has(`s${i}`)).length
  const ingredientsDone = recipe.ingredients.filter((_, i) => ticks.has(`i${i}`)).length

  // The page behind can't be reached (screen readers, Tab) or scrolled while cooking.
  useEffect(() => {
    const others = [...document.body.children].filter((el) => el !== box.current && !el.hasAttribute('inert'))
    for (const el of others) el.setAttribute('inert', '')
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    heading.current?.focus()
    const opener = openedFrom.current
    return () => {
      for (const el of others) el.removeAttribute('inert')
      document.body.style.overflow = before
      // Only now: behind this screen the button could not take the focus.
      opener?.focus()
    }
  }, [openedFrom])

  // ---- Timers ----
  // Kept outside this screen: they go on after leaving it (owner decision 2026-12-22).
  const { timers, rang } = useCookTimers()
  // The recipe goes with the timer, to open again from it. Never one found with Google Search: it
  // may not be kept.
  const dish = isSearchResult(recipe) ? undefined : { recipe, version }
  // The note about timers goes under the newest one's step, not in the bar: there it took room from
  // the recipe all the time, a lot of it with large text.
  const noteStep = timers.filter((x) => x.recipe === recipe.title).at(-1)?.step

  // ---- Back to the current step ----
  const scroller = useRef<HTMLDivElement>(null)
  // Which way the current step is, once scrolled out of view. Before the first tick, a step
  // further down is just what comes after the ingredients.
  const [away, setAway] = useState<'up' | 'down' | null>(null)
  const started = stepsDone > 0
  useEffect(() => {
    const step = document.getElementById(`cook-step-${now}`)
    if (!step || typeof IntersectionObserver !== 'function') return
    // A sliver at the edge can't be read: it counts as out of view.
    const watch = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1]
        const above = e.boundingClientRect.top < (e.rootBounds?.top ?? 0)
        setAway(e.isIntersecting ? null : above ? 'up' : started ? 'down' : null)
      },
      { root: scroller.current, rootMargin: '-48px 0px' },
    )
    watch.observe(step)
    return () => {
      watch.disconnect()
      setAway(null)
    }
  }, [now, started])

  function showStep(i: number) {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    document.getElementById(`cook-step-${i}`)?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
  }
  useEffect(() => {
    if (atStep !== undefined) document.getElementById(`cook-step-${atStep}`)?.scrollIntoView?.({ block: 'center' })
  }, [atStep])
  function backToStep() {
    showStep(now)
    // The bubble goes away: the keyboard and the screen reader go on from the step.
    document.querySelector<HTMLElement>(`#cook-step-${now} input`)?.focus({ preventScroll: true })
  }

  function tickStep(i: number) {
    const wasNow = i === now && !ticks.has(`s${i}`)
    toggle(`s${i}`)
    // Ticking the current step brings the next one into view.
    if (!wasNow) return
    const next = recipe.steps.findIndex((_, k) => k > i && !ticks.has(`s${k}`))
    if (next >= 0) showStep(next)
  }
  function jump(id: string) {
    document.getElementById(id)?.scrollIntoView?.({ block: 'start' })
  }

  function trap(e: React.KeyboardEvent) {
    if (e.key === 'Escape') onClose()
    if (e.key !== 'Tab' || !box.current) return
    const all = [...box.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex="-1"]')]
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
      {/* Jump between the two parts, with what is ticked off so far. */}
      <nav aria-label={t('cooking.parts')} className="flex gap-2 px-page pb-2">
        <button type="button" onClick={() => jump('cook-ingredients')} className="min-h-touch flex-1 rounded-pill bg-card-raised px-3 text-sm font-medium">
          {t('cooking.ingredientsJump', { done: ingredientsDone, total: recipe.ingredients.length })}
        </button>
        <button type="button" onClick={() => jump('cook-steps')} className="min-h-touch flex-1 rounded-pill bg-card-raised px-3 text-sm font-medium">
          {t('cooking.stepsJump', { done: stepsDone, total: recipe.steps.length })}
        </button>
      </nav>

      {/* Room under the last button for the bubble, before it shows: it appears once scrolled there. */}
      <div ref={scroller} className={`flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto wrap-anywhere px-page pt-2 ${now >= 0 ? 'pb-20' : 'pb-6'}`}>
        <section id="cook-ingredients" aria-labelledby="cook-ingredients-title" className="flex scroll-mt-2 flex-col gap-2">
          <h2 id="cook-ingredients-title" ref={heading} tabIndex={-1} className="text-base font-semibold text-accent outline-none">
            {t('cooking.ingredients', { count: recipe.servings })}
          </h2>
          <ul className="flex flex-col gap-1 text-xl leading-snug">
            {recipe.ingredients.map((g, i) => {
              const done = ticks.has(`i${i}`)
              return (
                <li key={i}>
                  <label className={`flex min-h-touch items-start gap-3 py-1 ${done ? 'text-muted' : ''}`}>
                    <input type="checkbox" checked={done} onChange={() => toggle(`i${i}`)} className="mt-1 size-6 shrink-0 accent-[var(--color-accent)]" />
                    <span className={done ? 'line-through' : ''}>
                      <span className="font-semibold">{g.name}</span>
                      {g.quantity && <span className="text-muted"> · {g.quantity}</span>}
                      {g.status === 'missing' && <span className="block text-base text-warn">{t('cooking.missing')}</span>}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        </section>

        <section id="cook-steps" aria-labelledby="cook-steps-title" className="flex scroll-mt-2 flex-col gap-2">
          <h2 id="cook-steps-title" className="text-base font-semibold text-accent">
            {t('cooking.steps')}
          </h2>
          <ol className="flex flex-col gap-3">
            {recipe.steps.map((step, i) => {
              const done = ticks.has(`s${i}`)
              const current = i === now
              return (
                <li
                  key={i}
                  id={`cook-step-${i}`}
                  aria-current={current ? 'step' : undefined}
                  className={`flex scroll-mt-2 flex-col gap-2 rounded-card p-3 ${current ? 'border-2 border-accent bg-card' : 'border-2 border-transparent'} ${done ? 'text-muted' : ''}`}
                >
                  <label className="flex items-start gap-3">
                    <input type="checkbox" checked={done} onChange={() => tickStep(i)} className="mt-1.5 size-6 shrink-0 accent-[var(--color-accent)]" />
                    <span className="flex flex-col gap-1">
                      <span className="text-sm font-semibold text-muted">
                        {t('cooking.step', { n: i + 1, total: recipe.steps.length })}
                        {current && <span className="text-accent"> · {t('cooking.now')}</span>}
                      </span>
                      <span className={`text-2xl leading-relaxed ${done ? 'line-through' : ''}`}>{step}</span>
                    </span>
                  </label>
                  {tooLow[i] && !done && <p className="pl-9 text-base text-warn">{t(`safeTemp.${tooLow[i]}`, { temp: safeTemperature(tooLow[i]!, temperature) })}</p>}
                  {stepIngredients[i].length > 0 && !done && (
                    <p className="pl-9 text-base text-muted">
                      {stepIngredients[i].map((g) => (g.quantity ? `${g.name} · ${g.quantity}` : g.name)).join(', ')}
                    </p>
                  )}
                  {!done && (stepTimers[i].length > 0 || speaks) && (
                    <div className="flex flex-wrap gap-2 pl-9">
                      {speaks && (
                        <button
                          type="button"
                          aria-label={t('cooking.readAloudStep', { n: i + 1 })}
                          onClick={() => speak(step, i18n.resolvedLanguage === 'fr-CA' ? 'fr-CA' : 'en-CA')}
                          className="min-h-touch rounded-pill border border-border px-4 font-medium text-text"
                        >
                          {t('cooking.readAloud')}
                        </button>
                      )}
                      {stepTimers[i].map((timer) => (
                        <button
                          key={timer.seconds}
                          type="button"
                          onClick={() => startTimer(recipe.title, i, timer, dish)}
                          className="min-h-touch rounded-pill border border-accent px-4 font-medium text-accent"
                        >
                          {t('cooking.timerStart', { label: timer.label })}
                        </button>
                      ))}
                    </div>
                  )}
                  {i === noteStep && <p className="pl-9 text-sm text-muted">{t('cooking.timersNote')}</p>}
                </li>
              )
            })}
          </ol>
        </section>

        {/* A question while cooking ("the sauce is too thin"): same panel as on the card. */}
        <AskRecipe recipe={recipe} />

        <div className="flex flex-col gap-2">
          {onCooked && <Button onClick={onCooked}>{t('cooked.button')}</Button>}
          <Button variant={onCooked ? 'secondary' : 'primary'} onClick={onClose}>
            {t('cooking.done')}
          </Button>
        </div>
      </div>
      {/* Takes no room: it floats just above the timers. */}
      {away && now >= 0 && (
        <div className="relative h-0">
          <button
            type="button"
            onClick={backToStep}
            className="absolute bottom-3 left-1/2 flex min-h-touch -translate-x-1/2 items-center gap-2 rounded-pill bg-accent px-5 font-semibold whitespace-nowrap text-on-accent shadow-lg"
          >
            <ArrowUpIcon width={20} height={20} className={away === 'down' ? 'rotate-180' : ''} />
            {t('cooking.backToStep', { n: now + 1 })}
          </button>
        </div>
      )}

      {/* Timers stay in view while scrolling, another recipe's too. */}
      {timers.length > 0 && (
        <section aria-label={t('cooking.timers')} className="flex flex-col gap-2 border-t border-border bg-card px-page py-2">
          {timers.map((x) => (
            <div key={x.id} className="flex flex-wrap items-center justify-end gap-x-2">
              <span className={`min-w-[9rem] flex-1 truncate ${x.left <= 0 ? 'font-semibold text-accent' : ''}`}>
                <span className="font-mono text-xl tabular-nums">{x.left <= 0 ? t('cooking.timerOver') : clock(x.left)}</span>{' '}
                <span className="text-sm text-muted">{x.recipe !== recipe.title && `${x.recipe} · `}{t('cooking.timerOf', { label: x.label, n: x.step + 1 })}</span>
              </span>
              {x.left > 0 && (
                <Button variant="ghost" className="px-3!" onClick={() => pauseTimer(x.id)}>
                  {t(x.endsAt === null ? 'cooking.resume' : 'cooking.pause')}
                </Button>
              )}
              <Button variant="ghost" className="px-3!" onClick={() => removeTimer(x.id)} aria-label={t('cooking.timerRemove', { label: x.label, n: x.step + 1 })}>
                <CloseIcon width={20} height={20} />
              </Button>
            </div>
          ))}
        </section>
      )}
      <p role="alert" className="sr-only">
        {rang && t('cooking.timerDone', { label: rang.label, n: rang.step + 1 })}
      </p>

      {awake && <p className="border-t border-border px-page py-2 text-center text-sm text-muted">{t('cooking.awake')}</p>}
    </div>,
    document.body,
  )
}
