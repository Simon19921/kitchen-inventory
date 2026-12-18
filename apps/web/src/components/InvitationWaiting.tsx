import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { clearPendingInvite, getPendingInvite } from '../lib/pendingInvite'
import { Button } from './ui'

/**
 * Someone already in a household opened another household's invite link (M10): the code waits
 * on this phone, and More → Household offers to join with it.
 */
export function InvitationWaiting() {
  const { t } = useTranslation()
  const [code, setCode] = useState(getPendingInvite)
  if (!code) return null
  return (
    <section role="status" className="flex flex-col gap-3 rounded-card border border-accent/40 bg-card p-4">
      <p className="font-semibold">{t('households.invitationWaiting')}</p>
      <div className="flex gap-2">
        <Link
          to="/more/household"
          className="flex min-h-touch flex-1 items-center justify-center rounded-pill bg-accent px-4 font-semibold text-on-accent"
        >
          {t('households.seeInvitation')}
        </Link>
        <Button
          variant="ghost"
          className="flex-1"
          onClick={() => {
            clearPendingInvite()
            setCode(null)
          }}
        >
          {t('households.dismiss')}
        </Button>
      </div>
    </section>
  )
}
