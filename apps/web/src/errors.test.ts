import { describe, expect, it } from 'vitest'
import { toServiceError } from './services/supabase'
import { ServiceError } from './services/types'

const code = (err: unknown) => toServiceError(err).code

describe('error messages: Supabase errors become the right message', () => {
  it('no connection', () => {
    expect(code(new TypeError('Failed to fetch'))).toBe('network')
    expect(code({ name: 'AuthRetryableFetchError', message: '' })).toBe('network')
    expect(code(new TypeError('Load failed'))).toBe('network') // Safari
    expect(code(new TypeError('The network connection was lost.'))).toBe('network') // Safari
  })

  it('the database functions’ own errors', () => {
    for (const c of ['already_in_household', 'invalid_invite', 'not_in_household', 'not_owner', 'too_many_invites']) {
      expect(code({ message: c, code: 'P0001' })).toBe(c)
    }
  })

  it('sign-in: too many emails, address not allowed, bad address, wrong or expired code', () => {
    expect(code({ status: 429, message: 'For security purposes, you can only request this after 42 seconds.' })).toBe('rate_limited')
    expect(code({ code: 'over_email_send_rate_limit', message: 'Email rate limit exceeded' })).toBe('rate_limited')
    expect(code({ message: 'Email address not authorized' })).toBe('email_not_allowed')
    expect(code({ code: 'email_address_invalid', message: 'Email address "x" is invalid' })).toBe('invalid_email')
    expect(code({ code: 'otp_expired', message: 'Token has expired or is invalid' })).toBe('invalid_code')
    expect(code({ message: 'Token has expired or is invalid' })).toBe('invalid_code')
  })

  it('other database errors are not mistaken for a wrong sign-in code', () => {
    expect(code({ code: '22P02', message: 'invalid input syntax for type uuid: "x"' })).toBe('unknown')
    expect(code({ code: '23514', message: 'new row for relation "inventory_items" violates check constraint' })).toBe('unknown')
    expect(code(null)).toBe('unknown')
  })

  it('keeps errors that are already the app’s', () => {
    const e = new ServiceError('household_limit')
    expect(toServiceError(e)).toBe(e)
  })
})
