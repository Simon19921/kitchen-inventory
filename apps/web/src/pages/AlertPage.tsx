import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ExpiryLabel } from '../components/ExpiryLabel'
import { FoodIcon } from '../components/FoodIcon'
import { BellIcon, ChevronRightIcon } from '../components/icons'
import { Button, Spinner } from '../components/ui'
import { sortBySoonestExpiry } from '../lib/inventory'
import { useInventory } from '../state/inventory'
import { useMyHousehold } from '../state/household'
import { HouseholdSwitcher } from '../components/HouseholdSwitcher'

/** Choose ingredients takes at most 10. */
const MAX_IDEAS = 10
const linkButton = 'flex min-h-touch items-center justify-center rounded-pill px-5 text-base font-semibold'

/** Opened from an expiry notification (/alert?items=id,id): the food it was about (Spec section 11). */
export function AlertPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { items } = useInventory()
  const ids = new Set((params.get('items') ?? '').split(',').filter(Boolean))
  // Food used up or removed since the notification is simply left out.
  const found = sortBySoonestExpiry((items ?? []).filter((i) => ids.has(i.id) && i.status !== 'used_up'), i18n.resolvedLanguage)
  const one = found.length === 1 ? found[0] : null
  // In several households (M10): food not found here may be in another one.
  const elsewhere = useMyHousehold().all.length > 1 && items !== null && [...ids].some((id) => !items.some((i) => i.id === id))

  return (
    <div className="flex flex-col items-center gap-6 pt-8 text-center">
      <div className="flex size-28 items-center justify-center rounded-full bg-card">
        <BellIcon width={56} height={56} className="text-accent" />
      </div>
      {items === null ? (
        <Spinner className="size-8 text-accent" />
      ) : found.length === 0 ? (
        <h1 className="text-xl font-bold">{t(elsewhere ? 'alerts.otherHouseholdTitle' : 'alerts.nothingLeft')}</h1>
      ) : one ? (
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-bold">{t('alerts.alertOne', { name: one.name })}</h1>
          <p className="text-lg">
            <ExpiryLabel expiresOn={one.expiresOn} />
          </p>
        </div>
      ) : (
        <div className="flex w-full flex-col gap-4">
          <h1 className="text-2xl font-bold">{t('alerts.alertMany', { count: found.length })}</h1>
          <ul className="flex flex-col gap-2 text-left">
            {found.map((i) => (
              <li key={i.id}>
                <Link to={`/inventory/${i.id}`} className="flex min-h-touch items-center gap-3 rounded-card bg-card px-4 py-3">
                  <FoodIcon category={i.category} name={i.name} canonicalName={i.canonicalName} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="line-clamp-2 font-semibold wrap-anywhere">{i.name}</span>
                    <span className="text-sm">
                      <ExpiryLabel expiresOn={i.expiresOn} />
                    </span>
                  </span>
                  <ChevronRightIcon className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {elsewhere && (
        <div className="flex w-full flex-col gap-2 text-left">
          <p className="text-muted">{t('alerts.otherHousehold')}</p>
          <HouseholdSwitcher />
        </div>
      )}
      <div className="flex w-full flex-col gap-3">
        {one ? (
          <Link to={`/inventory/${one.id}`} className={`${linkButton} bg-accent text-on-accent`}>
            {t('alerts.viewItem')}
          </Link>
        ) : (
          <Link to="/inventory" className={`${linkButton} bg-accent text-on-accent`}>
            {t('alerts.viewAll')}
          </Link>
        )}
        {found.length > 0 && (
          <Link to={`/recipes?use=${found.slice(0, MAX_IDEAS).map((i) => i.id).join(',')}`} className={`${linkButton} border border-accent text-accent`}>
            {t('chefPick.ideas')}
          </Link>
        )}
        <Button variant="ghost" onClick={() => navigate('/', { replace: true })}>
          {t('alerts.dismiss')}
        </Button>
      </div>
    </div>
  )
}
