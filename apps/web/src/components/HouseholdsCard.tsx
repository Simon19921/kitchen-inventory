import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useServices } from '../services/ServicesContext'
import { ServiceError } from '../services/types'
import { clearPendingInvite, getPendingInvite, normalizeInviteCode } from '../lib/pendingInvite'
import { useOnline } from '../lib/online'
import { useHousehold, useMyHousehold } from '../state/household'
import { Button, Card, TextField } from './ui'
import { Disclosure } from './Disclosure'

/** The most households one person can be in (the database enforces it too). */
export const MAX_HOUSEHOLDS = 5

/**
 * More → Household (M10): the person's households, with a button to open each, and the ways to
 * join or start another one. Someone already in a household needs no code to start another.
 */
export function HouseholdsCard() {
  const { t } = useTranslation()
  const { households } = useServices()
  const { household, all } = useMyHousehold()
  const { switchTo, reload } = useHousehold()
  const online = useOnline()
  const [code, setCode] = useState(() => getPendingInvite() ?? '')
  // An invitation waiting: its code is in the field, so the fold starts open.
  const [invited] = useState(() => Boolean(getPendingInvite()))
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<'join' | 'start' | string | null>(null)
  const [error, setError] = useState<{ where: 'list' | 'join' | 'start'; text: string } | null>(null)
  // A try that may have been saved without an answer: looked for before anything is sent again.
  const unsure = useRef<{ what: 'join' | 'start'; key: string; before: string[] } | null>(null)
  const full = all.length >= MAX_HOUSEHOLDS
  const clean = normalizeInviteCode(code)

  const explain = (where: 'list' | 'join' | 'start', e: unknown) =>
    setError({ where, text: t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`) })

  async function run(what: string, where: 'list' | 'join' | 'start', action: () => Promise<void>) {
    setBusy(what)
    setError(null)
    try {
      await action()
    } catch (e) {
      explain(where, e)
    } finally {
      setBusy(null)
    }
  }

  /** The household made (`key`: its name) or joined (its code) by a try that got no answer, if the server has it. Throws when it can't tell. */
  async function madeBefore(what: 'join' | 'start', key: string): Promise<{ id: string } | undefined> {
    const last = unsure.current
    if (last?.what !== what || last.key !== key) return undefined
    const now = await households.getMine(household.id)
    const found = now?.all.find((h) => !last.before.includes(h.id) && (what === 'join' || h.name === key))
    if (!found) unsure.current = null
    return found
  }

  /** Sends it, unless a try before it was saved; then opens the household. */
  async function open(what: 'join' | 'start', key: string, send: () => Promise<{ id: string }>) {
    let made = await madeBefore(what, key)
    if (!made) {
      const before = all.map((h) => h.id)
      try {
        made = await send()
        unsure.current = { what, key, before }
      } catch (e) {
        if (!(e instanceof ServiceError && e.code === 'network')) throw e
        unsure.current = { what, key, before }
        made = await madeBefore(what, key).catch(() => undefined)
        if (!made) {
          void reload()
          throw e
        }
      }
    }
    await switchTo(made.id)
    unsure.current = null
  }

  function join(ev: FormEvent) {
    ev.preventDefault()
    if (!clean) return
    void run('join', 'join', async () => {
      await open('join', clean, async () => {
        // A "Share the app" code starts a household; a household's invite joins it.
        const kind = await households.inviteKind(clean)
        if (!kind) throw new ServiceError('invalid_invite')
        return kind === 'join' ? households.join(clean) : households.create(t('setup.defaultHouseholdName'), clean)
      })
      clearPendingInvite()
      setCode('')
    })
  }

  function start(ev: FormEvent) {
    ev.preventDefault()
    void run('start', 'start', async () => {
      const wanted = name.trim() || t('setup.defaultHouseholdName')
      await open('start', wanted, () => households.create(wanted, ''))
      setName('')
    })
  }

  const errorFor = (where: 'list' | 'join' | 'start') =>
    error?.where === where ? (
      <p role="alert" className="text-sm text-warn">
        {error.text}
      </p>
    ) : null

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-bold">{t('households.title')}</h2>
        <p className="mt-1 text-sm text-muted">{t('households.intro')}</p>
      </div>

      {all.length > 1 && (
        <ul className="flex flex-col gap-2">
          {all.map((h) => (
            <li key={h.id} className="flex min-h-touch items-center justify-between gap-2">
              <span className="min-w-0 break-words">
                {h.name}
                {h.role === 'owner' && <span className="text-sm text-muted"> ({t('households.owner')})</span>}
              </span>
              {h.id === household.id ? (
                <span className="shrink-0 text-sm font-semibold text-accent">{t('households.openNow')}</span>
              ) : (
                <Button
                  variant="secondary"
                  aria-label={t('households.openName', { name: h.name })}
                  busy={busy === h.id}
                  disabled={busy !== null || !online}
                  onClick={() => void run(h.id, 'list', () => switchTo(h.id))}
                >
                  {t('households.open')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {errorFor('list')}

      {full ? (
        <p className="text-sm text-muted">{t('households.limit')}</p>
      ) : (
        <>
          <Disclosure level={3} title={t('households.joinTitle')} open={invited} className="-mb-4 border-t border-border">
          <form onSubmit={join} className="flex flex-col gap-3">
            <TextField
              id="join-household-code"
              label={t('setup.inviteCode')}
              hint={t('households.joinHint')}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={12}
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase())
                setError(null)
              }}
              className="text-center text-xl tracking-[0.2em]"
            />
            <Button type="submit" busy={busy === 'join'} disabled={!clean || busy !== null || !online}>
              {t('households.join')}
            </Button>
            {errorFor('join')}
          </form>
          </Disclosure>

          <Disclosure level={3} title={t('households.startTitle')} className="-mb-4 border-t border-border">
          <form onSubmit={start} className="flex flex-col gap-3">
            <p className="text-sm text-muted">{t('households.startHint')}</p>
            <TextField
              id="new-household-name"
              label={t('households.newName')}
              placeholder={t('setup.defaultHouseholdName')}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button type="submit" variant="secondary" busy={busy === 'start'} disabled={busy !== null || !online}>
              {t('households.start')}
            </Button>
            {errorFor('start')}
          </form>
          </Disclosure>
        </>
      )}
    </Card>
  )
}
