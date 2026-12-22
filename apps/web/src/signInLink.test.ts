// A sign-in found in the page's address (security review 2026-12-22).
import { afterEach, describe, expect, it } from 'vitest'
import { mayOpenSession } from './services/supabase'

const KEY = 'sb-example-auth-token'
const token = (sub: string) => `h.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.s`
const signedInAs = (id: string) => localStorage.setItem(KEY, JSON.stringify({ access_token: 'x', user: { id } }))

afterEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

describe('the link in the sign-in email', () => {
  it('signs in on a phone nobody uses yet', () => {
    expect(mayOpenSession({ access_token: token('me') }, KEY)).toBe(true)
  })

  it('works for the person already signed in', () => {
    signedInAs('me')
    expect(mayOpenSession({ access_token: token('me') }, KEY)).toBe(true)
  })

  it('never replaces someone else’s session, and the address is cleaned', () => {
    signedInAs('me')
    window.history.replaceState(null, '', '/recipes?x=1#access_token=abc&refresh_token=def')
    expect(mayOpenSession({ access_token: token('attacker') }, KEY)).toBe(false)
    expect(mayOpenSession({ access_token: 'garbage' }, KEY)).toBe(false)
    expect(window.location.href).toMatch(/\/recipes\?x=1$/)
    expect(localStorage.getItem(KEY)).toContain('"me"')
  })

  it('an unreadable stored session is kept, not replaced', () => {
    localStorage.setItem(KEY, '{broken')
    expect(mayOpenSession({ access_token: token('me') }, KEY)).toBe(false)
  })

  it('ordinary addresses are not sign-ins; an expired email link still shows its error', () => {
    expect(mayOpenSession({ text: 'a recipe' }, KEY)).toBe(false)
    expect(mayOpenSession({ error: 'access_denied' }, KEY)).toBe(true)
  })
})
