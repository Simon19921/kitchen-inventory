import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { shareText } from '../lib/share'
import { Button, Card } from './ui'

/** Invite someone to use the app with their own, separate household. */
export function ShareAppCard() {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  async function share() {
    const result = await shareText(t('app.name'), t('shareApp.text', { url: `${window.location.origin}/join` }))
    setCopied(result === 'copied')
  }
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('shareApp.title')}</h2>
      <p className="text-muted">{t('shareApp.body')}</p>
      <Button variant="secondary" onClick={() => void share()}>
        {copied ? t('household.copied') : t('shareApp.button')}
      </Button>
    </Card>
  )
}
