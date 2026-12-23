import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { boxRect, zoomOn, ZOOM_ASPECT, type Box, type Rect } from '../lib/zoom'
import { CloseIcon, ExpandIcon } from './icons'
import { useBackToClose } from './useBackToClose'

const pct = (v: number) => `${v * 100}%`
const place = (r: Rect): CSSProperties => ({ left: pct(r.left), top: pct(r.top), width: pct(r.width), height: pct(r.height) })

/** The outline around the food, dimming the rest of the picture. */
function Outline({ rect }: { rect: Rect }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute rounded-md border-2 border-accent shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
      style={place(rect)}
    />
  )
}

/**
 * The photo behind a question about an item (review screen): zoomed on the item and outlined
 * when the AI said where it is, else the whole photo. Tapping it opens the whole photo full screen.
 * The photo is only in this phone's memory (never stored).
 */
export function PhotoZoom({ src, box, name, caption }: { src: string; box?: Box; name: string; caption?: string | null }) {
  const { t } = useTranslation()
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const zoom = box && size ? zoomOn(box, size.w, size.h) : null

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('review.photoOpen', { name })}
        className="relative block w-full overflow-hidden rounded-card bg-black"
      >
        <span
          className={`relative block w-full overflow-hidden ${zoom ? '' : 'max-h-40'}`}
          style={zoom ? { aspectRatio: `${ZOOM_ASPECT}` } : undefined}
        >
          <img
            src={src}
            alt=""
            onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            className={zoom ? 'absolute block h-auto max-w-none' : 'block max-h-40 w-full object-cover'}
            style={
              zoom
                ? { width: pct(1 / zoom.crop.width), left: pct(-zoom.crop.left / zoom.crop.width), top: pct(-zoom.crop.top / zoom.crop.height) }
                : undefined
            }
          />
          {zoom && <Outline rect={zoom.food} />}
        </span>
        <span className="absolute right-2 bottom-2 flex size-9 items-center justify-center rounded-full bg-black/70 text-white">
          <ExpandIcon width={18} height={18} />
        </span>
      </button>
      {open && (
        <PhotoViewer
          src={src}
          box={box}
          name={name}
          caption={caption}
          onClose={() => {
            setOpen(false)
            trigger.current?.focus()
          }}
        />
      )}
    </>
  )
}

/** The whole photo, full screen, with the item outlined. Close button, Escape or Back closes it. */
export function PhotoViewer({ src, box, name, title, caption, onClose }: { src: string; box?: Box; name: string; title?: string; caption?: string | null; onClose: () => void }) {
  const { t } = useTranslation()
  const close = useRef<HTMLButtonElement>(null)
  useBackToClose(onClose)

  useEffect(() => {
    close.current?.focus()
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = before
    }
  }, [])

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title ?? t('review.photoTitle', { name })}
      className="fixed inset-0 z-50 flex flex-col bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
        // The close button is the only control: keep the focus in the photo view.
        if (e.key === 'Tab') {
          e.preventDefault()
          close.current?.focus()
        }
      }}
    >
      <div className="flex justify-end p-2">
        <button
          ref={close}
          type="button"
          onClick={onClose}
          aria-label={t('review.photoClose')}
          className="flex size-12 items-center justify-center rounded-full bg-white/10 text-white"
        >
          <CloseIcon />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center px-2">
        <span className="relative inline-block max-h-full">
          <img src={src} alt="" className="block max-h-[calc(100dvh-10rem)] max-w-full object-contain" />
          {box && <Outline rect={boxRect(box)} />}
        </span>
      </div>
      {(caption || box) && (
        <div className="px-page py-3 text-center text-white">
          {caption && <p className="font-medium">{caption}</p>}
          {box && <p className="text-sm text-white/70">{t('review.photoHint')}</p>}
        </div>
      )}
    </div>,
    document.body,
  )
}
