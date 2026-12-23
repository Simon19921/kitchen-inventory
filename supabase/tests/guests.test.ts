// Sign-in with an invitation code (owner choice 2026-12-18): guest (anonymous) accounts.
// Run: npm run test:rls (local Supabase stack with Mailpit, anonymous sign-ins on in supabase/config.jsonc).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, appInvite, createGuest, createHousehold, createTestUser, deleteTestUsers, psql, type TestUser } from './helpers'

let host: TestUser
const made: TestUser[] = []
const guest = async (lang = 'en') => {
  const g = await createGuest(lang)
  made.push(g)
  return g
}

beforeAll(async () => {
  host = await createTestUser('Host')
  await createHousehold(host, 'Maison H')
})

afterAll(async () => {
  await deleteTestUsers([host, ...made].filter(Boolean))
})

describe('guest accounts', () => {
  it('a guest gets a profile in the language of the phone, and no email', async () => {
    const g = await guest('fr-CA')
    const p = await g.client.from('profiles').select('display_name, preferred_language').eq('id', g.id).single()
    expect(p.data).toEqual({ display_name: 'Me', preferred_language: 'fr-CA' })
    const u = await adminClient().auth.admin.getUserById(g.id)
    expect(u.data.user?.is_anonymous).toBe(true)
    expect(u.data.user?.email ?? '').toBe('')
  })

  it('without a valid code, a guest can do nothing', async () => {
    const g = await guest()
    expect((await g.client.rpc('create_household', { p_name: 'Nope', p_code: 'AAAAAAAA' })).error).not.toBeNull()
    expect((await g.client.rpc('join_household', { p_code: 'AAAAAAAA' })).error).not.toBeNull()
    expect((await g.client.from('inventory_items').select('id')).data).toEqual([])
    expect((await g.client.from('households').select('id')).data).toEqual([])
  })

  it('a guest joins with a household invite, sets a name, and sees the household', async () => {
    const invite = await host.client.rpc('create_invite')
    const g = await guest()
    expect((await g.client.rpc('invite_kind', { p_code: invite.data.code })).data).toBe('join')
    expect((await g.client.from('profiles').update({ display_name: 'Jordan' }).eq('id', g.id)).error).toBeNull()
    expect((await g.client.rpc('join_household', { p_code: invite.data.code })).error).toBeNull()
    const members = await host.client.from('household_members').select('user_id, profiles(display_name)')
    expect(members.data).toContainEqual({ user_id: g.id, profiles: { display_name: 'Jordan' } })
  })

  it('a guest starts a household with a "Share the app" code', async () => {
    const g = await guest()
    const created = await g.client.rpc('create_household', { p_name: 'Chez G', p_code: await appInvite() })
    expect(created.error).toBeNull()
  })
})

/** The 6-digit code in the latest email to this address (local stack: Mailpit); `not`: the code already used. */
async function emailedCode(address: string, not?: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const q = encodeURIComponent(`to:"${address}"`)
    const r = await fetch(`http://127.0.0.1:54324/api/v1/search?query=${q}`).then((r) => r.json())
    if (r.messages?.length) {
      const m = await fetch(`http://127.0.0.1:54324/api/v1/message/${r.messages[0].ID}`).then((r) => r.json())
      const code = m.Text.match(/\b(\d{6})\b/)[1]
      if (code !== not) return code
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('no email for ' + address)
}

describe('adding an email to a guest account', () => {
  it('the email is not on the account until the emailed code is typed', async () => {
    const g = await guest()
    const address = `guest-${Date.now()}@test.local`
    const asked = await g.client.auth.updateUser({ email: address })
    expect(asked.error).toBeNull()
    // Still a guest with no email: claiming an address needs its code.
    const before = await adminClient().auth.admin.getUserById(g.id)
    expect(before.data.user?.email ?? '').toBe('')
    expect(before.data.user?.is_anonymous).toBe(true)

    const wrong = await g.client.auth.verifyOtp({ email: address, token: '000000', type: 'email_change' })
    expect(wrong.error).not.toBeNull()
    const ok = await g.client.auth.verifyOtp({ email: address, token: await emailedCode(address), type: 'email_change' })
    expect(ok.error).toBeNull()
    const after = await adminClient().auth.admin.getUserById(g.id)
    expect(after.data.user?.email).toBe(address)
    expect(after.data.user?.is_anonymous).toBe(false)
  })

  it('signing out and back in with that email finds the same household', async () => {
    const g = await guest()
    expect((await g.client.rpc('create_household', { p_name: 'Chez retour', p_code: await appInvite() })).error).toBeNull()
    const address = `back-${Date.now()}@test.local`
    await g.client.auth.updateUser({ email: address })
    const first = await emailedCode(address)
    expect((await g.client.auth.verifyOtp({ email: address, token: first, type: 'email_change' })).error).toBeNull()
    await g.client.auth.signOut()
    expect((await g.client.from('households').select('name')).data ?? []).toEqual([])

    const asked = await g.client.auth.signInWithOtp({ email: address, options: { shouldCreateUser: false } })
    expect(asked.error).toBeNull()
    const back = await g.client.auth.verifyOtp({ email: address, token: await emailedCode(address, first), type: 'email' })
    expect(back.error).toBeNull()
    expect(back.data.user?.id).toBe(g.id)
    expect((await g.client.from('households').select('name')).data).toEqual([{ name: 'Chez retour' }])
  })

  it("refuses another account's email", async () => {
    const g = await guest()
    const taken = await g.client.auth.updateUser({ email: host.email })
    expect(taken.error?.code).toBe('email_exists')
  })
})

describe('cleanup of guests who never joined', () => {
  const age = (id: string, days: number) => psql(`update auth.users set created_at = now() - interval '${days} days' where id = '${id}'`)
  const exists = async (id: string) => (await adminClient().auth.admin.getUserById(id)).data.user !== null

  it('deletes guests older than 2 days without a household; keeps members, new guests and email accounts', async () => {
    const stale = await guest()
    const fresh = await guest()
    const member = await guest()
    await member.client.rpc('create_household', { p_name: 'Kept', p_code: await appInvite() })
    const emailUser = await createTestUser('Noemail')
    made.push(emailUser)
    for (const u of [stale, member, emailUser]) expect(age(u.id, 3).error).toBeNull()
    expect(age(fresh.id, 1).error).toBeNull()

    const deleted = Number(psql('select private.delete_stale_guests()').out)
    expect(deleted).toBeGreaterThanOrEqual(1)
    expect(await exists(stale.id)).toBe(false)
    expect(await exists(fresh.id)).toBe(true)
    expect(await exists(member.id)).toBe(true)
    expect(await exists(emailUser.id)).toBe(true)
  })

  it('runs daily, and only the database can run it', async () => {
    expect(psql("select schedule || ' ' || command from cron.job where jobname = 'delete-stale-guests'").out).toBe(
      '23 9 * * * select private.delete_stale_guests()',
    )
    expect(psql('select private.delete_stale_guests()', 'authenticated').error).toMatch(/permission denied/)
  })
})
