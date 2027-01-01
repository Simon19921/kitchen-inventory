// Member rights (owner request 2026-12-18, docs/PLANS-M10.md 6b): owner, manager, member,
// recipes. The database decides; the app only hides what a level can't do.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

let owner: TestUser
let manager: TestUser
let member: TestUser
let reader: TestUser
let outsider: TestUser
let home: string

async function join(user: TestUser) {
  const invite = await owner.client.rpc('create_invite', { p_household_id: home })
  const { error } = await user.client.rpc('join_household', { p_code: invite.data.code })
  if (error) throw error
}

const setRole = (by: TestUser, user: TestUser, role: string) =>
  by.client.rpc('set_member_role', { p_household_id: home, p_user_id: user.id, p_role: role })

beforeAll(async () => {
  ;[owner, manager, member, reader, outsider] = await Promise.all(
    ['Olive', 'Mia', 'Max', 'Rita', 'Otto'].map((n) => createTestUser(n)),
  )
  home = (await createHousehold(owner, 'Rights home')).data.id
  for (const u of [manager, member, reader]) await join(u)
  await createHousehold(outsider, 'Elsewhere')
})

afterAll(async () => {
  await deleteTestUsers([owner, manager, member, reader, outsider])
})

describe('member levels', () => {
  it('new people join as members; the owner sets levels', async () => {
    const roles = await owner.client.from('household_members').select('user_id, role').eq('household_id', home)
    expect(roles.data!.find((r) => r.user_id === member.id)?.role).toBe('member')
    expect((await setRole(owner, manager, 'manager')).error).toBeNull()
    expect((await setRole(manager, reader, 'recipes')).error).toBeNull()
    expect((await setRole(owner, reader, 'boss')).error?.message).toBe('invalid_role')
  })

  it('only the owner and managers read the invitation code; it ends when someone is removed or a manager goes down', async () => {
    const codes = (u: TestUser) => u.client.from('invite_codes').select('code').eq('household_id', home).eq('used', false)
    await owner.client.rpc('create_invite', { p_household_id: home })
    expect((await codes(owner)).data).toHaveLength(1)
    expect((await codes(manager)).data).toHaveLength(1)
    expect((await codes(member)).data).toEqual([])
    expect((await codes(reader)).data).toEqual([])

    const guest = await createTestUser('Gus')
    try {
      await join(guest)
      const { data: invite } = await owner.client.rpc('create_invite', { p_household_id: home })
      expect((await owner.client.rpc('remove_member', { p_household_id: home, p_user_id: guest.id })).error).toBeNull()
      expect((await guest.client.rpc('join_household', { p_code: invite.code })).error?.message).toBe('invalid_invite')
      expect((await codes(owner)).data).toEqual([])
    } finally {
      await deleteTestUsers([guest])
    }

    // A guest leaving by themselves could not read the code: it stays good for the person it was made for.
    const leaver = await createTestUser('Lee')
    try {
      await join(leaver)
      const { data: invite } = await owner.client.rpc('create_invite', { p_household_id: home })
      expect((await leaver.client.rpc('leave_household', { p_household_id: home })).error).toBeNull()
      expect((await codes(owner)).data).toEqual([{ code: invite.code }])
    } finally {
      await deleteTestUsers([leaver])
    }

    await owner.client.rpc('create_invite', { p_household_id: home })
    await setRole(owner, manager, 'member')
    expect((await codes(owner)).data).toEqual([])
    await setRole(owner, manager, 'manager')
  })

  it('members and "recipes and list" people change no levels; nobody changes the owner', async () => {
    expect((await setRole(member, reader, 'manager')).error?.message).toBe('not_allowed')
    expect((await setRole(reader, reader, 'manager')).error?.message).toBe('not_allowed')
    expect((await setRole(outsider, member, 'manager')).error?.message).toBe('not_allowed')
    expect((await setRole(manager, owner, 'member')).error?.message).toBe('not_allowed')
    expect((await setRole(manager, member, 'owner')).error?.message).toBe('not_allowed')
    // Not by writing the table directly either.
    expect((await member.client.from('household_members').update({ role: 'owner' }).eq('user_id', member.id)).error?.code).toBe('42501')
  })

  it('"recipes and list": sees the food, asks for recipes, uses the list; never changes the inventory', async () => {
    const added = await owner.client.from('inventory_items').insert({ household_id: home, name: 'Milk', location: 'fridge' }).select('id').single()
    expect(added.error).toBeNull()
    expect((await reader.client.from('inventory_items').select('id').eq('household_id', home)).data).toHaveLength(1)
    expect((await reader.client.from('inventory_items').insert({ household_id: home, name: 'Cake', location: 'fridge' })).error?.code).toBe('42501')
    const changed = await reader.client.from('inventory_items').update({ name: 'Water' }).eq('id', added.data!.id).select('id')
    expect(changed.data).toEqual([])

    expect((await reader.client.from('shopping_list_items').insert({ household_id: home, name: 'Eggs' })).error).toBeNull()
    expect((await reader.client.rpc('use_ai_quota', { p_kind: 'recipe', p_household_id: home })).error).toBeNull()
    expect((await reader.client.rpc('use_ai_quota', { p_kind: 'photo', p_household_id: home })).error?.message).toBe('not_allowed')
    expect((await reader.client.rpc('use_ai_quota', { p_kind: 'text', p_household_id: home })).error?.message).toBe('not_allowed')
  })

  it('"opened on": a member sets and clears it; "recipes and list" and another household can’t', async () => {
    const added = await member.client.from('inventory_items').insert({ household_id: home, name: 'Sauce', location: 'fridge', opened_on: '2026-12-20' }).select('id, opened_on').single()
    expect(added.data?.opened_on).toBe('2026-12-20')
    const change = (u: TestUser, opened_on: string | null) => u.client.from('inventory_items').update({ opened_on }).eq('id', added.data!.id).select('opened_on')
    expect((await change(member, null)).data).toEqual([{ opened_on: null }])
    expect((await change(member, '2026-12-21')).data).toEqual([{ opened_on: '2026-12-21' }])
    expect((await change(reader, null)).data).toEqual([])
    expect((await change(outsider, null)).data).toEqual([])
    expect((await owner.client.from('inventory_items').select('opened_on').eq('id', added.data!.id).single()).data?.opened_on).toBe('2026-12-21')
  })

  it('the days an opened, frozen food had left: a member sets and clears them; the others can’t', async () => {
    const added = await member.client.from('inventory_items').insert({ household_id: home, name: 'Cream', location: 'freezer', opened_on: '2026-12-20', days_left: 4 }).select('id, days_left').single()
    expect(added.data?.days_left).toBe(4)
    const change = (u: TestUser, days_left: number | null) => u.client.from('inventory_items').update({ days_left }).eq('id', added.data!.id).select('days_left')
    expect((await change(member, null)).data).toEqual([{ days_left: null }])
    expect((await change(member, -2)).data).toEqual([{ days_left: -2 }])
    expect((await change(member, 1_000_000)).error?.code).toBe('23514')
    expect((await change(reader, null)).data).toEqual([])
    expect((await change(outsider, null)).data).toEqual([])
    expect((await owner.client.from('inventory_items').select('days_left').eq('id', added.data!.id).single()).data?.days_left).toBe(-2)
  })

  it('the day added: given with a new item only, never changed afterwards', async () => {
    const day = '2026-12-05T17:00:00+00:00'
    const added = await member.client.from('inventory_items').insert({ household_id: home, name: 'Yogurt', location: 'fridge', added_at: day }).select('id, added_at').single()
    expect(added.data?.added_at).toBe(day)
    expect((await member.client.from('inventory_items').update({ added_at: '2026-12-20T17:00:00Z' }).eq('id', added.data!.id).select('id')).error?.code).toBe('42501')
    expect((await reader.client.from('inventory_items').insert({ household_id: home, name: 'Kefir', location: 'fridge', added_at: day })).error).not.toBeNull()
    expect((await outsider.client.from('inventory_items').insert({ household_id: home, name: 'Kefir', location: 'fridge', added_at: day })).error).not.toBeNull()
  })

  it('members change the inventory and use the AI for it, but not the household settings or the people', async () => {
    expect((await member.client.from('inventory_items').insert({ household_id: home, name: 'Bread', location: 'pantry' })).error).toBeNull()
    expect((await member.client.rpc('use_ai_quota', { p_kind: 'photo', p_household_id: home })).error).toBeNull()

    const renamed = await member.client.from('households').update({ name: 'Mine now' }).eq('id', home).select('id')
    expect(renamed.data).toEqual([])
    expect((await member.client.from('recipe_sites').insert({ household_id: home, name: 'X', domain: 'x.com' })).error?.code).toBe('42501')
    expect((await member.client.from('stores').insert({ household_id: home, banner: 'provigo', name: 'Provigo' })).error?.code).toBe('42501')
    expect((await member.client.rpc('create_invite', { p_household_id: home })).error?.message).toBe('not_allowed')
    expect((await member.client.rpc('create_app_invite', { p_household_id: home })).error?.message).toBe('not_allowed')
    expect((await member.client.rpc('remove_member', { p_user_id: reader.id, p_household_id: home })).error?.message).toBe('not_owner')
  })

  it('a household started without a code gives no “Share the app” code, even to its owner (owner, 2027-01-01)', async () => {
    const own = await reader.client.rpc('create_household', { p_name: 'My own', p_code: '' })
    expect(own.error).toBeNull()
    const mine = (own.data as { id: string }).id
    expect((await reader.client.rpc('create_app_invite', { p_household_id: mine })).error?.message).toBe('not_allowed')
    // It still works as a household: its owner invites people to it.
    expect((await reader.client.rpc('create_invite', { p_household_id: mine })).error).toBeNull()
    // A household started with a code still shares the app.
    expect((await owner.client.rpc('create_app_invite', { p_household_id: home })).error).toBeNull()
    expect((await reader.client.rpc('leave_household', { p_household_id: mine })).error).toBeNull()
  })

  it('managers change the settings and invite, but can’t remove the owner or delete the household', async () => {
    const renamed = await manager.client.from('households').update({ name: 'Rights home!' }).eq('id', home).select('name')
    expect(renamed.data).toEqual([{ name: 'Rights home!' }])
    expect((await manager.client.from('stores').insert({ household_id: home, banner: 'provigo', name: 'Provigo' })).error).toBeNull()
    expect((await manager.client.rpc('create_invite', { p_household_id: home })).error).toBeNull()
    expect((await manager.client.rpc('remove_member', { p_user_id: owner.id, p_household_id: home })).error?.message).toBe('not_allowed')
    expect((await manager.client.rpc('delete_household', { p_confirm_name: 'Rights home!', p_household_id: home })).error?.message).toBe('not_owner')
  })

  it('owners and managers give a member a name for this household; clearing it goes back to their own', async () => {
    const name = (by: TestUser, user: TestUser, n: string | null) =>
      by.client.rpc('set_member_name', { p_household_id: home, p_user_id: user.id, p_name: n })
    expect((await name(manager, reader, '  Grandma  ')).error).toBeNull()
    const shown = async () =>
      (await member.client.from('household_members').select('display_name').eq('household_id', home).eq('user_id', reader.id).single()).data!.display_name
    expect(await shown()).toBe('Grandma')
    expect((await name(member, reader, 'Nope')).error?.message).toBe('not_allowed')
    expect((await name(owner, reader, 'x'.repeat(61))).error?.message).toBe('invalid_name')
    expect((await name(owner, outsider, 'Otto')).error?.message).toBe('not_a_member')
    expect((await name(owner, reader, '')).error).toBeNull()
    expect(await shown()).toBeNull()
  })

  it('only the owner hands over ownership; the old owner becomes a manager', async () => {
    expect((await setRole(owner, member, 'owner')).error).toBeNull()
    const roles = (await owner.client.from('household_members').select('user_id, role').eq('household_id', home)).data!
    const role = (u: TestUser) => roles.find((r) => r.user_id === u.id)?.role
    expect([role(owner), role(member)]).toEqual(['manager', 'owner'])
    expect(roles.filter((r) => r.role === 'owner')).toHaveLength(1)
    // Give it back for the next test.
    expect((await setRole(member, owner, 'owner')).error).toBeNull()
  })

  it('when the owner leaves, a manager takes over before an older member', async () => {
    const h = (await createHousehold(outsider, 'Leaving home')).data.id
    const code = async () => (await outsider.client.rpc('create_invite', { p_household_id: h })).data.code
    await reader.client.rpc('join_household', { p_code: await code() })
    await member.client.rpc('join_household', { p_code: await code() })
    expect((await outsider.client.rpc('set_member_role', { p_household_id: h, p_user_id: member.id, p_role: 'manager' })).error).toBeNull()
    expect((await outsider.client.rpc('leave_household', { p_household_id: h })).error).toBeNull()
    const roles = (await member.client.from('household_members').select('user_id, role').eq('household_id', h)).data!
    expect(roles.find((r) => r.user_id === member.id)?.role).toBe('owner')
    expect(roles.find((r) => r.user_id === reader.id)?.role).toBe('member')
  })
})
