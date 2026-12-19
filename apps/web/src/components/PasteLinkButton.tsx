import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './ui'
import { findLink } from '../lib/recipes'

/**
 * One tap to use the link copied in the browser (owner request 2026-12-19): the app can't see
 * which page the browser has open (browsers keep that private), but it can read what was copied,
 * when the person taps this (Android asks to allow it the first time). Hidden where the browser
 * can't read the clipboard; the box and Share still work there.
 */
export function PasteLinkButton({ onLink }: { onLink: (url: string) => void }) {
  const { t } = useTranslation()
  const [problem, setProblem] = useState<'none' | 'denied' | null>(null)
  if (typeof navigator === 'undefined' || typeof navigator.clipboard?.readText !== 'function') return null

  async function paste() {
    setProblem(null)
    try {
      const url = findLink(await navigator.clipboard.readText())
      if (url) onLink(url)
      else setProblem('none')
    } catch {
      setProblem('denied')
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Button type="button" variant="secondary" onClick={() => void paste()}>
        {t('found.paste')}
      </Button>
      {problem && (
        <p role="alert" className="text-sm text-warn">
          {t(problem === 'none' ? 'found.noLink' : 'found.pasteDenied')}
        </p>
      )}
    </div>
  )
}
