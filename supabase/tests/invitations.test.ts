// M3b "Done when": sign-up by invitation only. A new account without a code cannot start or
// join a household (so it can't read anything or use the AI); a "Share the app" code starts
// one household, once; used, expired or wrong-kind codes are refused; members are unaffected.
// Run: npm run test:rls
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, anonClient, appInvite, createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

let alice: TestUser
let stranger: TestUser
let friend: TestUser
let late: TestUser
let householdId: string

beforeAll(async () => {
  ;[alice, stranger, friend, late] = await Promise.all([
    createTestUser('Alice'),
    createTestUser('Stranger'),
    createTestUser('Friend'),
    createTestUser('Late'),
  ])
  householdId = (await createHousehold(alice, 'Maison')).data.id
})

afterAll(async () => {
  await deleteTestUsers([alice, stranger, friend, late].filter(Boolean))
})

const shareApp = async (user: TestUser) => (await user.client.rpc('create_app_invite')).data.code as string

describe('a new account without an invitation', () => {
  it('cannot start a household without a code, or with a made-up one', async () => {
    for (const p_code of ['', 'ABCDEFGH', null]) {
      const { error } = await stranger.client.rpc('create_household', { p_name: 'Mine', p_code })
      expect(error?.message).toBe('invalid_invite')
    }
  })

  it('cannot call the old create_household without a code', async () => {
    const { error } = await stranger.client.rpc('create_household', { p_name: 'Mine' })
    expect(error).not.toBeNull()
  })

  it('cannot make codes, or the project owner’s codes', async () => {
    expect((await stranger.client.rpc('create_app_invite')).error?.message).toBe('not_in_household')
    expect((await stranger.client.rpc('create_invite')).error?.message).toBe('not_in_household')
    expect((await stranger.client.rpc('admin_app_invite')).error).not.toBeNull()
  })

  it('cannot use the AI (no household to count it against)', async () => {
    expect((await stranger.client.rpc('use_ai_quota', { p_kind: 'photo' })).error?.message).toBe('not_in_household')
  })

  it('sees nothing', async () => {
    for (const table of ['households', 'household_members', 'invite_codes', 'inventory_items']) {
      expect((await stranger.client.from(table).select('*')).data).toEqual([])
    }
  })
})

describe('"Share the app" codes', () => {
  let code: string

  it('a member makes one; it says it starts a new household', async () => {
    code = await shareApp(alice)
    expect(code).toMatch(/^[A-HJ-KM-NP-Z2-9]{8}$/)
    expect((await friend.client.rpc('invite_kind', { p_code: code.toLowerCase() })).data).toBe('new_household')
  })

  it('cannot be used to join Alice’s household', async () => {
    expect((await friend.client.rpc('join_household', { p_code: code })).error?.message).toBe('invalid_invite')
  })

  it('starts a new, separate household, with the friend as owner', async () => {
    const { data, error } = await friend.client.rpc('create_household', { p_name: 'Chez Friend', p_code: code })
    expect(error).toBeNull()
    expect(data.id).not.toBe(householdId)
    expect((await friend.client.from('household_members').select('user_id, role')).data).toEqual([{ user_id: friend.id, role: 'owner' }])
    expect((await friend.client.from('households').select('id')).data).toEqual([{ id: data.id }])
  })

  it('works only once', async () => {
    expect((await late.client.rpc('invite_kind', { p_code: code })).data).toBeNull()
    expect((await late.client.rpc('create_household', { p_name: 'Again', p_code: code })).error?.message).toBe('invalid_invite')
  })

  it('is refused once expired', async () => {
    const expired = await shareApp(alice)
    await adminClient().from('invite_codes').update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq('code', expired)
    expect((await late.client.rpc('invite_kind', { p_code: expired })).data).toBeNull()
    expect((await late.client.rpc('create_household', { p_name: 'Late', p_code: expired })).error?.message).toBe('invalid_invite')
  })

  it('a household invite (join) cannot start a household, and still joins', async () => {
    const join = (await alice.client.rpc('create_invite')).data.code as string
    expect((await late.client.rpc('invite_kind', { p_code: join })).data).toBe('join')
    expect((await late.client.rpc('create_household', { p_name: 'Nope', p_code: join })).error?.message).toBe('invalid_invite')
    const { data, error } = await late.client.rpc('join_household', { p_code: join })
    expect(error).toBeNull()
    expect(data.id).toBe(householdId)
  })

  it('a new household invite does not cancel waiting "Share the app" codes', async () => {
    const waiting = await shareApp(alice)
    await alice.client.rpc('create_invite')
    expect((await alice.client.rpc('invite_kind', { p_code: waiting })).data).toBe('new_household')
  })

  it('at most 10 waiting at once per household', async () => {
    const results = []
    for (let i = 0; i < 12; i++) results.push(await alice.client.rpc('create_app_invite'))
    expect(results.at(-1)?.error?.message).toBe('too_many_invites')
    const waiting = await alice.client.from('invite_codes').select('code').eq('kind', 'new_household').eq('used', false)
    expect(waiting.data).toHaveLength(10)
  })

  it('a code that was not sent can be deleted by its household only, and frees its place', async () => {
    const [unsent] = (await alice.client.from('invite_codes').select('code').eq('kind', 'new_household').eq('used', false)).data!
    // Another household (the friend's) cannot delete it, and does not even see it.
    await friend.client.from('invite_codes').delete().eq('code', unsent.code)
    expect((await alice.client.rpc('invite_kind', { p_code: unsent.code })).data).toBe('new_household')
    expect((await alice.client.from('invite_codes').delete().eq('code', unsent.code).eq('used', false)).error).toBeNull()
    expect((await late.client.rpc('invite_kind', { p_code: unsent.code })).data).toBeNull()
    expect((await alice.client.rpc('create_app_invite')).error).toBeNull()
  })

  it('codes from the project owner (SQL editor) start a household too', async () => {
    const { data, error } = await stranger.client.rpc('create_household', { p_name: 'Stranger home', p_code: await appInvite() })
    expect(error).toBeNull()
    expect(data.name).toBe('Stranger home')
  })

  it('signed-out visitors learn nothing about a code', async () => {
    const anon = anonClient()
    expect((await anon.rpc('invite_kind', { p_code: await appInvite() })).data ?? null).toBeNull()
  })
})

describe('existing members are not affected', () => {
  it('Alice still reads her household and its members', async () => {
    expect((await alice.client.from('households').select('id, name')).data).toEqual([{ id: householdId, name: 'Maison' }])
    expect((await alice.client.from('household_members').select('user_id')).data).toHaveLength(2)
  })
})
