import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ChefHatIcon } from '../components/icons'
import { InstallGuide } from '../components/InstallGuide'
import { formatInviteCode } from '../components/HouseholdCard'
import { getPendingInvite } from '../lib/pendingInvite'
import { Button, TextField } from '../components/ui'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type Language } from '../services/types'

const RESEND_SECONDS = 60
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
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

  useEffect(() => {
    if (cooldown <= 0) return
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(id)
  }, [cooldown])

  const explain = (e: unknown) => t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`)

  async function send(target: string) {
    setBusy(true)
    setError(null)
    try {
      const lang: Language = i18n.resolvedLanguage === 'en' ? 'en' : 'fr-CA'
      await auth.sendSignInEmail(target, lang)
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

      {invite && (
        <section className="rounded-card border border-accent/40 bg-card p-4" aria-labelledby="invite-title">
          <h2 id="invite-title" className="font-bold">
            {t('inviteLink.title')}
          </h2>
          <p className="mt-1 text-muted">{t('inviteLink.body')}</p>
          <p className="mt-2 text-sm text-muted">
            {t('inviteLink.keepCode')}{' '}
            <span className="font-mono font-bold tracking-wider text-accent">{formatInviteCode(invite)}</span>
          </p>
        </section>
      )}

      {sentTo === null ? (
        <form onSubmit={onSubmitEmail} noValidate className="flex flex-col gap-4 rounded-card bg-card p-4">
          <h2 className="text-lg font-bold">{t('signIn.title')}</h2>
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
      <InstallGuide />
    </main>
  )
}
