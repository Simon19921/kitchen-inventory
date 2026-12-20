import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useMyDisplayName, useMyHousehold } from '../state/household'
import { UserIcon } from './icons'

/**
 * Who is signed in and which household they are in: the person button at the top right of Home,
 * as in the mockup (2026-12-20, was a full-width card). Opens More → Household.
 */
export function WhoAmI() {
  const { t } = useTranslation()
  const { household, members } = useMyHousehold()
  const name = useMyDisplayName()
  const label = `${t('home.whoAmIPrefix')} ${name}, ${household.name} · ${t('household.memberCount', { count: members.length })}`
  return (
    <Link
      to="/more/household"
      aria-label={label}
      title={label}
      className="flex size-12 shrink-0 items-center justify-center rounded-pill text-accent active:bg-card-raised"
    >
      <UserIcon width={28} height={28} />
    </Link>
  )
}
