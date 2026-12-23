import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, ConfirmAction, TextField } from '../components/ui'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type InviteKind } from '../services/types'
import { useHousehold } from '../state/household'
import { useSignedInSession } from '../state/session'
import { useSignOut } from '../state/signOut'
import { clearPendingInvite, getPendingInvite, normalizeInviteCode } from '../lib/pendingInvite'

/**
 * First run after sign-in: set your name, then use an invitation code. Sign-up is by invitation
 * only: a household invite joins that household, a "Share the app" code starts a new one.
 */
export function HouseholdSetupPage() {
  const { t } = useTranslation()
  const { households, profiles } = useServices()
  const { signOut, signingOut, signOutError } = useSignOut()
  const { reload } = useHousehold()
  // A guest (signed in with an invitation code) has no name yet: the profile says "Me".
  const { anonymous } = useSignedInSession()
  const [displayName, setDisplayName] = useState('')
  const [householdName, setHouseholdName] = useState('')
  const [code, setCode] = useState(() => getPendingInvite() ?? '')
  // The answer for the last code checked; only used while that code is still in the field.
  type Lookup = { code: string; attempt: number; kind: InviteKind | null; error: string | null; canRetry: boolean }
  const [lookup, setLookup] = useState<Lookup | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const clean = normalizeInviteCode(code)
  const current = clean && lookup?.code === clean && lookup.attempt === attempt ? lookup : null
  // What the code is for: undefined while unknown (incomplete or checking), null if not valid.
  const kind = current ? current.kind : undefined
  const error = submitError ?? current?.error ?? null

  useEffect(() => {
    let active = true
    profiles
      .getMine()
      .then((p) => active && !anonymous && setDisplayName((cur) => cur || p.displayName))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [profiles, anonymous])

  useEffect(() => {
    if (!clean) return
    let active = true
    households
      .inviteKind(clean)
      .then((k) => active && setLookup({ code: clean, attempt, kind: k, error: k ? null : t('errors.invalid_invite'), canRetry: false }))
      .catch((e) => {
        // Offline or a server hiccup: the code may be fine, so offer to check again.
        if (!active) return
        const code = e instanceof ServiceError ? e.code : 'unknown'
        setLookup({ code: clean, attempt, kind: null, error: t(`errors.${code}`), canRetry: true })
      })
    return () => {
      active = false
    }
  }, [clean, attempt, households, t])

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault()
    if (!clean || !kind || !displayName.trim()) return
    setBusy(true)
    setSubmitError(null)
    let sent = false
    try {
      if (displayName.trim()) await profiles.updateDisplayName(displayName)
      sent = true
      if (kind === 'join') await households.join(clean)
      else await households.create(householdName.trim() || t('setup.defaultHouseholdName'), clean)
      clearPendingInvite()
      await reload()
    } catch (e) {
      // The answer may have been lost after it was saved (the code then counts as used): look first.
      const there = await households.getMine(null).catch(() => null)
      if (there) {
        // Made or joined elsewhere meanwhile: the code wasn't used, the invitation stays.
        if (sent && (there.all.find((h) => h.id === there.household.id)?.role === 'owner') === (kind !== 'join')) clearPendingInvite()
        await reload()
        return
      }
      setSubmitError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-full max-w-[480px] flex-col gap-4 px-page pb-8 pt-[calc(env(safe-area-inset-top)+24px)]">
      <header>
        <h1 className="text-2xl font-bold">{t('setup.title')}</h1>
        <p className="mt-1 text-muted">{t('setup.intro')}</p>
      </header>

      <Card>
        <TextField
          label={t('setup.yourName')}
          hint={t('setup.yourNameHint')}
          required
          autoComplete="given-name"
          maxLength={60}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
      </Card>

      <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-card bg-card p-4">
        <TextField
          label={t('setup.inviteCode')}
          hint={t('setup.inviteCodeHint')}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={12}
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase())
            setSubmitError(null)
          }}
          error={error ?? undefined}
          className="text-center text-xl tracking-[0.2em]"
        />
        {current?.canRetry && (
          <Button type="button" variant="secondary" onClick={() => setAttempt((a) => a + 1)}>
            {t('common.retry')}
          </Button>
        )}
        {kind === 'join' && (
          <>
            <p>{t('setup.joinHint')}</p>
            <Button type="submit" busy={busy} disabled={busy || !displayName.trim()}>
              {t('setup.join')}
            </Button>
          </>
        )}
        {kind === 'new_household' && (
          <>
            <p>{t('setup.createHint')}</p>
            <TextField
              label={t('setup.householdName')}
              placeholder={t('setup.defaultHouseholdName')}
              maxLength={80}
              value={householdName}
              onChange={(e) => setHouseholdName(e.target.value)}
            />
            <Button type="submit" busy={busy} disabled={busy || !displayName.trim()}>
              {t('setup.create')}
            </Button>
          </>
        )}
      </form>

      {!clean && (
        <section className="rounded-card border border-accent/40 bg-card p-4" aria-labelledby="need-invite">
          <h2 id="need-invite" className="font-bold">
            {t('setup.needInviteTitle')}
          </h2>
          <p className="mt-1 text-muted">{t('setup.needInviteBody')}</p>
        </section>
      )}

      {anonymous ? (
        // A guest can't come back to this account: ask first, as More does.
        <ConfirmAction
          quiet
          label={t('account.signOut')}
          question={t('account.guestSetupSignOutWarning')}
          confirmLabel={t('account.signOutAnyway')}
          cancelLabel={t('common.cancel')}
          onConfirm={signOut}
        />
      ) : (
        <Button variant="ghost" busy={signingOut} onClick={() => void signOut()}>
          {t('account.signOut')}
        </Button>
      )}
      {signOutError && (
        <p role="alert" className="text-center text-sm text-warn">
          {signOutError}
        </p>
      )}
    </main>
  )
}
