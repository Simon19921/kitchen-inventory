// Shared recipe links (M7). The app copies the link Android shares (often "Title https://…");
// Google reads the page with the URL context tool. The link is shown as the source only when
// Google reports it fetched that site's page. The app has a copy of findLink (lib/recipes.ts).
import type { UrlRetrieval } from '../provider.ts'
import { sameSite } from './grounding.ts'

const MAX_LINK = 2000

/** The first https link in shared text, cleaned (no #fragment). null when there is none, or it
 *  points at an address Google can't reach (an IP address, localhost, a name without a dot). */
export function findLink(text: string): string | null {
  const m = text.match(/https:\/\/[^\s<>"'«»]+/i)
  if (!m) return null
  let url: URL
  try {
    url = new URL(m[0].replace(/[).,;:!?»]+$/, ''))
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase()
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.internal') || /^[\d.]+$/.test(host) || host.includes(':')) return null
  url.hash = ''
  const clean = url.toString()
  return clean.length <= MAX_LINK ? clean : null
}

/** "www.ricardocuisine.com" → "ricardocuisine.com". */
export function linkSite(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
}

export const FETCHED = 'URL_RETRIEVAL_STATUS_SUCCESS'

/** True when Google fetched a page from the link's site (it may follow a redirect to www or a
 *  language subdomain). */
export function fetchedLink(retrieved: UrlRetrieval[], url: string): boolean {
  const site = linkSite(url)
  return retrieved.some((r) => {
    if (r.status !== FETCHED) return false
    let host: string
    try {
      host = linkSite(r.url)
    } catch {
      return false
    }
    return sameSite(host, site) || sameSite(site, host)
  })
}

/** Why a page gave no recipe, for the app's message. */
export function unreadReason(retrieved: UrlRetrieval[]): 'paywall' | 'unreadable' {
  return retrieved.some((r) => r.status === 'URL_RETRIEVAL_STATUS_PAYWALL') ? 'paywall' : 'unreadable'
}
