import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { detectPlatform, isStandalone, promptInstall, useCanPromptInstall } from '../lib/install'
import { Button } from './ui'

const DISMISS_KEY = 'installGuideDismissed'

/**
 * How to put the app on the Home Screen, for the phone in hand. Hidden inside the installed
 * app. With `dismissible`, a "Not now" hides it on this device.
 */
export function InstallGuide({ dismissible = false }: { dismissible?: boolean }) {
  const { t } = useTranslation()
  const canPrompt = useCanPromptInstall()
  const [dismissed, setDismissed] = useState(() => dismissible && localStorage.getItem(DISMISS_KEY) === '1')
  if (dismissed || isStandalone()) return null

  const platform = detectPlatform()
  const steps =
    platform === 'ios'
      ? [t('install.ios1'), t('install.ios2'), t('install.ios3')]
      : platform === 'android'
        ? [t('install.android1'), t('install.android2')]
        : [t('install.other1')]

  return (
    <section className="flex flex-col gap-3 rounded-card border border-accent/40 bg-card p-4" aria-labelledby="install-title">
      <h2 id="install-title" className="font-bold">
        {t('install.title')}
      </h2>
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
      {dismissible && (
        <Button
          variant="ghost"
          onClick={() => {
            localStorage.setItem(DISMISS_KEY, '1')
            setDismissed(true)
          }}
        >
          {t('install.notNow')}
        </Button>
      )}
    </section>
  )
}
