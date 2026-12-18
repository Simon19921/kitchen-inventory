// Security headers for the hosted app, written to dist/_headers at build time (Cloudflare
// Workers static assets apply that file). Pure code: also imported by vite.config.ts.
//
// The Content-Security-Policy only allows the app's own files and the Supabase project the app
// was built for. If a bug ever let foreign script into a page, it could neither run nor send the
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
    `connect-src 'self'${api}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

export function headersFile(supabaseUrl: string | undefined): string {
  return [
    '/*',
    `  Content-Security-Policy: ${contentSecurityPolicy(supabaseUrl)}`,
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
    '',
  ].join('\n')
}
