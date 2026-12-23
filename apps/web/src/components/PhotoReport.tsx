import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Disclosure } from './Disclosure'
import { PhotoViewer } from './PhotoZoom'
import { Button, TextField } from './ui'
import { foundIn } from '../lib/photoReport'
import type { ReviewItem } from '../lib/proposals'
import type { PhotoSource, ProposedItem, ServiceError } from '../services/types'

/** The last look again at a photo: the names it added, or why it failed. */
export type Look = { names: string[]; error?: ServiceError }

type Props = {
  photos: { url: string; location: PhotoSource }[]
  /** Everything read, as the AI gave it. */
  read: ProposedItem[]
  items: ReviewItem[]
  /** Per photo: packages the AI saw but couldn't name. */
  unnamed: Record<number, number>
  unread: number[]
  looks: Record<number, Look>
  /** The photo being looked at again. */
  looking?: number
  disabled: boolean
  onLookAgain: (n: number) => void
  /** Adds food seen in photo `n`; false when it was in the list already. */
  onAdd: (n: number, name: string) => boolean
}

/**
 * What was found in each photo (owner request 2026-12-23), folded above the list: see what the AI
 * missed, ask it to look again, or add the food by hand. Both add to the list below.
 */
export function PhotoReport({ photos, items, read, unnamed, unread, ...rest }: Props) {
  const { t } = useTranslation()
  // Nothing found: open from the start. Kept so that adding the first food doesn't close it.
  const [startOpen] = useState(items.length === 0)
  const missed = Object.values(unnamed).reduce((a, b) => a + b, 0)
  const summary = [
    t('review.photosCount', { count: photos.length }),
    t('review.photoFound', { count: items.length }),
    ...(missed > 0 ? [t('review.photosUnnamed', { count: missed })] : []),
  ].join(' · ')
  return (
    <Disclosure
      className="rounded-card bg-card px-4"
      open={startOpen || undefined}
      title={
        <>
          {t('review.photosTitle')}
          <span className="block text-sm font-normal text-muted">{summary}</span>
        </>
      }
    >
      <ul className="flex flex-col divide-y divide-border">
        {photos.map((p, n) => (
          <PhotoRow key={p.url} n={n} photo={p} items={items} read={read} unnamed={unnamed[n] ?? 0} notRead={unread.includes(n)} {...rest} />
        ))}
      </ul>
      <p className="text-sm text-muted">{t('review.lookAgainHint')}</p>
    </Disclosure>
  )
}

function PhotoRow({ n, photo, items, read, unnamed, notRead, looks, looking, disabled, onLookAgain, onAdd }: Omit<Props, 'photos' | 'unnamed' | 'unread'> & { n: number; photo: Props['photos'][number]; unnamed: number; notRead: boolean }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [said, setSaid] = useState<string | null>(null)
  const picture = useRef<HTMLButtonElement>(null)
  const found = foundIn(n, read, items)
  const look = looks[n]
  const place = photo.location === 'groceries' || photo.location === 'receipt' ? t(`scan.${photo.location}`) : t(`location.${photo.location}`)
  const title = t('review.photoNumber', { n: n + 1, place })

  function add() {
    const typed = name.trim()
    if (!typed) return
    setSaid(t(onAdd(n, typed) ? 'review.addedFood' : 'review.alreadyListed', { name: typed }))
    // Stays open: there may be more to add from the same photo.
    setName('')
  }

  return (
    <li className="flex flex-col gap-3 py-4 first:pt-1">
      <div className="flex gap-3">
        <button ref={picture} type="button" onClick={() => setOpen(true)} aria-label={t('review.photoEnlarge', { n: n + 1 })} className="size-24 shrink-0 self-start overflow-hidden rounded-card bg-black">
          <img src={photo.url} alt="" className="size-full object-cover" />
        </button>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{title}</h3>
          <p className={`text-sm ${notRead ? 'text-warn' : 'text-muted'}`}>
            {notRead ? t('review.photoNotRead') : [t('review.photoFound', { count: found.length }), ...(unnamed > 0 ? [t('review.photosUnnamed', { count: unnamed })] : [])].join(' · ')}
          </p>
          {found.length > 0 && (
            <ul className="mt-1 flex flex-wrap gap-x-1 text-sm" aria-label={t('review.photoList', { n: n + 1 })}>
              {found.map((f, i) => (
                <li key={f.name} className="wrap-anywhere">
                  <span className={f.ticked ? '' : 'text-muted line-through'}>{f.name}</span>
                  {i < found.length - 1 && ','}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" className="flex-auto px-3!" busy={looking === n} disabled={disabled || looking !== undefined} onClick={() => { setSaid(null); onLookAgain(n) }} aria-label={t('review.lookAgainLabel', { n: n + 1 })}>
          {t('review.lookAgain')}
        </Button>
        <Button variant="secondary" className="flex-auto px-3!" disabled={disabled} aria-expanded={adding} onClick={() => setAdding((v) => !v)} aria-label={t('review.addFoodLabel', { n: n + 1 })}>
          {t('review.addFood')}
        </Button>
      </div>
      {adding && (
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <div className="min-w-0 flex-1">
            <TextField id={`photo-food-${n}`} label={t('review.addFoodField')} value={name} maxLength={120} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </div>
          <Button type="submit" disabled={disabled || !name.trim()}>
            {t('review.addFoodAdd')}
          </Button>
        </form>
      )}
      <div role="status" className="text-sm empty:hidden">
        {said ?? (looking === n ? t('review.lookingAgain') : look && !look.error ? (look.names.length > 0 ? t('review.moreFound', { count: look.names.length, names: look.names.join(', ') }) : t('review.noMoreFound')) : null)}
      </div>
      {look?.error && looking !== n && (
        <p role="alert" className="text-sm text-warn">
          {t(`errors.${look.error.code}`)}
        </p>
      )}
      {open && (
        <PhotoViewer
          src={photo.url}
          name={title}
          title={title}
          caption={title}
          onClose={() => {
            setOpen(false)
            picture.current?.focus()
          }}
        />
      )}
    </li>
  )
}
