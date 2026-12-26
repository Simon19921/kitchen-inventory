import { useEffect, useRef, type ReactNode, type RefObject, type TouchEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { CloseIcon } from './icons'
import { TimerBar } from './TimerBar'
import { useBackToClose } from './useBackToClose'

/**
 * A recipe card on its own, full screen (owner request 2026-12-25). The card stays where it is in
 * the page's tree, so its servings, its review and its questions are kept when it opens and closes.
 */
export function RecipeFocus({ focused, title, onClose, children }: { focused: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  // The page behind must not see the finger (it pulls down to refresh).
  const stop = focused ? (e: TouchEvent) => e.stopPropagation() : undefined
  return (
    <div
      ref={box}
      role={focused ? 'dialog' : undefined}
      aria-modal={focused || undefined}
      aria-label={focused ? title : undefined}
      // Not from cooking mode (a portal: its keys come through here), which closes itself.
      onKeyDown={focused ? (e) => e.key === 'Escape' && e.currentTarget.contains(e.target as Node) && onClose() : undefined}
      onTouchStart={stop}
      onTouchEnd={stop}
      className={focused ? 'fixed inset-0 z-40 overflow-y-auto bg-bg text-text pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]' : undefined}
    >
      {focused && <Header box={box} title={title} onClose={onClose} />}
      <div className={focused ? 'mx-auto max-w-[480px] px-page pt-2 pb-6' : 'contents'}>{children}</div>
    </div>
  )
}

/** Mounted only while open: Back closes it, and what is behind can't be reached or scrolled. */
function Header({ box, title, onClose }: { box: RefObject<HTMLDivElement | null>; title: string; onClose: () => void }) {
  const { t } = useTranslation()
  const close = useRef<HTMLButtonElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  useBackToClose(onClose)
  // What is scrolled to (the review after "I made it") stops under this bar, not behind it.
  useEffect(() => {
    const el = bar.current
    const scroller = el?.parentElement
    if (!el || !scroller) return
    const fit = () => void (scroller.style.scrollPaddingTop = `${el.offsetHeight}px`)
    fit()
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null
    watch?.observe(el, { box: 'border-box' })
    return () => {
      watch?.disconnect()
      scroller.style.removeProperty('scroll-padding-top')
    }
  }, [])
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const made: Element[] = []
    for (let el: Element | null = box.current; el && el !== document.body; el = el.parentElement) {
      for (const other of el.parentElement?.children ?? []) {
        if (other !== el && !other.hasAttribute('inert')) {
          other.setAttribute('inert', '')
          made.push(other)
        }
      }
    }
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    close.current?.focus()
    return () => {
      for (const el of made) el.removeAttribute('inert')
      document.body.style.overflow = before
      // Only now: behind this screen it could not take the focus.
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [box])
  return (
    <div ref={bar} className="sticky top-0 z-10 bg-bg">
    {/* The bar behind is covered: running timers stay in reach here. */}
    <TimerBar inside />
    <div className="mx-auto flex max-w-[480px] items-center gap-2 px-page py-1">
      <p className="flex-1 truncate text-sm text-muted">{title}</p>
      <button ref={close} type="button" onClick={onClose} aria-label={t('recipe.closeFull')} className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted">
        <CloseIcon />
      </button>
    </div>
    </div>
  )
}
