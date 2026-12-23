import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { joinNames } from '../lib/joinNames'
import { useOnline } from '../lib/online'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type Language } from '../services/types'
import { useMyHousehold } from '../state/household'
import { useSignedInSession } from '../state/session'
import { useSignOut } from '../state/signOut'
import { Button, Card, ConfirmAction, TextField } from './ui'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * More → Account. Email accounts: who is signed in and Sign out. Guest accounts (signed in with
 * an invitation code): an optional email so they can sign in again elsewhere, and a warning
 * before signing out, which would lose the account.
 */
export function AccountCard() {
  const { t, i18n } = useTranslation()
  const session = useSignedInSession()
  const { household, all } = useMyHousehold()
  // A guest who owns a household leaves it with an owner nobody can be.
  const owned = all
    .filter((h) => h.role === 'owner')
    .map((h) => t('account.ownedName', { name: h.id === household.id ? household.name : h.name }))
  const warning = owned.length
    ? t('account.guestOwnerSignOutWarning', { count: owned.length, names: joinNames(owned, i18n.resolvedLanguage) })
    : t('account.guestSignOutWarning')
  const { signOut, signingOut, signOutError } = useSignOut()

  const signOutAlert = signOutError && (
    <p role="alert" className="text-sm text-warn">
      {signOutError}
    </p>
  )

  if (!session.anonymous) {
    return (
      <Card className="flex flex-col gap-3">
        <p className="break-all text-muted">{t('account.signedInAs', { email: session.email })}</p>
        <Button variant="secondary" busy={signingOut} onClick={() => void signOut()}>
          {t('account.signOut')}
        </Button>
        {signOutAlert}
      </Card>
    )
  }
  return (
    <Card className="flex flex-col gap-4">
      <p className="text-muted">{t('account.guest')}</p>
      <AddEmail />
      <ConfirmAction
        label={t('account.signOut')}
        question={warning}
        confirmLabel={t('account.signOutAnyway')}
        cancelLabel={t('common.cancel')}
        onConfirm={signOut}
      />
      {signOutAlert}
    </Card>
  )
}

function AddEmail() {
  const { t, i18n } = useTranslation()
  const { auth } = useServices()
  const online = useOnline()
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const explain = (e: unknown) => t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`)

  async function send(ev: FormEvent) {
    ev.preventDefault()
    const target = email.trim().toLowerCase()
    if (!EMAIL_RE.test(target)) {
      setError(t('errors.invalid_email'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const language: Language = i18n.resolvedLanguage === 'en' ? 'en' : 'fr-CA'
      await auth.addEmail(target, language)
      setSentTo(target)
    } catch (e) {
      setError(explain(e))
    } finally {
      setBusy(false)
    }
  }

  async function confirm(ev: FormEvent) {
    ev.preventDefault()
    if (!sentTo) return
    setBusy(true)
    setError(null)
    try {
      await auth.confirmEmail(sentTo, code.replace(/\D/g, ''))
      // The session now has the email: the card switches to "Signed in as …".
    } catch (e) {
      setError(explain(e))
      setBusy(false)
    }
  }

  if (sentTo === null) {
    return (
      <form onSubmit={send} noValidate className="flex flex-col gap-3">
        <h2 className="font-semibold">{t('account.addEmailTitle')}</h2>
        <p className="text-muted">{t('account.addEmailWhy')}</p>
        <TextField
          label={t('signIn.emailLabel')}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={error}
        />
        <Button type="submit" busy={busy} disabled={!online || !email.trim()}>
          {t('signIn.sendCode')}
        </Button>
      </form>
    )
  }
  return (
    <form onSubmit={confirm} noValidate className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('signIn.checkEmailTitle')}</h2>
      <p className="text-muted">{t('account.addEmailSent', { email: sentTo })}</p>
      <TextField
        label={t('signIn.codeLabel')}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={10}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        error={error}
        className="text-center text-2xl tracking-[0.4em]"
      />
      <Button type="submit" busy={busy} disabled={code.replace(/\D/g, '').length < 6}>
        {t('account.addEmailConfirm')}
      </Button>
      <Button
        variant="ghost"
        onClick={() => {
          setSentTo(null)
          setCode('')
          setError(null)
        }}
      >
        {t('signIn.changeEmail')}
      </Button>
    </form>
  )
}
