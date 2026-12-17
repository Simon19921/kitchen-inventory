import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, TextField } from '../components/ui'
import { useServices } from '../services/ServicesContext'
import { ServiceError } from '../services/types'
import { useHousehold } from '../state/household'
import { clearPendingInvite, getPendingInvite } from '../lib/pendingInvite'

/** First run after sign-in: set your name, then create a household or join one with a code. */
export function HouseholdSetupPage() {
  const { t } = useTranslation()
  const { households, profiles, auth } = useServices()
  const { reload } = useHousehold()
  const [displayName, setDisplayName] = useState('')
  const [householdName, setHouseholdName] = useState('')
  const [invited] = useState(getPendingInvite)
  const [code, setCode] = useState(invited ?? '')
  const [busy, setBusy] = useState<'create' | 'join' | null>(null)
  const [error, setError] = useState<{ where: 'create' | 'join'; text: string } | null>(null)

  useEffect(() => {
    let active = true
    profiles
      .getMine()
      .then((p) => active && setDisplayName((cur) => cur || p.displayName))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [profiles])

  async function run(where: 'create' | 'join', action: () => Promise<unknown>) {
    setBusy(where)
    setError(null)
    try {
      if (displayName.trim()) await profiles.updateDisplayName(displayName)
      await action()
      clearPendingInvite()
      await reload()
    } catch (e) {
      setError({ where, text: t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`) })
      setBusy(null)
    }
  }

  const onCreate = (ev: FormEvent) => {
    ev.preventDefault()
    void run('create', () => households.create(householdName.trim() || t('setup.defaultHouseholdName')))
  }
  const onJoin = (ev: FormEvent) => {
    ev.preventDefault()
    void run('join', () => households.join(code))
  }

  const joinForm = (
    <form onSubmit={onJoin} className="flex flex-col gap-4 rounded-card bg-card p-4">
      <h2 className="text-lg font-bold">{t('setup.joinTitle')}</h2>
      <TextField
        label={t('setup.inviteCode')}
        hint={t('setup.inviteCodeHint')}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        maxLength={12}
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        error={error?.where === 'join' ? error.text : undefined}
        className="text-center text-xl tracking-[0.2em]"
      />
      <Button type="submit" variant={invited ? 'primary' : 'secondary'} busy={busy === 'join'} disabled={busy !== null || code.replace(/[^A-Za-z0-9]/g, '').length < 8}>
        {t('setup.join')}
      </Button>
    </form>
  )

  return (
    <div className="mx-auto flex min-h-full max-w-[480px] flex-col gap-4 px-page pb-8 pt-[calc(env(safe-area-inset-top)+24px)]">
      <header>
        <h1 className="text-2xl font-bold">{t('setup.title')}</h1>
        <p className="mt-1 text-muted">{t('setup.intro')}</p>
      </header>

      {invited && <p className="rounded-card border border-accent/40 bg-card p-4">{t('setup.invitedHint')}</p>}

      <Card>
        <TextField
          label={t('setup.yourName')}
          hint={t('setup.yourNameHint')}
          autoComplete="given-name"
          maxLength={60}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
      </Card>

      {invited && joinForm}
      {invited && <p className="text-center text-muted">{t('setup.or')}</p>}

      <form onSubmit={onCreate} className="flex flex-col gap-4 rounded-card bg-card p-4">
        <h2 className="text-lg font-bold">{t('setup.createTitle')}</h2>
        <TextField
          label={t('setup.householdName')}
          placeholder={t('setup.defaultHouseholdName')}
          maxLength={80}
          value={householdName}
          onChange={(e) => setHouseholdName(e.target.value)}
          error={error?.where === 'create' ? error.text : undefined}
        />
        <Button type="submit" variant={invited ? 'secondary' : 'primary'} busy={busy === 'create'} disabled={busy !== null}>
          {t('setup.create')}
        </Button>
      </form>

      {!invited && <p className="text-center text-muted">{t('setup.or')}</p>}
      {!invited && joinForm}

      <Button variant="ghost" onClick={() => void auth.signOut()}>
        {t('account.signOut')}
      </Button>
    </div>
  )
}
