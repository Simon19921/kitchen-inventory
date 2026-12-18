// Security headers for the hosted app, written to dist/_headers at build time (Cloudflare
// Workers static assets apply that file). Pure code: also imported by vite.config.ts.
//
// The Content-Security-Policy only allows the app's own files, the Supabase project the app
// was built for, GroceryPulse's price API and Open Food Facts' product API. If a bug ever let foreign script into a page, it could neither run nor send the
// sign-in token anywhere. Photos are previewed from the phone's memory (blob:) and never leave
// except through the AI function.

export function contentSecurityPolicy(supabaseUrl: string | undefined): string {
  let api = ''
  try {
    if (supabaseUrl) {
      const u = new URL(supabaseUrl)
      api = ` ${u.origin} ${u.origin.replace(/^http/, 'ws')}`
    }
  } catch {
    // No valid URL: the app shows its configuration error and calls nothing.
  }
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    // GroceryPulse's free price comparison (Price Check, docs/PRICES.md) and Open Food Facts
    // (a scanned barcode's product, lib/barcode.ts).
    `connect-src 'self'${api} https://grocerypulse.ca https://world.openfoodfacts.org`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

/**
 * Google's Search Suggestions (shown with a recipe found with Google Search) are HTML with inline
 * styles. They are shown in public/search-suggestions/, a page the app frames in a sandbox with
 * no same-origin access, so it gets its own looser policy: inline styles and https images, but
 * still only the app's own script, no connections, and framing only by the app.
 */
export const SEARCH_SUGGESTIONS_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'unsafe-inline'",
  'img-src https: data:',
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ')

export function headersFile(supabaseUrl: string | undefined): string {
  return [
    '/*',
    `  Content-Security-Policy: ${contentSecurityPolicy(supabaseUrl)}`,
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
    '',
    // Applied after /* (rules apply in order): "! Name" removes a header set by /*.
    '/search-suggestions/*',
    '  ! Content-Security-Policy',
    '  ! X-Frame-Options',
    `  Content-Security-Policy: ${SEARCH_SUGGESTIONS_POLICY}`,
    '  X-Frame-Options: SAMEORIGIN',
    '',
  ].join('\n')
}
