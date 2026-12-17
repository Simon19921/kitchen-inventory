import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { ComponentType, SVGProps } from 'react'
import { HomeIcon, ListIcon, MoreIcon, PotIcon } from './icons'

type Tab = { to: string; key: 'home' | 'recipes' | 'list' | 'more'; Icon: ComponentType<SVGProps<SVGSVGElement>> }

export const TABS: Tab[] = [
  { to: '/', key: 'home', Icon: HomeIcon },
  { to: '/recipes', key: 'recipes', Icon: PotIcon },
  { to: '/list', key: 'list', Icon: ListIcon },
  { to: '/more', key: 'more', Icon: MoreIcon },
]

export function BottomNav() {
  const { t } = useTranslation()
  return (
    <nav
      aria-label={t('nav.label')}
      className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto flex h-nav max-w-[480px]">
        {TABS.map(({ to, key, Icon }) => (
          <li key={key} className="flex-1">
            <NavLink
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex h-full min-h-touch flex-col items-center justify-center gap-1 text-xs ${
                  isActive ? 'font-semibold text-accent' : 'text-muted'
                }`
              }
            >
              <Icon width={24} height={24} />
              <span>{t(`nav.${key}`)}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
