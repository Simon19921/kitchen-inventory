import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useMyHousehold } from '../state/household'
import { useSignedInSession } from '../state/session'
import { ChevronRightIcon, UserIcon } from './icons'

/** Who is signed in and which household they are in. Opens More for details. */
export function WhoAmI() {
  const { t } = useTranslation()
  const session = useSignedInSession()
  const { household, members } = useMyHousehold()
  const me = members.find((m) => m.userId === session.userId)
  const name = me?.displayName || session.email
  return (
    <Link
      to="/more"
      aria-label={t('home.whoAmILabel', { name, household: household.name })}
      className="flex min-h-touch items-center gap-3 rounded-card bg-card px-4 py-3 active:bg-card-raised"
    >
      <UserIcon className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{name}</span>
        <span className="block truncate text-sm text-muted">
          {household.name} · {t('household.memberCount', { count: members.length })}
        </span>
      </span>
      <ChevronRightIcon width={20} height={20} className="shrink-0 text-muted" />
    </Link>
  )
}
