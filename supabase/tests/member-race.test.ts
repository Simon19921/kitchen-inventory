// Changes to a household's members wait for each other (in-depth review of 2026-12-30): two people
// leaving at the same moment left the household with no owner, or empty for good.
// Run: npm run test:rls (local Supabase stack).
import { afterAll, describe, expect, it } from 'vitest'
import { createHousehold, createTestUser, deleteTestUsers, psql, type TestUser } from './helpers'

const made: TestUser[] = []
afterAll(() => deleteTestUsers(made))

async function household(roles: ('manager' | 'member')[]) {
  const owner = await createTestUser('Owner')
  made.push(owner)
  const id = (await createHousehold(owner, 'Maison')).data.id as string
  const others: TestUser[] = []
  for (const role of roles) {
    const user = await createTestUser(role)
    made.push(user)
    const invite = await owner.client.rpc('create_invite', { p_household_id: id })
    expect((await user.client.rpc('join_household', { p_code: invite.data.code })).error).toBeNull()
    if (role === 'manager') await owner.client.rpc('set_member_role', { p_household_id: id, p_user_id: user.id, p_role: 'manager' })
    others.push(user)
  }
  return { id, owner, others }
}
const roles = (id: string) => psql(`select coalesce(string_agg(role, ',' order by role), '') from public.household_members where household_id = '${id}'`).out
const exists = (id: string) => psql(`select count(*) from public.households where id = '${id}'`).out === '1'

describe('members changing at the same moment', () => {
  it('leaving, removing and joining take the household’s lock first', () => {
    for (const name of ['leave_household', 'remove_member', 'join_household'])
      expect(psql(`select prosrc from pg_proc where proname = '${name}' and pronamespace = 'public'::regnamespace`).out, name).toContain('lock_household_members')
  })

  it('the owner and a manager leave at once: the member left becomes owner', async () => {
    const { id, owner, others: [manager] } = await household(['manager', 'member'])
    await Promise.all([owner.client.rpc('leave_household', { p_household_id: id }), manager.client.rpc('leave_household', { p_household_id: id })])
    expect(roles(id)).toBe('owner')
  })

  it('the last two leave at once: the household is deleted', async () => {
    const { id, owner, others: [member] } = await household(['member'])
    await Promise.all([member.client.rpc('leave_household', { p_household_id: id }), owner.client.rpc('leave_household', { p_household_id: id })])
    expect(exists(id)).toBe(false)
  })
})
