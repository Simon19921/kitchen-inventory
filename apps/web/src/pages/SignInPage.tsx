import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ChefHatIcon } from '../components/icons'
import { InstallGuide } from '../components/InstallGuide'
import { Disclosure } from '../components/Disclosure'
import { formatInviteCode } from '../components/HouseholdCard'
import { getPendingInvite, normalizeInviteCode, savePendingInvite } from '../lib/pendingInvite'
import { isStandalone } from '../lib/install'
import { Button, TextField } from '../components/ui'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type Language } from '../services/types'

const RESEND_SECONDS = 60
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Two ways in. New people use their invitation code alone (a guest account, no email; owner
 * choice 2026-12-18): from an invite link the code is remembered, otherwise they type it. The
 * household setup screen then uses the code. People with an account sign in by email.
 *
 * Passwordless sign-in by email. The email always has a sign-in link; with a custom email
 * provider it also carries a 6-digit code (supabase/templates/sign-in.html), which lets people
 * finish inside the installed app (iPhone Home Screen apps don't share Safari's storage, and
 * some mail apps open links in their own browser). The screen works with either email.
 */
export function SignInPage() {
  const { t, i18n } = useTranslation()
  const { auth } = useServices()
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const [invite] = useState(getPendingInvite)
  const [typedCode, setTypedCode] = useState('')
  const [codeError, setCodeError] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const installed = isStandalone()
  const language = (): Language => (i18n.resolvedLanguage === 'en' ? 'en' : 'fr-CA')

  useEffect(() => {
    if (cooldown <= 0) return
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(id)
  }, [cooldown])

  const explain = (e: unknown) => t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`)

  /** Signs in as a guest with this invitation code; the setup screen then uses the code. */
  async function continueWithCode(raw: string) {
    const code = normalizeInviteCode(raw)
    if (!code) {
      setCodeError(t('signIn.codeFormat'))
      return
    }
    setJoining(true)
    setCodeError(null)
    try {
      savePendingInvite(code)
      await auth.signInAsGuest(language())
      // The session listener moves the app to the setup screen.
    } catch (e) {
      setCodeError(explain(e))
      setJoining(false)
    }
  }

  async function send(target: string) {
    setBusy(true)
    setError(null)
    try {
      await auth.sendSignInEmail(target, language())
      setSentTo(target)
      setCooldown(RESEND_SECONDS)
    } catch (e) {
      setError(explain(e))
    } finally {
      setBusy(false)
    }
  }

  async function onSubmitEmail(ev: FormEvent) {
    ev.preventDefault()
    const target = email.trim().toLowerCase()
    if (!EMAIL_RE.test(target)) {
      setError(t('errors.invalid_email'))
      return
    }
    await send(target)
  }

  async function onSubmitCode(ev: FormEvent) {
    ev.preventDefault()
    if (!sentTo) return
    setBusy(true)
    setError(null)
    try {
      await auth.verifyCode(sentTo, code.replace(/\D/g, ''))
      // The session listener moves the app past this screen.
    } catch (e) {
      setError(explain(e))
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-full max-w-[480px] flex-col gap-6 px-page pb-8 pt-[calc(env(safe-area-inset-top)+32px)]">
      <header className="flex flex-col items-center gap-2 text-center">
        <ChefHatIcon width={64} height={64} className="text-accent" />
        <h1 className="text-2xl font-bold">{t('app.name')}</h1>
        <p className="text-muted">{t('app.tagline')}</p>
      </header>

      {invite ? (
        <section className="flex flex-col gap-3 rounded-card border border-accent/40 bg-card p-4" aria-labelledby="invite-title">
          <h2 id="invite-title" className="text-lg font-bold">
            {t('inviteLink.title')}
          </h2>
          {installed ? (
            <p className="text-muted">{t('inviteLink.body')}</p>
          ) : (
            <p className="text-muted">{t('inviteLink.installFirst')}</p>
          )}
          <p className="text-sm text-muted">
            {t('inviteLink.keepCode')}{' '}
            <span className="font-mono font-bold tracking-wider whitespace-nowrap text-accent">{formatInviteCode(invite)}</span>
          </p>
          {!installed && <InstallGuide />}
          <Button variant={installed ? 'primary' : 'secondary'} busy={joining} onClick={() => void continueWithCode(invite)}>
            {installed ? t('inviteLink.continue') : t('inviteLink.continueHere')}
          </Button>
          {codeError && (
            <p role="alert" className="text-sm text-warn">
              {codeError}
            </p>
          )}
        </section>
      ) : (
        <form
          noValidate
          className="flex flex-col gap-4 rounded-card bg-card p-4"
          onSubmit={(ev) => {
            ev.preventDefault()
            void continueWithCode(typedCode)
          }}
        >
          <h2 className="text-lg font-bold">{t('signIn.codeTitle')}</h2>
          <p className="text-muted">{t('signIn.codeIntro')}</p>
          <TextField
            label={t('setup.inviteCode')}
            hint={t('setup.inviteCodeHint')}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            maxLength={12}
            value={typedCode}
            onChange={(e) => {
              setTypedCode(e.target.value.toUpperCase())
              setCodeError(null)
            }}
            error={codeError}
            className="text-center text-xl tracking-[0.2em]"
          />
          <Button type="submit" busy={joining} disabled={!typedCode.trim()}>
            {t('signIn.codeContinue')}
          </Button>
        </form>
      )}

      {sentTo === null ? (
        // Closed: people with an account are the exception, and only one filled button shows at first.
        <Disclosure title={t('signIn.title')} titleClass="text-lg font-bold" className="rounded-card bg-card px-4">
        <form onSubmit={onSubmitEmail} noValidate className="flex flex-col gap-4">
          <p className="text-muted">{t('signIn.intro')}</p>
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
            required
          />
          <Button type="submit" busy={busy}>
            {t('signIn.sendCode')}
          </Button>
        </form>
        </Disclosure>
      ) : (
        <form onSubmit={onSubmitCode} noValidate className="flex flex-col gap-4 rounded-card bg-card p-4">
          <h2 className="text-lg font-bold">{t('signIn.checkEmailTitle')}</h2>
          <p className="text-muted">{t('signIn.checkEmailBody', { email: sentTo })}</p>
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
            {t('signIn.verify')}
          </Button>
          <div className="flex flex-wrap justify-between gap-2">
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
            <Button variant="ghost" disabled={cooldown > 0 || busy} onClick={() => void send(sentTo)}>
              {cooldown > 0 ? t('signIn.resendIn', { seconds: cooldown }) : t('signIn.resend')}
            </Button>
          </div>
        </form>
      )}
      {!invite && !installed && (
        // The guide's own heading and frame are inside the row that opens.
        <Disclosure
          title={t('install.title')}
          level={null}
          titleClass="text-lg font-bold"
          className="rounded-card bg-card px-4 [&_section]:border-0 [&_section]:p-0 [&_section>h2]:sr-only"
        >
          <InstallGuide />
        </Disclosure>
      )}
    </main>
  )
}
