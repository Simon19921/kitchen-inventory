// M1 "Done when": two accounts see the same household, and a third account cannot read it.
// Runs against the local Supabase stack through the real API (PostgREST + RLS), exactly as
// the app does. Run: npm run test:rls
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, anonClient, appInvite, createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

let alice: TestUser
let bob: TestUser
let eve: TestUser
let householdId: string
let inviteCode: string

beforeAll(async () => {
  ;[alice, bob, eve] = await Promise.all([
    createTestUser('Alice'),
    createTestUser('Bob'),
    createTestUser('Eve'),
  ])
})

afterAll(async () => {
  await deleteTestUsers([alice, bob, eve].filter(Boolean))
})

describe('sign-up', () => {
  it('creates a profile for each new user, visible to that user', async () => {
    const { data, error } = await alice.client.from('profiles').select('id, display_name')
    expect(error).toBeNull()
    expect(data).toEqual([{ id: alice.id, display_name: 'Alice' }])
  })
})

describe('create household and invite', () => {
  it('Alice creates a household and becomes its owner', async () => {
    const { data, error } = await createHousehold(alice, '  Chez nous  ')
    expect(error).toBeNull()
    expect(data.name).toBe('Chez nous')
    householdId = data.id

    const members = await alice.client.from('household_members').select('user_id, role')
    expect(members.data).toEqual([{ user_id: alice.id, role: 'owner' }])
  })

  it('a member can start another household (M10), and leaving it keeps the first', async () => {
    const { data, error } = await alice.client.rpc('create_household', { p_name: 'Chalet', p_code: '' })
    expect(error).toBeNull()
    expect((await alice.client.rpc('leave_household', { p_household_id: data.id })).error).toBeNull()
    const mine = await alice.client.from('household_members').select('household_id, role')
    expect(mine.data).toEqual([{ household_id: householdId, role: 'owner' }])
  })

  it('Alice creates an 8-character invite code that expires', async () => {
    const { data, error } = await alice.client.rpc('create_invite')
    expect(error).toBeNull()
    expect(data.code).toMatch(/^[A-HJ-KM-NP-Z2-9]{8}$/)
    expect(new Date(data.expires_at).getTime()).toBeGreaterThan(Date.now())
    inviteCode = data.code
  })

  it('Eve cannot see invite codes of a household she is not in', async () => {
    const { data } = await eve.client.from('invite_codes').select('code')
    expect(data).toEqual([])
  })

  it('Bob joins with the code (case and dashes do not matter)', async () => {
    const typed = `${inviteCode.slice(0, 4).toLowerCase()}-${inviteCode.slice(4)}`
    const { data, error } = await bob.client.rpc('join_household', { p_code: typed })
    expect(error).toBeNull()
    expect(data.id).toBe(householdId)
  })

  it('a used code cannot be used again', async () => {
    const { error } = await eve.client.rpc('join_household', { p_code: inviteCode })
    expect(error?.message).toBe('invalid_invite')
  })

  it('an expired code is refused', async () => {
    const admin = adminClient()
    await admin.from('invite_codes').insert({
      household_id: householdId,
      code: 'EXP1RED2'.replace('1', 'Z'),
      expires_at: new Date(Date.now() - 60_000).toISOString(),
    })
    const { error } = await eve.client.rpc('join_household', { p_code: 'EXPZRED2' })
    expect(error?.message).toBe('invalid_invite')
  })

  it('an unknown code is refused with the same error', async () => {
    const { error } = await eve.client.rpc('join_household', { p_code: 'ZZZZ2222' })
    expect(error?.message).toBe('invalid_invite')
  })
})

