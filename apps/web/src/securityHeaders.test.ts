import { describe, expect, it } from 'vitest'
import { contentSecurityPolicy, headersFile, SEARCH_SUGGESTIONS_POLICY } from './lib/securityHeaders'

describe('security headers', () => {
  it('allows only the app itself and its Supabase project (HTTPS and live sync)', () => {
    const csp = contentSecurityPolicy('https://abcd.supabase.co')
    expect(csp).toContain("connect-src 'self' https://abcd.supabase.co wss://abcd.supabase.co https://grocerypulse.ca https://world.openfoodfacts.org;")
    expect(csp).toContain("script-src 'self';")
    expect(csp).not.toContain('unsafe')
    expect(csp).toContain("frame-ancestors 'none'")
  })

  it('still writes a safe policy when the build has no Supabase address', () => {
    expect(contentSecurityPolicy(undefined)).toContain("connect-src 'self' https://grocerypulse.ca https://world.openfoodfacts.org;")
    expect(contentSecurityPolicy('not a url')).toContain("connect-src 'self' https://grocerypulse.ca https://world.openfoodfacts.org;")
  })

  it('applies to every page and blocks framing and type sniffing', () => {
    const file = headersFile('https://abcd.supabase.co')
    expect(file.startsWith('/*\n')).toBe(true)
    expect(file).toContain('X-Frame-Options: DENY')
    expect(file).toContain('X-Content-Type-Options: nosniff')
  })

  it('gives only the Search Suggestions frame its own policy, after the general one', () => {
    const file = headersFile('https://abcd.supabase.co')
    const rule = file.slice(file.indexOf('/search-suggestions/*'))
    expect(file.indexOf('/*\n')).toBeLessThan(file.indexOf('/search-suggestions/*'))
    expect(rule).toContain('! Content-Security-Policy')
    expect(rule).toContain('! X-Frame-Options')
    expect(rule).toContain('X-Frame-Options: SAMEORIGIN')
    expect(SEARCH_SUGGESTIONS_POLICY).toContain("script-src 'self'")
    expect(SEARCH_SUGGESTIONS_POLICY).toContain("frame-ancestors 'self'")
    expect(SEARCH_SUGGESTIONS_POLICY).toContain("default-src 'none'")
    expect(SEARCH_SUGGESTIONS_POLICY).not.toContain('unsafe-eval')
  })
})
