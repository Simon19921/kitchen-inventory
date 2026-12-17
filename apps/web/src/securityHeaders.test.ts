import { describe, expect, it } from 'vitest'
import { contentSecurityPolicy, headersFile } from './lib/securityHeaders'

describe('security headers', () => {
  it('allows only the app itself and its Supabase project (HTTPS and live sync)', () => {
    const csp = contentSecurityPolicy('https://abcd.supabase.co')
    expect(csp).toContain("connect-src 'self' https://abcd.supabase.co wss://abcd.supabase.co;")
    expect(csp).toContain("script-src 'self';")
    expect(csp).not.toContain('unsafe')
    expect(csp).toContain("frame-ancestors 'none'")
  })

  it('still writes a safe policy when the build has no Supabase address', () => {
    expect(contentSecurityPolicy(undefined)).toContain("connect-src 'self';")
    expect(contentSecurityPolicy('not a url')).toContain("connect-src 'self';")
  })

  it('applies to every page and blocks framing and type sniffing', () => {
    const file = headersFile('https://abcd.supabase.co')
    expect(file.startsWith('/*\n')).toBe(true)
    expect(file).toContain('X-Frame-Options: DENY')
    expect(file).toContain('X-Content-Type-Options: nosniff')
  })
})
