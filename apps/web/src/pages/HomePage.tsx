import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { ComponentType, SVGProps } from 'react'
import { BellIcon, CartIcon, ChefHatIcon, ChevronRightIcon, FridgeIcon, PotIcon, TagIcon } from '../components/icons'
import { SyncStatus } from '../components/SyncStatus'
import { InstallGuide } from '../components/InstallGuide'
import { WhoAmI } from '../components/WhoAmI'
import { HouseholdSwitcher } from '../components/HouseholdSwitcher'
import { InvitationWaiting } from '../components/InvitationWaiting'
import { useMyDisplayName } from '../state/household'
import { useInventory } from '../state/inventory'
import { EXPIRING_SOON_DAYS, expiringSoon } from '../lib/inventory'
import { ExpiryLabel } from '../components/ExpiryLabel'
import { FoodIcon } from '../components/FoodIcon'
import { ThisMonth } from '../components/ThisMonth'
import { LeftoversToEat } from '../components/LeftoversToEat'
import { ChefPickCard } from '../components/ChefPickCard'
import { TodayMeals } from '../components/TodayMeals'
import { EatLine } from '../components/EatReminder'
import { TellBar } from '../components/TellBar'

type Tile = { to: string; key: 'inventory' | 'recipes' | 'list' | 'prices'; Icon: ComponentType<SVGProps<SVGSVGElement>> }

const TILES: Tile[] = [
  { to: '/inventory', key: 'inventory', Icon: FridgeIcon },
  { to: '/recipes', key: 'recipes', Icon: PotIcon },
  { to: '/list', key: 'list', Icon: CartIcon },
  { to: '/prices', key: 'prices', Icon: TagIcon },
]

export function HomePage() {
  const { t } = useTranslation()
  const name = useMyDisplayName()
  const { items } = useInventory()
  const soon = expiringSoon(items ?? [], EXPIRING_SOON_DAYS).slice(0, 3)
  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center gap-3 pt-2">
        <ChefHatIcon width={48} height={48} className="shrink-0 text-accent" />
        <p className="min-w-0 flex-1 text-2xl font-bold leading-tight">{t('app.name')}</p>
        <WhoAmI />
      </header>

      <HouseholdSwitcher />
      <InvitationWaiting />

      <div className="text-center">
        <h1 className="text-2xl font-bold">{t('home.welcome', { name })}</h1>
        <p className="mt-1 text-muted">{t('app.tagline')}</p>
      </div>

      <TellBar />

      <ul className="grid grid-cols-2 gap-3">
        {TILES.map(({ to, key, Icon }) => (
          <li key={key}>
            <Link
              to={to}
              className="flex h-full min-h-28 flex-col items-center justify-center gap-1.5 rounded-card bg-card p-3 text-center active:bg-card-raised"
            >
              <Icon width={36} height={36} className="text-accent" />
              <span className="font-semibold">{t(`home.tiles.${key}.title`)}</span>
              <span className="text-sm text-muted">{t(`home.tiles.${key}.subtitle`)}</span>
            </Link>
          </li>
        ))}
      </ul>

      <EatLine />
      <TodayMeals />
      <ChefPickCard />
      <LeftoversToEat />

      <InstallGuide dismissible />

      <SyncStatus />

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-bold">{t('home.expiringSoon')}</h2>
          <Link to="/inventory" className="flex min-h-touch items-center gap-1 text-accent">
            {t('home.viewAll')}
            <ChevronRightIcon width={18} height={18} />
          </Link>
        </div>
        {soon.length === 0 ? (
          <div className="flex items-center gap-3 rounded-card bg-card p-4 text-muted">
            <BellIcon className="text-muted" />
            <p>{t('home.nothingExpiring')}</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-2" aria-label={t('home.expiringSoon')}>
            {soon.map((item) => (
              <li key={item.id}>
                <Link to={`/inventory/${item.id}`} className="flex items-center gap-3 rounded-card bg-card p-2 pr-4 active:bg-card-raised">
                  <FoodIcon category={item.category} name={item.name} canonicalName={item.canonicalName} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{item.name}</span>
                    <span className="block text-sm">
                      <ExpiryLabel expiresOn={item.expiresOn} />
                    </span>
                  </span>
                  <BellIcon className="shrink-0 text-accent" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ThisMonth />
    </div>
  )
}
