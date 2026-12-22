import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { Recipe } from '../services/types'
import { clock, ingredientsIn, timersIn, type StepTimer } from '../lib/cookTimers'
import { titleKey } from '../lib/recipes'
import { AskRecipe } from './AskRecipe'
import { holdUpdates } from '../lib/appUpdate'
import { Button } from './ui'
import { CloseIcon } from './icons'
import { useBackToClose } from './useBackToClose'

type WakeLock = { release(): Promise<void> }
type WakeLockNavigator = Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLock> } }

type AndroidApp = { KitchenAndroid?: { keepScreenOn?: (key: string, on: boolean) => void }; KitchenAndroidKey?: string }

/**
 * Keeps the screen on while `active` (Screen Wake Lock API); true once the phone said yes.
 * The Android app's WebView has no Wake Lock: the app keeps its own screen on instead.
 */
function useWakeLock(active: boolean): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const app = window as AndroidApp
    const keep = app.KitchenAndroid?.keepScreenOn
    if (active && typeof keep === 'function') {
      const key = app.KitchenAndroidKey ?? ''
      keep.call(app.KitchenAndroid, key, true)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOn(true)
      return () => {
        keep.call(app.KitchenAndroid, key, false)
        setOn(false)
      }
    }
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

type Running = { id: number; step: number; label: string; total: number; left: number; endsAt: number | null }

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

/** A short ring and a buzz when a timer ends (the app must be open). */
function ring() {
  try {
    navigator.vibrate?.([300, 150, 300, 150, 300])
  } catch {
    // Not every phone can vibrate.
  }
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = 880
      gain.gain.value = 0.2
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + i * 0.5)
      osc.stop(ctx.currentTime + i * 0.5 + 0.3)
    }
    window.setTimeout(() => void ctx.close().catch(() => {}), 2000)
  } catch {
    // No sound: the message and the buzz still show it.
  }
}

