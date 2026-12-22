import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './ui'
import { findLink } from '../lib/recipes'

/**
 * One tap to use the link copied in the browser (owner request 2026-12-19): the app can't see
 * which page the browser has open (browsers keep that private), but it can read what was copied,
 * when the person taps this (Android asks to allow it the first time). Hidden where the browser
 * can't read the clipboard; the box and Share still work there. The Android app's WebView can't
 * read it either, so the app reads it for the page (KitchenAndroid.readClipboard).
 */
type AndroidClipboard = { readClipboard?: (key: string) => string }

function clipboardReader(): (() => Promise<string>) | null {
  if (typeof window === 'undefined') return null
  const app = window as { KitchenAndroid?: AndroidClipboard; KitchenAndroidKey?: string }
  const android = app.KitchenAndroid
  if (typeof android?.readClipboard === 'function') {
    const read = android.readClipboard.bind(android)
    // The app gives its own page a key, so a frame inside the page can't read the clipboard.
    return async () => read(app.KitchenAndroidKey ?? '') ?? ''
  }
  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function') return () => navigator.clipboard.readText()
  return null
}

export function PasteLinkButton({ onLink, quiet = false }: { onLink: (url: string) => void; quiet?: boolean }) {
  const { t } = useTranslation()
  const [problem, setProblem] = useState<'none' | 'denied' | null>(null)
  const read = clipboardReader()
  if (!read) return null

  const paste = async () => {
    setProblem(null)
    try {
      const url = findLink(await read())
      if (url) onLink(url)
      else setProblem('none')
    } catch {
      setProblem('denied')
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Button type="button" variant={quiet ? 'ghost' : 'secondary'} onClick={() => void paste()}>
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
