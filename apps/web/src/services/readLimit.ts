/** How long a read may take, its answer included. Far above a slow phone's (1,000 foods are about 50 kB). */
export const READ_LIMIT_MS = 30_000

/**
 * Database reads that get no answer end as "no connection" after a while: on a dead signal the browser
 * itself waits for minutes, and the screen with it. Only reads: a save cut off may have been done, and
 * a sign-in renewal cut off could sign the person out.
 */
export const fetchWithReadLimit: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (!['GET', 'HEAD'].includes(init?.method ?? '') || init?.signal || !url.includes('/rest/v1/')) return fetch(input, init)
  // A timer rather than AbortSignal.timeout, which older phones lack. Left running: it covers
  // reading the answer too, and does nothing once that is done.
  const limit = new AbortController()
  setTimeout(() => limit.abort(), READ_LIMIT_MS)
  return fetch(input, { ...init, signal: limit.signal })
}
