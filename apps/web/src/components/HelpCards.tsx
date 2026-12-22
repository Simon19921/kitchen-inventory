import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, Segmented } from './ui'
import { ChevronRightIcon } from './icons'
import { useServices } from '../services/ServicesContext'
import { FEEDBACK_KINDS, MAX_FEEDBACK, ServiceError, type FeedbackKind, type Language } from '../services/types'
import { useSignedInSession } from '../state/session'
import { useOnline } from '../lib/online'
import { platform } from '../lib/platform'
import { recentCodes } from '../lib/errorLog'
import { SUPPORTED_LANGUAGES } from '../i18n'

/** More → Help and feedback: common questions, then a form to write to the person who makes the app. */
export function HelpCards() {
  return (
    <>
      <QuestionsCard />
      <FeedbackCard />
    </>
  )
}

/** Each question: its number in the i18n files (help.q<n>, help.a<n>) and the names of the buttons and screens it mentions. */
const QUESTIONS: { id: string; names: Record<string, string> }[] = [
  { id: 'scan', names: { review: 'review.title', edit: 'review.edit', add: 'inventory.add', text: 'inventory.typeChange' } },
  { id: 'expiry', names: { clear: 'item.clearDate' } },
  { id: 'invite', names: { more: 'nav.more', household: 'settings.household', create: 'household.createCode', share: 'household.share', next: 'inviteLink.continue' } },
  { id: 'alerts', names: { more: 'nav.more', alerts: 'alerts.title', turnOn: 'alerts.turnOn', test: 'alerts.test' } },
  { id: 'limit', names: {} },
  { id: 'offline', names: {} },
  { id: 'prices', names: { prices: 'pages.prices', city: 'prices.cityLabel' } },
  { id: 'privacy', names: { privacy: 'privacy.title', export: 'privacy.export' } },
]

function QuestionsCard() {
  const { t } = useTranslation()
  return (
    <Card className="flex flex-col gap-1">
      <h2 className="font-semibold">{t('help.faqTitle')}</h2>
      <div>
        {QUESTIONS.map((q) => {
          const names = Object.fromEntries(Object.entries(q.names).map(([k, key]) => [k, t(key)]))
          return (
            <details key={q.id} className="group border-t border-border first:border-t-0">
              <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-3 py-2 font-medium [&::-webkit-details-marker]:hidden">
                <span className="min-w-0">{t(`help.q.${q.id}`)}</span>
                <ChevronRightIcon width={20} height={20} className="shrink-0 text-accent transition-transform group-open:rotate-90" />
              </summary>
              <p className="pb-3 text-sm text-muted">{t(`help.a.${q.id}`, names)}</p>
            </details>
          )
        })}
      </div>
    </Card>
  )
}

/** The technical details that can go with a message, shown to the person before they are sent. */
export function feedbackDetails(): string {
  const codes = recentCodes()
  const text = `Version ${__APP_VERSION__} (${__APP_BUILD__}). App: ${platform()}. Recent error codes: ${codes.length ? codes.join(', ') : 'none'}.`
  return text.slice(0, 1000)
}

const LEFT_FROM = MAX_FEEDBACK - 200

function FeedbackCard() {
  const { t, i18n } = useTranslation()
  const { feedback } = useServices()
  const session = useSignedInSession()
  const online = useOnline()
  const id = useId()
  const [kind, setKind] = useState<FeedbackKind>('problem')
  const [text, setText] = useState('')
  const [reply, setReply] = useState(false)
  const [withDetails, setWithDetails] = useState(true)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canReply = Boolean(session.email) && !session.anonymous
  const details = feedbackDetails()
  const blank = text.trim() === ''
  const language: Language = (SUPPORTED_LANGUAGES as readonly string[]).includes(i18n.resolvedLanguage ?? '') ? (i18n.resolvedLanguage as Language) : 'en'

  async function send() {
    setBusy(true)
    setError(null)
    setSent(false)
    try {
      await feedback.send({ kind, message: text.trim(), language, reply: canReply && reply, details: withDetails ? details : null })
      setText('')
      setSent(true)
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setBusy(false)
    }
  }

  const left = MAX_FEEDBACK - text.length
  const checkbox = 'mt-1 size-5 shrink-0 accent-[var(--color-accent)]'
  return (
    <Card>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!blank && online && !busy) void send()
        }}
      >
        <h2 className="font-semibold">{t('help.formTitle')}</h2>
        <Segmented
          label={t('help.kindLabel')}
          value={kind}
          onChange={setKind}
          options={FEEDBACK_KINDS.map((k) => ({ value: k, label: t(`help.kind.${k}`) }))}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-text`} className="font-medium">
            {t('help.messageLabel')}
          </label>
          <textarea
            id={`${id}-text`}
            rows={5}
            maxLength={MAX_FEEDBACK}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setSent(false)
            }}
            aria-describedby={`${id}-hint`}
            className="min-h-[8rem] rounded-card border border-border bg-card-raised px-4 py-3 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
          />
          <p id={`${id}-hint`} className="text-sm text-muted">
            {t('help.messageHint')}
          </p>
          {text.length >= LEFT_FROM && <p className="text-sm text-muted">{t('help.charsLeft', { count: left })}</p>}
        </div>
        {canReply && (
          <label className="flex min-h-touch items-start gap-3 py-1">
            <input type="checkbox" checked={reply} onChange={(e) => setReply(e.target.checked)} className={checkbox} />
            <span>
              {t('help.replyLabel')}
              <span className="block text-sm text-muted">{t('help.replyAt', { email: session.email })}</span>
            </span>
          </label>
        )}
        <div className="flex flex-col gap-2">
          <label className="flex min-h-touch items-start gap-3 py-1">
            <input type="checkbox" checked={withDetails} onChange={(e) => setWithDetails(e.target.checked)} aria-describedby={`${id}-details`} className={checkbox} />
            <span>
              {t('help.detailsLabel')}
              <span className="block text-sm text-muted">{t('help.detailsHint')}</span>
            </span>
          </label>
          {withDetails && (
            <p id={`${id}-details`} className="break-words rounded-card bg-card-raised px-3 py-2 text-sm text-muted">
              {details}
            </p>
          )}
        </div>
        {!online && <p className="text-sm text-warn">{t('help.offline')}</p>}
        <Button type="submit" busy={busy} disabled={blank || !online}>
          {t('help.send')}
        </Button>
        {sent && (
          <p role="status" className="text-sm text-ok">
            {t('help.thanks')}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-warn">
            {error}
          </p>
        )}
      </form>
    </Card>
  )
}
