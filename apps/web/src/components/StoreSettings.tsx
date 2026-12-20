import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, SelectField, TextField } from './ui'
import { TrashIcon } from './icons'
import { useServices } from '../services/ServicesContext'
import { BANNERS, ServiceError, type Banner, type Store, type StoreFields } from '../services/types'
import { useMyHousehold, useCan } from '../state/household'
import { useStores } from '../state/stores'
import { useOnline } from '../lib/online'

/** A website the database accepts: https, no spaces, at most 200 characters. */
function cleanWebsite(text: string): string | null | false {
  const t = text.trim()
  if (!t) return null
  try {
    const url = new URL(t)
    return url.protocol === 'https:' && !/\s/.test(t) && t.length <= 200 ? t : false
  } catch {
    return false
  }
}

/** The chain a store's name points to ("Super C Laval" → Super C), for a new store whose chain
 *  wasn't picked. English and French names; accents and case ignored. */
const CHAIN_NAMES: [string, Banner][] = [
  ['super c', 'superc'],
  ['metro', 'metro'],
  ['maxi', 'maxi'],
  ['iga', 'iga'],
  ['provigo', 'provigo'],
  ['giant tiger', 'gianttiger'],
  ['tigre geant', 'gianttiger'],
  ['wholesale club', 'wholesaleclub'],
  ['club entrepot', 'wholesaleclub'],
  ['voila', 'voila'],
]
export function guessChain(name: string): Banner {
  const n = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
  return CHAIN_NAMES.find(([key]) => n === key || n.startsWith(`${key} `))?.[1] ?? 'other'
}

/** More → Stores (Spec section 11, Settings): the household's stores for Price Check. No prices. */
export function StoresCard() {
  const { manage } = useCan()
  const { t } = useTranslation()
  const { stores: service } = useServices()
  const { household } = useMyHousehold()
  const { stores, setStores, failed } = useStores(household.id)
  const online = useOnline()
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const errorText = (e: unknown) => t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`)

  async function remove(store: Store) {
    setError(null)
    try {
      await service.remove(store.id)
      setStores((stores ?? []).filter((s) => s.id !== store.id))
    } catch (e) {
      setError(errorText(e))
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('stores.title')}</h2>
      <p className="text-sm text-muted">{t('stores.intro')}</p>
      {stores && stores.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label={t('stores.title')}>
          {stores.map((s) =>
            editing === s.id ? (
              <li key={s.id}>
                <StoreForm
                  id={`store-${s.id}`}
                  initial={s}
                  submitLabel={t('common.save')}
                  disabled={!online}
                  onCancel={() => setEditing(null)}
                  onSubmit={async (fields) => {
                    const saved = await service.update(s.id, fields)
                    setStores((stores ?? []).map((x) => (x.id === s.id ? saved : x)))
                    setEditing(null)
                  }}
                />
              </li>
            ) : (
              <li key={s.id} className="flex items-center gap-2 rounded-card bg-card-raised pl-3">
                <button
                  type="button"
                  disabled={!online || !manage}
                  onClick={() => setEditing(s.id)}
                  className="min-h-touch min-w-0 flex-1 py-2 text-left disabled:opacity-50"
                >
                  {/* Spoken as "Edit Metro, address": the visible text stays part of the name. */}
                  <span className="sr-only">{t('stores.edit')}</span>{' '}
                  <span className="block truncate font-medium">{s.name}</span>{' '}
                  <span className="block truncate text-sm text-muted">{s.address ?? t('stores.noAddress')}</span>
                </button>
                <button
                  type="button"
                  disabled={!online || !manage}
                  onClick={() => void remove(s)}
                  aria-label={t('stores.remove', { name: s.name })}
                  className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted disabled:opacity-50"
                >
                  <TrashIcon width={20} height={20} />
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      {!manage && <p className="text-sm text-muted">{t('roles.managersOnly')}</p>}
      {manage && (
      <StoreForm
          id="store-new"
          submitLabel={t('stores.add')}
          disabled={!online}
          onSubmit={async (fields) => {
            const added = await service.add(household.id, fields)
            setStores([...(stores ?? []), added])
          }}
        />
      )}
      {(error || (failed !== null && !stores)) && (
        <p role="alert" className="text-sm text-warn">
          {error ?? errorText(failed)}
        </p>
      )}
    </Card>
  )
}

function StoreForm({
  id,
  initial,
  submitLabel,
  disabled,
  onSubmit,
  onCancel,
}: {
  id: string
  initial?: Store
  submitLabel: string
  disabled: boolean
  onSubmit: (fields: StoreFields) => Promise<void>
  onCancel?: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(initial?.name ?? '')
  const [address, setAddress] = useState(initial?.address ?? '')
  const [website, setWebsite] = useState(initial?.website ?? '')
  const [banner, setBanner] = useState<Banner>(initial?.banner ?? 'other')
  // A new store's chain follows its name until the chain is picked by hand.
  const [bannerPicked, setBannerPicked] = useState(!!initial)
  const [websiteError, setWebsiteError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const site = cleanWebsite(website)
    if (site === false) {
      setWebsiteError(t('stores.badWebsite'))
      return
    }
    setWebsiteError(null)
    setBusy(true)
    try {
      await onSubmit({ name: name.trim(), address: address.trim() || null, website: site, banner })
      if (!initial) {
        setName('')
        setAddress('')
        setWebsite('')
        setBanner('other')
        setBannerPicked(false)
      }
    } catch (err) {
      setError(t(`errors.${err instanceof ServiceError ? err.code : 'unknown'}`))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className={`flex flex-col gap-3 ${initial ? 'rounded-card border border-border p-3' : ''}`}>
      <TextField id={`${id}-name`} label={t('stores.nameLabel')} value={name} maxLength={60} onChange={(e) => {
          setName(e.target.value)
          if (!bannerPicked) setBanner(guessChain(e.target.value))
        }} autoFocus={!!initial} />
      <SelectField
        id={`${id}-chain`}
        label={t('stores.chainLabel')}
        value={banner}
        onChange={(e) => {
          setBanner(e.target.value as Banner)
          setBannerPicked(true)
        }}
        options={BANNERS.map((b) => ({ value: b, label: t(`stores.chain.${b}`) }))}
      />
      <TextField id={`${id}-address`} label={t('stores.addressLabel')} value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} />
      <TextField
        id={`${id}-website`}
        label={t('stores.websiteLabel')}
        value={website}
        maxLength={200}
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        onChange={(e) => setWebsite(e.target.value)}
        hint={t('stores.websiteHint')}
        error={websiteError}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={initial ? 'primary' : 'secondary'} busy={busy} disabled={disabled || !name.trim()}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </form>
  )
}