/**
 * Cooking mode (owner idea, 2026-12-18; one page, owner request 2026-12-19): the recipe full
 * screen in big text with the screen kept on, like recipe sites' cook modes. Ingredients (amounts
 * for the servings chosen on the card) and every step on one scrolling page; each can be ticked
 * off, the first step not ticked is "Now", a step shows the ingredients it uses, and its times
 * ("20 minutes") start timers in a bar at the bottom. Close, Escape, Done or Back leaves it; "I made it"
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

export function CookingMode({ recipe, onClose, onCooked }: { recipe: Recipe; onClose: () => void; onCooked?: () => void }) {
  const { t, i18n } = useTranslation()
  const awake = useWakeLock(true)
  useBackToClose(onClose)
  const [speaks] = useState(canSpeak)
  // Closing cooking mode stops the voice.
  useEffect(() => () => { if (canSpeak()) window.speechSynthesis.cancel() }, [])
  // No new version of the app while cooking: its reload would stop the timers.
  useEffect(() => holdUpdates(), [])
  const box = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [ticks, toggle] = useTicks(`cook:${titleKey(recipe.title)}:${recipe.servings}`)
  const stepTimers = useMemo(() => recipe.steps.map((s) => timersIn(s)), [recipe.steps])
  const stepIngredients = useMemo(() => recipe.steps.map((s) => ingredientsIn(s, recipe.ingredients)), [recipe.steps, recipe.ingredients])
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
    return () => {
      for (const el of others) el.removeAttribute('inert')
      document.body.style.overflow = before
    }
  }, [])

  // ---- Timers ----
  const [timers, setTimers] = useState<Running[]>([])
  const [rang, setRang] = useState<string | null>(null)
  const nextId = useRef(1)
  const running = timers.some((x) => x.endsAt !== null)
  useEffect(() => {
    if (!running) return
    const tick = window.setInterval(() => {
      const at = Date.now()
      setTimers((list) =>
        list.map((x) => {
          if (x.endsAt === null) return x
          const left = (x.endsAt - at) / 1000
          if (left > 0) return { ...x, left }
          ring()
          setRang(t('cooking.timerDone', { label: x.label, n: x.step + 1 }))
          return { ...x, left: 0, endsAt: null }
        }),
      )
    }, 250)
    return () => window.clearInterval(tick)
  }, [running, t])
  function start(step: number, timer: StepTimer) {
    const id = nextId.current++
    setTimers((list) => [...list, { id, step, label: timer.label, total: timer.seconds, left: timer.seconds, endsAt: Date.now() + timer.seconds * 1000 }])
  }
  function pause(id: number) {
    setTimers((list) => list.map((x) => (x.id !== id ? x : x.endsAt === null ? { ...x, endsAt: Date.now() + x.left * 1000 } : { ...x, endsAt: null })))
  }
  function remove(id: number) {
    setTimers((list) => list.filter((x) => x.id !== id))
  }

  function tickStep(i: number) {
    const wasNow = i === now && !ticks.has(`s${i}`)
    toggle(`s${i}`)
    // Ticking the current step brings the next one into view.
    if (!wasNow) return
    const next = recipe.steps.findIndex((_, k) => k > i && !ticks.has(`s${k}`))
    if (next < 0) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    document.getElementById(`cook-step-${next}`)?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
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

      <div ref={scroller} className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-page pt-2 pb-6">
        <section id="cook-ingredients" aria-labelledby="cook-ingredients-title" className="flex scroll-mt-2 flex-col gap-2">
          <h2 id="cook-ingredients-title" ref={heading} tabIndex={-1} className="text-base font-semibold text-accent outline-none">
            {t('cooking.ingredients', { count: recipe.servings })}
          </h2>
          <ul className="flex flex-col gap-1 text-xl leading-snug">
            {recipe.ingredients.map((g, i) => {
              const done = ticks.has(`i${i}`)
              return (
                <li key={i}>
                  <label className={`flex min-h-touch items-start gap-3 py-1 ${done ? 'opacity-50' : ''}`}>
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
                          onClick={() => start(i, timer)}
                          className="min-h-touch rounded-pill border border-accent px-4 font-medium text-accent"
                        >
                          {t('cooking.timerStart', { label: timer.label })}
                        </button>
                      ))}
                    </div>
                  )}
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

      {/* Timers stay in view while scrolling; they stop if cooking mode is closed. */}
      {timers.length > 0 && (
        <section aria-label={t('cooking.timers')} className="flex flex-col gap-2 border-t border-border bg-card px-page py-2">
          {timers.map((x) => (
            <div key={x.id} className="flex items-center gap-2">
              <span className={`min-w-0 flex-1 truncate ${x.left <= 0 ? 'font-semibold text-accent' : ''}`}>
                <span className="font-mono text-xl tabular-nums">{x.left <= 0 ? t('cooking.timerOver') : clock(x.left)}</span>{' '}
                <span className="text-sm text-muted">{t('cooking.timerOf', { label: x.label, n: x.step + 1 })}</span>
              </span>
              {x.left > 0 && (
                <Button variant="ghost" className="px-3!" onClick={() => pause(x.id)}>
                  {t(x.endsAt === null ? 'cooking.resume' : 'cooking.pause')}
                </Button>
              )}
              <Button variant="ghost" className="px-3!" onClick={() => remove(x.id)} aria-label={t('cooking.timerRemove', { label: x.label, n: x.step + 1 })}>
                <CloseIcon width={20} height={20} />
              </Button>
            </div>
          ))}
          <p className="text-xs text-muted">{t('cooking.timersNote')}</p>
        </section>
      )}
      <p role="alert" className="sr-only">
        {rang}
      </p>

      {awake && <p className="border-t border-border px-page py-2 text-center text-sm text-muted">{t('cooking.awake')}</p>}
    </div>,
    document.body,
  )
}
