import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type Invite } from '../services/types'
import { inviteLink } from '../lib/pendingInvite'
import { shareText } from '../lib/share'
import { useAmIOwner, useHousehold, useMyHousehold } from '../state/household'
import { useSignedInSession } from '../state/session'
import { useOnline } from '../lib/online'
import { Button, Card, ConfirmAction, TextField } from './ui'

export const formatInviteCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`

export function HouseholdCard() {
  const { t, i18n } = useTranslation()
  const { households } = useServices()
  const { household, members, all } = useMyHousehold()
  const { reload, patch } = useHousehold()
  const session = useSignedInSession()
  const owner = useAmIOwner()
  const online = useOnline()
  const [renaming, setRenaming] = useState(false)
  const [newName, setNewName] = useState(household.name)
  const [invite, setInvite] = useState<Invite | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let active = true
    households
      .getActiveInvite(household.id)
      .then((i) => active && setInvite(i))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [households, household.id])

  async function newInvite() {
    setBusy(true)
    setError(null)
    try {
      setInvite(await households.createInvite(household.id))
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setBusy(false)
    }
  }

  const message = invite
    ? t('household.shareText', { household: household.name, code: formatInviteCode(invite.code), url: inviteLink(invite.code) })
    : ''

  const explain = (e: unknown) => setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))

  async function rename() {
    if (!newName.trim()) return
    setBusy(true)
    setError(null)
    try {
      const updated = await households.update(household.id, { name: newName })
      patch({ data: { household: updated } })
      setRenaming(false)
    } catch (e) {
      explain(e)
    } finally {
      setBusy(false)
    }
  }

  async function removeMember(userId: string) {
    setError(null)
    try {
      await households.removeMember(household.id, userId)
      await reload()
    } catch (e) {
      explain(e)
    }
  }

  async function leave() {
    setError(null)
    try {
      await households.leave(household.id)
      await reload() // Opens another household, or the setup screen when none is left.
    } catch (e) {
      explain(e)
    }
  }

  const others = members.filter((m) => m.userId !== session.userId)
  const nextOwner = owner && others.length > 0 ? others[0].displayName : null
  const leaveQuestion =
    others.length === 0
      ? t('household.leaveLast')
      : nextOwner
        ? t(all.length > 1 ? 'household.leaveOwnerSeveral' : 'household.leaveOwner', { name: nextOwner })
        : t(all.length > 1 ? 'household.leaveMemberSeveral' : 'household.leaveMember')

  async function share() {
    setCopied((await shareText(t('app.name'), message)) === 'copied')
  }

  const expires =
    invite &&
    new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }).format(invite.expiresAt)

  return (
    <Card className="flex flex-col gap-4">
      {renaming ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void rename()
          }}
        >
          <TextField label={t('household.nameLabel')} value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} />
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" busy={busy} disabled={!newName.trim() || !online}>
              {t('household.saveName')}
            </Button>
            <Button variant="ghost" className="flex-1" onClick={() => setRenaming(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-lg font-bold break-words">{household.name}</h3>
            <p className="text-sm text-muted">{t('household.memberCount', { count: members.length })}</p>
          </div>
          <Button
            variant="ghost"
            disabled={!online}
            onClick={() => {
              setNewName(household.name)
              setRenaming(true)
            }}
          >
            {t('household.rename')}
          </Button>
        </div>
      )}

      <ul className="flex flex-col gap-2" aria-label={t('household.members')}>
        {members.map((m) => (
          <li key={m.userId} className="flex flex-col gap-2">
            <div className="flex min-h-touch items-center justify-between gap-2">
              <span>
                {m.displayName}
                {m.userId === session.userId && <span className="text-muted"> ({t('household.you')})</span>}
              </span>
              {m.role === 'owner' && <span className="text-sm text-muted">{t('household.owner')}</span>}
            </div>
            {owner && m.userId !== session.userId && (
              <ConfirmAction
                label={t('household.removeMember', { name: m.displayName })}
                question={t('household.removeQuestion', { name: m.displayName })}
                confirmLabel={t('household.removeConfirm')}
                cancelLabel={t('common.cancel')}
                disabled={!online}
                onConfirm={() => removeMember(m.userId)}
              />
            )}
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
            <Button variant="ghost" busy={busy} disabled={!online} onClick={() => void newInvite()}>
              {t('household.newCode')}
            </Button>
          </>
        ) : (
          <>
            <p className="text-muted">{t('household.inviteIntro')}</p>
            <Button busy={busy} disabled={!online} onClick={() => void newInvite()}>
              {t('household.createCode')}
            </Button>
          </>
        )}
      </div>

      <div className="border-t border-border pt-4">
        <ConfirmAction
          label={t('household.leave')}
          question={leaveQuestion}
          confirmLabel={t('household.leaveConfirm')}
          cancelLabel={t('common.cancel')}
          disabled={!online}
          onConfirm={leave}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </Card>
  )
}
