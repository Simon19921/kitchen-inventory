// An invite code picked up from a /join/CODE link, kept on this device until the person has
// signed in and joined. Lost on iPhone when the app is installed before signing in (Home
// Screen apps don't share Safari's storage), so the code is also shown on screen.

const KEY = 'pendingInvite'
const CODE_RE = /^[A-Z0-9]{8}$/

export function normalizeInviteCode(raw: string): string | null {
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return CODE_RE.test(code) ? code : null
}

export function savePendingInvite(code: string) {
  try {
    localStorage.setItem(KEY, code)
  } catch {
    // Private mode: the code is still shown on screen.
  }
}

export function getPendingInvite(): string | null {
  try {
    return normalizeInviteCode(localStorage.getItem(KEY) ?? '')
  } catch {
    return null
  }
}

export function clearPendingInvite() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}

export const inviteLink = (code: string, origin = window.location.origin) => `${origin}/join/${code}`

/**
 * Called once at start-up: if the app was opened from an invite link (/join/CODE), remember
 * the code and clean the address bar. Returns the code, if any.
 */
export function captureInviteFromUrl(loc: Location = window.location, history: History = window.history): string | null {
  const m = loc.pathname.match(/^\/join(?:\/([^/?#]*))?\/?$/i)
  if (!m) return null
  const code = m[1] ? normalizeInviteCode(decodeURIComponent(m[1])) : null
  if (code) savePendingInvite(code)
  history.replaceState(null, '', '/')
  return code
}