describe('two members see the same household', () => {
  it('Alice and Bob read the same household', async () => {
    const a = await alice.client.from('households').select('id, name')
    const b = await bob.client.from('households').select('id, name')
    expect(a.data).toEqual([{ id: householdId, name: 'Chez nous' }])
    expect(b.data).toEqual(a.data)
  })

  it('both see both members, with display names', async () => {
    for (const u of [alice, bob]) {
      const { data } = await u.client
        .from('household_members')
        .select('user_id, role, profiles(display_name)')
        .order('role', { ascending: false })
      expect(data).toEqual([
        { user_id: alice.id, role: 'owner', profiles: { display_name: 'Alice' } },
        { user_id: bob.id, role: 'member', profiles: { display_name: 'Bob' } },
      ])
    }
  })

  it('a manager can rename the household and set the dietary preference', async () => {
    expect((await alice.client.rpc('set_member_role', { p_household_id: householdId, p_user_id: bob.id, p_role: 'manager' })).error).toBeNull()
    const { error } = await bob.client
      .from('households')
      .update({ name: 'Chez nous', dietary_preference: 'vegetarian' })
      .eq('id', householdId)
    expect(error).toBeNull()
    const { data } = await alice.client.from('households').select('dietary_preference').single()
    expect(data?.dietary_preference).toBe('vegetarian')
  })

  it('a member cannot change roles or move members (no update privilege)', async () => {
    const { error } = await bob.client.from('household_members').update({ role: 'owner' }).eq('user_id', bob.id)
    expect(error?.code).toBe('42501')
  })

  it('a member cannot edit another member’s profile', async () => {
    const { data } = await bob.client.from('profiles').update({ display_name: 'Hacked' }).eq('id', alice.id).select()
    expect(data).toEqual([])
    const check = await alice.client.from('profiles').select('display_name').eq('id', alice.id).single()
    expect(check.data?.display_name).toBe('Alice')
  })
})

describe('a third account cannot read or change the household', () => {
  it('Eve sees no household, no members, no invite codes', async () => {
    expect((await eve.client.from('households').select('*')).data).toEqual([])
    expect((await eve.client.from('household_members').select('*')).data).toEqual([])
    expect((await eve.client.from('invite_codes').select('*')).data).toEqual([])
  })

  it('Eve sees only her own profile', async () => {
    const { data } = await eve.client.from('profiles').select('id')
    expect(data).toEqual([{ id: eve.id }])
  })

  it('Eve cannot read the household even by id', async () => {
    const { data } = await eve.client.from('households').select('*').eq('id', householdId)
    expect(data).toEqual([])
  })

  it('Eve cannot rename the household', async () => {
    const { data } = await eve.client.from('households').update({ name: 'Pwned' }).eq('id', householdId).select()
    expect(data).toEqual([])
    const check = await alice.client.from('households').select('name').single()
    expect(check.data?.name).toBe('Chez nous')
  })

  it('Eve cannot add herself as a member directly', async () => {
    const { error } = await eve.client
      .from('household_members')
      .insert({ household_id: householdId, user_id: eve.id, role: 'member' })
    expect(error?.code).toBe('42501')
  })

  it('Eve cannot create a household or invite code by direct insert', async () => {
    const h = await eve.client.from('households').insert({ name: 'Direct' })
    expect(h.error?.code).toBe('42501')
    const i = await eve.client
      .from('invite_codes')
      .insert({ household_id: householdId, code: 'ABCDEFGH', expires_at: new Date(Date.now() + 1e7).toISOString() })
    expect(i.error?.code).toBe('42501')
  })

  it('Eve cannot create an invite code for a household she is not in', async () => {
    const { error } = await eve.client.rpc('create_invite')
    expect(error?.message).toBe('not_in_household')
  })

  it('Eve cannot delete the household’s invite codes', async () => {
    const live = await alice.client.rpc('create_invite')
    await eve.client.from('invite_codes').delete().eq('household_id', householdId)
    const still = await alice.client.from('invite_codes').select('code').eq('code', live.data.code)
    expect(still.data).toHaveLength(1)
  })

  it('Eve can create her own household and still sees only hers', async () => {
    const { data, error } = await createHousehold(eve, 'Eve home')
    expect(error).toBeNull()
    const mine = await eve.client.from('households').select('id')
    expect(mine.data).toEqual([{ id: data.id }])
    const aliceView = await alice.client.from('households').select('id')
    expect(aliceView.data).toEqual([{ id: householdId }])
  })
})

describe('signed-out visitors (anon role) get nothing', () => {
  it('cannot read any table', async () => {
    const anon = anonClient()
    for (const table of ['profiles', 'households', 'household_members', 'invite_codes']) {
      const { data, error } = await anon.from(table).select('*')
      expect(data ?? []).toEqual([])
      expect(error?.code).toBe('42501')
    }
  })

  it('cannot call household functions', async () => {
    const anon = anonClient()
    expect((await anon.rpc('create_household', { p_name: 'x', p_code: await appInvite() })).error).not.toBeNull()
    expect((await anon.rpc('create_app_invite')).error).not.toBeNull()
    expect((await anon.rpc('invite_kind', { p_code: inviteCode })).error).not.toBeNull()
    expect((await anon.rpc('join_household', { p_code: inviteCode })).error).not.toBeNull()
    expect((await anon.rpc('create_invite')).error).not.toBeNull()
  })
})
