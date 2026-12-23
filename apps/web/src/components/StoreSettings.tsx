import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card } from './ui'
import { useServices } from '../services/ServicesContext'
import { BANNERS, ONLINE_BANNERS, ServiceError, type Banner } from '../services/types'
import { useMyHousehold, useCan } from '../state/household'
import { ensureLanguage } from '../i18n'
import { useStores } from '../state/stores'
import { useOnline } from '../lib/online'

/**
 * More → Stores: the chains Price Check compares, ticked from the ones the app has prices for
 * (owner request 2026-12-20: no addresses, no other stores). Shared by the household; no prices.
 */
export function StoresCard() {
  const { manage } = useCan()
  const { t } = useTranslation()
  const { stores: service } = useServices()
  const { household } = useMyHousehold()
  const { stores, rawStores, setStores, failed } = useStores(household.id)
  const online = useOnline()
  const [busy, setBusy] = useState<Banner | null>(null)
  const [error, setError] = useState<string | null>(null)
  const errorText = (e: unknown) => t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`)

  async function toggle(banner: Banner) {
    setError(null)
    setBusy(banner)
    const current = rawStores ?? []
    const ticked = current.find((s) => s.banner === banner)
    try {
      if (ticked) {
        await service.remove(ticked.id)
        setStores(current.filter((s) => s.id !== ticked.id))
      } else {
        // The name kept in the database is the chain's English name; the app shows it in its language.
        if (!(await ensureLanguage('en'))) throw new ServiceError('network')
        const added = await service.add(household.id, banner, t(`stores.chain.${banner}`, { lng: 'en' }))
        setStores([...current, added])
      }
    } catch (e) {
      setError(errorText(e))
      // Ticked on another phone, or saved without an answer: show what the server has.
      await service.list(household.id).then(setStores, () => undefined)
    } finally {
      setBusy(null)
    }
  }

  const ticked = new Set((stores ?? []).map((s) => s.banner))
  const locked = !online || !manage
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('stores.title')}</h2>
      <p className="text-sm text-muted">{t('stores.intro')}</p>
      {stores && (
        <ul className="flex flex-col gap-1" aria-label={t('stores.title')}>
          {BANNERS.map((banner) => (
            <li key={banner}>
              <label
                className={`flex min-h-touch items-center gap-3 rounded-card bg-card-raised px-3 py-2 ${locked ? 'opacity-60' : 'cursor-pointer'}`}
              >
                <input
                  type="checkbox"
                  checked={ticked.has(banner)}
                  disabled={locked || busy !== null}
                  onChange={() => void toggle(banner)}
                  aria-describedby={`chain-hint-${banner}`}
                  className="size-6 shrink-0 accent-[var(--color-accent)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{t(`stores.chain.${banner}`)}</span>
                  <span id={`chain-hint-${banner}`} className="block text-sm text-muted">
                    {t(ONLINE_BANNERS.includes(banner) ? 'stores.pricesOnline' : 'stores.pricesByHand')}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {!manage && <p className="text-sm text-muted">{t('roles.managersOnly')}</p>}
      {(error || (failed !== null && !stores)) && (
        <p role="alert" className="text-sm text-warn">
          {error ?? errorText(failed)}
        </p>
      )}
    </Card>
  )
}
