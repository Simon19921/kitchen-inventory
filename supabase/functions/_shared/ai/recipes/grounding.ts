// Picks the source of a recipe found with Google Search from what Google returned, never from
// text the model wrote (Spec 6: "Never show a website or link the AI wrote itself").
//
// groundingMetadata.groundingChunks[].web is { uri: Google's redirect link, title: the site's
// domain }. groundingSupports[] link parts of the answer to chunk indices.

export type GroundingMetadata = {
  groundingChunks?: { web?: { uri?: string; title?: string } }[]
  groundingSupports?: { segment?: { text?: string }; groundingChunkIndices?: number[] }[]
  searchEntryPoint?: { renderedContent?: string }
  webSearchQueries?: string[]
}

const host = (s: string) => s.trim().toLowerCase().replace(/^www\./, '')

/** True for the site's domain or one of its subdomains ("www.ricardocuisine.com", "fr.allrecipes.com"). */
export function sameSite(title: string, domain: string): boolean {
  const t = host(title)
  const d = host(domain)
  return t === d || t.endsWith(`.${d}`)
}

/**
 * The link to use for a recipe from `domain`: the chunk from that site that the answer cites
 * most (a recipe was asked one at a time, so its parts cite its page), else the only chunk from
 * that site. null when Google returned no page from the site, or several and none is cited.
 */
export function pickSource(meta: GroundingMetadata | undefined, domain: string): { site: string; url: string } | null {
  const chunks = meta?.groundingChunks ?? []
  const fromSite = chunks
    .map((c, i) => ({ i, uri: c.web?.uri ?? '', title: c.web?.title ?? '' }))
    .filter((c) => /^https:\/\//.test(c.uri) && c.title && sameSite(c.title, domain))
  if (fromSite.length === 0) return null
  const cites = new Map<number, number>()
  for (const s of meta?.groundingSupports ?? []) {
    for (const i of s.groundingChunkIndices ?? []) cites.set(i, (cites.get(i) ?? 0) + 1)
  }
  const cited = fromSite.filter((c) => cites.has(c.i)).sort((a, b) => (cites.get(b.i) ?? 0) - (cites.get(a.i) ?? 0))
  const pick = cited[0] ?? (fromSite.length === 1 ? fromSite[0] : null)
  return pick ? { site: host(pick.title), url: pick.uri } : null
}

/** Google's Search Suggestions (HTML and CSS), shown with the result as Google requires. */
export function searchSuggestions(meta: GroundingMetadata | undefined): string | null {
  const html = meta?.searchEntryPoint?.renderedContent
  return typeof html === 'string' && html.length > 0 && html.length < 50_000 ? html : null
}
