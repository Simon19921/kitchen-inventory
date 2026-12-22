import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * Google's Search Suggestions, shown with a recipe found with Google Search (required by
 * Google's terms, exactly as sent). They are HTML and CSS, so they go in a sandboxed frame
 * (public/search-suggestions/) with its own security policy; the frame has no access to the
 * app's storage or sign-in, and its links open in the browser.
 */
export function SearchSuggestions({ html }: { html: string }) {
  const { t } = useTranslation()
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(64)

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      const h = Number((e.data as { height?: unknown })?.height)
      if (Number.isFinite(h)) setHeight(Math.min(Math.max(h, 40), 240))
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  // The frame's origin is opaque (sandbox), so the message can't be addressed to an origin;
  // it holds only Google's public suggestions.
  const send = () => frame.current?.contentWindow?.postMessage({ html }, '*')
  useEffect(send, [html])

  return (
    <iframe
      ref={frame}
      src="/search-suggestions/"
      title={t('recipe.searchSuggestions')}
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      onLoad={send}
      style={{ height }}
      // The frame's page is a light one: with the app's dark scheme, the browser would paint it white.
      className="w-full rounded-card border-0 [color-scheme:light]"
    />
  )
}
