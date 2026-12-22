import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { detectPlatform, isStandalone, promptInstall, useCanPromptInstall } from '../lib/install'
import { Button } from './ui'
import { ChevronRightIcon, CloseIcon } from './icons'

const DISMISS_KEY = 'installGuideDismissed'

/**
 * How to put the app on the Home Screen, for the phone in hand. Hidden inside the installed
 * app. With `dismissible`, a "Not now" hides it on this device. `collapsed`: one row that opens
 * into the steps (the default wherever it can be dismissed, so Home stays short).
 */
export function InstallGuide({ dismissible = false, collapsed = dismissible }: { dismissible?: boolean; collapsed?: boolean }) {
  const { t } = useTranslation()
  const canPrompt = useCanPromptInstall()
  const [dismissed, setDismissed] = useState(() => dismissible && localStorage.getItem(DISMISS_KEY) === '1')
  const [open, setOpen] = useState(!collapsed)
  if (dismissed || isStandalone()) return null

  const platform = detectPlatform()
  const steps =
    platform === 'ios'
      ? [t('install.ios1'), t('install.ios2'), t('install.ios3')]
      : platform === 'android'
        ? [t('install.android1'), t('install.android2')]
        : [t('install.other1')]

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, '1')
    setDismissed(true)
  }

  const body = (
    <>
      <p className="text-muted">{t('install.why')}</p>
      {platform === 'android' && canPrompt ? (
        <Button onClick={() => void promptInstall()}>{t('install.button')}</Button>
      ) : (
        <ol className="flex list-decimal flex-col gap-1 pl-5">
          {steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      )}
      {platform === 'ios' && <p className="text-sm text-muted">{t('install.iosSignInAgain')}</p>}
    </>
  )

  if (!collapsed) {
    return (
      <section className="flex flex-col gap-3 rounded-card border border-accent/40 bg-card p-4" aria-labelledby="install-title">
        <h2 id="install-title" className="font-bold">
          {t('install.title')}
        </h2>
        {body}
        {dismissible && (
          <Button variant="ghost" onClick={dismiss}>
            {t('install.notNow')}
          </Button>
        )}
      </section>
    )
  }

  return (
    <section className="rounded-card border border-accent/40 bg-card" aria-labelledby="install-title">
      <div className="flex items-center pr-1">
        <h2 className="min-w-0 flex-1 font-semibold">
          <button type="button" aria-expanded={open} aria-controls="install-steps" onClick={() => setOpen(!open)} className="flex min-h-touch w-full items-center justify-between gap-2 px-4 py-2 text-left">
            <span id="install-title">{t('install.title')}</span>
            <ChevronRightIcon width={20} height={20} className={`shrink-0 text-accent transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} />
          </button>
        </h2>
        {dismissible && (
          <button type="button" aria-label={t('install.notNow')} onClick={dismiss} className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted">
            <CloseIcon width={20} height={20} />
          </button>
        )}
      </div>
      {open && (
        <div id="install-steps" className="flex flex-col gap-3 px-4 pb-4">
          {body}
        </div>
      )}
    </section>
  )
}
