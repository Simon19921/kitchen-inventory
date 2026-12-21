// Send feedback (owner request 2026-12-21): signed-in people add what they write through
// send_feedback; nobody reads it through the app; the owner reads it in the Supabase dashboard.
// Run: npm run test:rls (local stack).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, anonClient, createGuest, createTestUser, deleteTestUsers, psql, type TestUser } from './helpers'

let ann: TestUser
let guest: TestUser
const rows = (u: TestUser) => psql(`select kind || '|' || message || '|' || coalesce(reply_to, '-') || '|' || language || '|' || coalesce(details, '-') from support.feedback where user_id = '${u.id}' order by id`).out

beforeAll(async () => {
  ann = await createTestUser('Ann')
  guest = await createGuest('fr')
})

afterAll(async () => {
  await deleteTestUsers([ann, guest].filter(Boolean))
})

describe('send feedback', () => {
  it('keeps the message, the language and the technical details, and the email only when asked', async () => {
    expect((await ann.client.rpc('send_feedback', { p_kind: 'problem', p_message: '  The list did not sync  ', p_language: 'en', p_details: 'version 1.2 · android-app · list' })).error).toBeNull()
    expect((await ann.client.rpc('send_feedback', { p_kind: 'idea', p_message: 'Dark blue color', p_language: 'en', p_reply: true })).error).toBeNull()
    expect(rows(ann)).toBe(`problem|The list did not sync|-|en|version 1.2 · android-app · list\nidea|Dark blue color|${ann.email}|en|-`)
  })

  it('a guest without an email can write; asking for an answer keeps no address', async () => {
    expect((await guest.client.rpc('send_feedback', { p_kind: 'other', p_message: 'Merci !', p_language: 'fr', p_reply: true })).error).toBeNull()
    expect(rows(guest)).toBe('other|Merci !|-|fr|-')
  })

  it('refuses an empty or too long message, an unknown kind or language', async () => {
    const bad = [
      { p_kind: 'problem', p_message: '   ', p_language: 'en' },
      { p_kind: 'problem', p_message: 'x'.repeat(2001), p_language: 'en' },
      { p_kind: 'spam', p_message: 'hello', p_language: 'en' },
      { p_kind: 'idea', p_message: 'hello', p_language: 'de' },
      { p_kind: 'idea', p_message: 'hello', p_language: 'en', p_details: 'x'.repeat(1001) },
    ]
    for (const args of bad) expect((await guest.client.rpc('send_feedback', args)).error?.message, JSON.stringify(args).slice(0, 80)).toBe('not_allowed')
  })

  it('allows 5 a day per person', async () => {
    for (let i = 0; i < 4; i++) expect((await guest.client.rpc('send_feedback', { p_kind: 'idea', p_message: `idea ${i}`, p_language: 'fr' })).error).toBeNull()
    expect((await guest.client.rpc('send_feedback', { p_kind: 'idea', p_message: 'one too many', p_language: 'fr' })).error?.message).toBe('feedback_limit')
    // Ann's own count is separate.
    expect((await ann.client.rpc('send_feedback', { p_kind: 'idea', p_message: 'still fine', p_language: 'en' })).error).toBeNull()
  })

  it('a visitor who is not signed in cannot write', async () => {
    expect((await anonClient().rpc('send_feedback', { p_kind: 'idea', p_message: 'hi', p_language: 'en' })).error).not.toBeNull()
  })

  it('nobody reads it through the app, not even with the server key', async () => {
    for (const role of ['authenticated', 'anon']) {
      expect(psql('select count(*) from support.feedback', role).error, role).toMatch(/permission denied/)
    }
    expect((await adminClient().schema('support').from('feedback').select('id')).error).not.toBeNull()
  })

  it('deletes feedback older than 180 days, and all of a person’s feedback with their account', async () => {
    psql(`insert into support.feedback (at, user_id, kind, message, language) values (now() - interval '181 days', '${ann.id}', 'idea', 'old one', 'en')`)
    expect((await ann.client.rpc('send_feedback', { p_kind: 'idea', p_message: 'new one', p_language: 'en' })).error).toBeNull()
    expect(psql(`select count(*) from support.feedback where message = 'old one'`).out).toBe('0')
    await deleteTestUsers([guest])
    expect(psql(`select count(*) from support.feedback where user_id = '${guest.id}'`).out).toBe('0')
    guest = undefined as unknown as TestUser
  })
})
