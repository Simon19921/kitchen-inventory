import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatInviteCode } from './HouseholdCard'
import { inviteLink } from '../lib/pendingInvite'
import { shareText } from '../lib/share'
import { useServices } from '../services/ServicesContext'
import { ServiceError } from '../services/types'
import { Button, Card } from './ui'
import { useMyHousehold } from '../state/household'

/**
 * Invite someone to use the app with their own, separate household. Sign-up is by invitation
 * only, so each share carries a fresh one-time code (7 days); a share that was not sent
 * deletes its code.
 */
export function ShareAppCard() {
  const { t } = useTranslation()
  const { households } = useServices()
  const { household } = useMyHousehold()
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function share() {
    setBusy(true)
    setError(null)
    try {
      const invite = await households.createAppInvite(household.id)
      const result = await shareText(
        t('app.name'),
        t('shareApp.text', { url: inviteLink(invite.code), code: formatInviteCode(invite.code) }),
      )
      setCopied(result === 'copied')
      if (result === 'cancelled' || result === 'failed') {
        // Nobody received it: delete it, so closed share sheets never use up the 10 waiting codes.
        await households.revokeInvite(invite.code).catch(() => undefined)
        if (result === 'failed') setError(t('shareApp.failed'))
      }
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('shareApp.title')}</h2>
      <p className="text-muted">{t('shareApp.body')}</p>
      <Button variant="secondary" busy={busy} disabled={busy} onClick={() => void share()}>
        {copied ? t('household.copied') : t('shareApp.button')}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </Card>
  )
}
