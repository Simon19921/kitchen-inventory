import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type Invite } from '../services/types'
import { useMyHousehold } from '../state/household'
import { useSignedInSession } from '../state/session'
import { Button, Card } from './ui'

export const formatInviteCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`

export function HouseholdCard() {
  const { t, i18n } = useTranslation()
  const { households } = useServices()
  const { household, members } = useMyHousehold()
  const session = useSignedInSession()
  const [invite, setInvite] = useState<Invite | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let active = true
    households
      .getActiveInvite()
      .then((i) => active && setInvite(i))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [households])

  async function newInvite() {
    setBusy(true)
    setError(null)
    try {
      setInvite(await households.createInvite())
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setBusy(false)
    }
  }

  const shareText = invite
    ? t('household.shareText', { code: formatInviteCode(invite.code), url: window.location.origin })
    : ''

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: t('app.name'), text: shareText })
      } catch {
        // User closed the share sheet.
      }
      return
    }
    await navigator.clipboard?.writeText(shareText)
    setCopied(true)
  }

  const expires =
    invite &&
    new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }).format(invite.expiresAt)

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-bold">{household.name}</h2>
        <p className="text-sm text-muted">{t('household.memberCount', { count: members.length })}</p>
      </div>

      <ul className="flex flex-col gap-2" aria-label={t('household.members')}>
        {members.map((m) => (
          <li key={m.userId} className="flex items-center justify-between gap-2">
            <span>
              {m.displayName}
              {m.userId === session.userId && <span className="text-muted"> ({t('household.you')})</span>}
            </span>
            {m.role === 'owner' && <span className="text-sm text-muted">{t('household.owner')}</span>}
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-3 border-t border-border pt-4">
        <h3 className="font-semibold">{t('household.inviteTitle')}</h3>
        {invite ? (
          <>
            <p className="text-muted">{t('household.inviteHelp')}</p>
            <p
              className="rounded-card bg-card-raised py-3 text-center font-mono text-2xl font-bold tracking-[0.2em] text-accent"
              aria-label={t('household.inviteCodeIs', { code: invite.code.split('').join(' ') })}
            >
              {formatInviteCode(invite.code)}
            </p>
            <p className="text-sm text-muted">{t('household.inviteExpires', { date: expires })}</p>
            <Button onClick={() => void share()}>{copied ? t('household.copied') : t('household.share')}</Button>
            <Button variant="ghost" busy={busy} onClick={() => void newInvite()}>
              {t('household.newCode')}
            </Button>
          </>
        ) : (
          <>
            <p className="text-muted">{t('household.inviteIntro')}</p>
            <Button busy={busy} onClick={() => void newInvite()}>
              {t('household.createCode')}
            </Button>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-warn">
            {error}
          </p>
        )}
      </div>
    </Card>
  )
}
