import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Disclosure } from './Disclosure'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type Member, type Role } from '../services/types'
import { useCan, useHousehold, useMyHousehold, useMyRole } from '../state/household'
import { useOnline } from '../lib/online'
import { Button, ConfirmAction, TextField } from './ui'

/** Levels someone else can be given (the owner is handed over with "Make owner"). */
export const ASSIGNABLE: Role[] = ['manager', 'member', 'recipes']
export const ROLES: Role[] = ['owner', 'manager', 'member', 'recipes']

/** Owner or manager: a member's name in this household, level, ownership and removal. */
export function MemberPanel({ member, onClose }: { member: Member; onClose: () => void }) {
  const { t } = useTranslation()
  const { households } = useServices()
  const { household } = useMyHousehold()
  const { reload } = useHousehold()
  const myRole = useMyRole()
  const online = useOnline()
  const ownName = member.ownName ?? member.displayName
  const [name, setName] = useState(member.nickname ?? '')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  // The member became the owner, or my level no longer allows this: nothing left to manage here.
  const { manage } = useCan()
  const over = !manage || member.role === 'owner'
  useEffect(() => {
    if (over) onClose()
  }, [over, onClose])

  /** True when it worked. */
  async function run(what: string, action: () => Promise<void>, done: string | null) {
    setBusy(what)
    setError(null)
    setSaved(null)
    try {
      await action()
      await reload()
      setSaved(done)
      return true
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
      // It may be saved with only its answer lost: show what the server has now.
      await reload().catch(() => {})
      return false
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-card bg-card-raised p-3">
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void run('name', () => households.setMemberName(household.id, member.userId, name.trim() || null), t('roles.nameSaved'))
        }}
      >
        <TextField
          label={t('roles.nameLabel')}
          hint={t('roles.nameHint', { name: ownName })}
          value={name}
          maxLength={60}
          placeholder={ownName}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" variant="secondary" busy={busy === 'name'} disabled={!online || (name.trim() || null) === (member.nickname ?? null)}>
          {t('roles.saveName')}
        </Button>
      </form>

      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-1 font-semibold">{t('roles.levelLabel')}</legend>
        {ASSIGNABLE.map((r) => (
          <label key={r} className="flex min-h-touch cursor-pointer items-start gap-3 rounded-card bg-card p-3">
            <input
              type="radio"
              name={`role-${member.userId}`}
              className="mt-1 size-5 accent-[var(--color-accent)]"
              checked={member.role === r}
              disabled={!online || busy !== null}
              onChange={() => void run('role', () => households.setMemberRole(household.id, member.userId, r), t('roles.levelSaved'))}
            />
            <span>
              <span className="block font-medium">{t(`roles.${r}`)}</span>
              <span className="block text-sm text-muted">{t(`roles.${r}Help`)}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {myRole === 'owner' && (
        <ConfirmAction
          label={t('roles.makeOwner', { name: member.displayName })}
          question={t('roles.makeOwnerQuestion', { name: member.displayName })}
          confirmLabel={t('roles.makeOwnerConfirm')}
          cancelLabel={t('common.cancel')}
          disabled={!online}
          onConfirm={() => run('owner', () => households.setMemberRole(household.id, member.userId, 'owner'), null).then((ok) => { if (ok) onClose() })}
        />
      )}
      <ConfirmAction
        label={t('household.removeMember', { name: member.displayName })}
        question={t('household.removeQuestion', { name: member.displayName })}
        confirmLabel={t('household.removeConfirm')}
        cancelLabel={t('common.cancel')}
        disabled={!online}
        onConfirm={() => run('remove', () => households.removeMember(household.id, member.userId), null).then((ok) => { if (ok) onClose() })}
      />

      {saved && (
        <p role="status" className="text-sm">
          {saved}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
      <Button variant="ghost" onClick={onClose}>
        {t('roles.close')}
      </Button>
    </div>
  )
}

/** "What can each level do?": the table from the plan, as a short list per level. */
export function LevelsHelp() {
  const { t } = useTranslation()
  return (
    <Disclosure level={null} title={t('roles.whatCan')} className="rounded-card bg-card-raised px-3">
      <dl className="flex flex-col gap-2">
        {ROLES.map((r) => (
          <div key={r}>
            <dt className="font-medium">{t(`roles.${r}`)}</dt>
            <dd className="text-sm text-muted">{t(`roles.${r}Help`)}</dd>
          </div>
        ))}
      </dl>
    </Disclosure>
  )
}
