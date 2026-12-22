import { afterEach, expect, it, vi } from 'vitest'
import { createSupabaseServices } from './supabase'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

// The library retries the renewal for about 25 seconds before giving up.
it('an expired sign-in that can’t be renewed for lack of connection is a network error', async () => {
  vi.useFakeTimers()
  const part = (o: object) => btoa(JSON.stringify(o)).replace(/=/g, '')
  const user = { id: 'u1', email: 'a@example.com', is_anonymous: false }
  const token = `${part({ alg: 'HS256' })}.${part({ sub: 'u1', exp: 1 })}.x`
  localStorage.setItem('sb-localhost-auth-token', JSON.stringify({ access_token: token, refresh_token: 'r', expires_at: 1, expires_in: 3600, token_type: 'bearer', user }))
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('Failed to fetch')
  })
  const answer = createSupabaseServices('http://localhost:54321', 'key').households.getMine(null).catch((e: unknown) => e)
  await vi.advanceTimersByTimeAsync(60_000)
  expect(await answer).toMatchObject({ code: 'network' })
  vi.useRealTimers()
})
