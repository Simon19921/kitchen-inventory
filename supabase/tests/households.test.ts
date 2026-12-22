// M10: one person in several households. Each household stays separate; requests say which
// household they are for, and the database checks the person is a member of it.
// Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, createGuest, createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

let ann: TestUser // owner of A, member of B
let bea: TestUser // owner of B
let cal: TestUser // only in B
let nora: TestUser // in no household
let a: string
let b: string

beforeAll(async () => {
  ;[ann, bea, cal, nora] = await Promise.all([createTestUser('Ann'), createTestUser('Bea'), createTestUser('Cal'), createTestUser('Nora')])
  a = (await createHousehold(ann, 'Maison A')).data.id
  b = (await createHousehold(bea, 'Chalet B')).data.id
  const invite = await bea.client.rpc('create_invite')
  await cal.client.rpc('join_household', { p_code: invite.data.code })
  // A manager: changes the household's settings (member rights, 2026-12-18).
  await bea.client.rpc('set_member_role', { p_household_id: b, p_user_id: cal.id, p_role: 'manager' })
  await ann.client.from('inventory_items').insert({ household_id: a, name: 'Milk A', category: 'dairy', location: 'fridge' })
  await bea.client.from('inventory_items').insert({ household_id: b, name: 'Bread B', category: 'bakery', location: 'pantry' })
})

afterAll(async () => {
  await deleteTestUsers([ann, bea, cal, nora].filter(Boolean))
})

describe('one person in several households', () => {
  it('joins a second household with an invite, and keeps the first', async () => {
    const invite = await bea.client.rpc('create_invite')
    const { data, error } = await ann.client.rpc('join_household', { p_code: invite.data.code })
    expect(error).toBeNull()
    expect(data.id).toBe(b)
    const mine = await ann.client.from('household_members').select('household_id, role').eq('user_id', ann.id).order('joined_at')
    expect(mine.data).toEqual([
      { household_id: a, role: 'owner' },
      { household_id: b, role: 'member' },
    ])
  })

  it('an invite to a household one is already in is refused, and stays usable', async () => {
    const invite = await bea.client.rpc('create_invite')
    expect((await ann.client.rpc('join_household', { p_code: invite.data.code })).error?.message).toBe('already_member')
    const row = await adminClient().from('invite_codes').select('used').eq('code', invite.data.code).single()
    expect(row.data?.used).toBe(false)
  })

  it('sees each household’s food, and only those; a member of B alone still can’t see A', async () => {
    const names = (await ann.client.from('inventory_items').select('name').order('name')).data?.map((r) => r.name)
    expect(names).toEqual(['Bread B', 'Milk A'])
    const cals = (await cal.client.from('inventory_items').select('name')).data?.map((r) => r.name)
    expect(cals).toEqual(['Bread B'])
    expect((await cal.client.from('households').select('id').eq('id', a)).data).toEqual([])
    expect((await cal.client.from('inventory_items').insert({ household_id: a, name: 'Sneaky', category: 'other', location: 'pantry' })).error).not.toBeNull()
  })

  it('functions need to know which household when there are several', async () => {
    expect((await ann.client.rpc('create_invite')).error?.message).toBe('choose_household')
    expect((await ann.client.rpc('use_ai_quota', { p_kind: 'photo', p_amount: 1 })).error?.message).toBe('choose_household')
    const forA = await ann.client.rpc('create_invite', { p_household_id: a })
    expect(forA.error).toBeNull()
    expect(forA.data.household_id).toBe(a)
    // A household one isn't in is refused, even when named.
    const other = (await createHousehold(nora, 'Other')).data.id
    expect((await ann.client.rpc('create_invite', { p_household_id: other })).error?.message).toBe('not_in_household')
    expect((await ann.client.rpc('use_ai_quota', { p_kind: 'photo', p_amount: 1, p_household_id: other })).error?.message).toBe('not_in_household')
    await nora.client.rpc('leave_household')
  })

  it('AI limits count for the household the request is for, and refunds go back there', async () => {
    expect((await ann.client.rpc('use_ai_quota', { p_kind: 'recipe', p_amount: 1, p_household_id: b })).data).toBe(1)
    expect((await cal.client.rpc('use_ai_quota', { p_kind: 'recipe', p_amount: 1 })).data).toBe(2)
    expect((await ann.client.rpc('use_ai_quota', { p_kind: 'recipe', p_amount: 1, p_household_id: a })).data).toBe(1)
    expect((await adminClient().rpc('refund_ai_quota', { p_user_id: ann.id, p_kind: 'recipe', p_amount: 1, p_household_id: b })).error).toBeNull()
    expect((await cal.client.rpc('use_ai_quota', { p_kind: 'recipe', p_amount: 1 })).data).toBe(2)
    expect((await ann.client.rpc('use_web_search', { p_household_limit: 5, p_project_limit: 100, p_household_id: a })).data).toBe(true)
    expect((await adminClient().rpc('refund_web_search', { p_user_id: ann.id, p_household_id: a })).error).toBeNull()
  })

  it('a member can start another household without a code; someone with none needs one', async () => {
    const extra = await ann.client.rpc('create_household', { p_name: 'Cottage', p_code: '' })
    expect(extra.error).toBeNull()
    expect((await nora.client.rpc('create_household', { p_name: 'Mine', p_code: '' })).error?.message).toBe('invalid_invite')
    await ann.client.rpc('leave_household', { p_household_id: extra.data.id })
  })

  it('at most 5 households per person', async () => {
    const made: string[] = []
    for (let n = 0; n < 3; n++) made.push((await ann.client.rpc('create_household', { p_name: `Extra ${n}`, p_code: '' })).data.id)
    const sixth = await ann.client.rpc('create_household', { p_name: 'Too many', p_code: '' })
    expect(sixth.error?.message).toBe('too_many_households')
    // The refused household was not left behind.
    expect((await adminClient().from('households').select('id').eq('name', 'Too many')).data).toEqual([])
    const invite = await bea.client.rpc('create_invite', {})
    expect(invite.error).toBeNull()
    for (const id of made) await ann.client.rpc('leave_household', { p_household_id: id })
  })

  it('morning alerts name the household of each item', async () => {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
    await ann.client.from('inventory_items').update({ expires_on: tomorrow }).eq('household_id', a)
    await bea.client.from('inventory_items').update({ expires_on: tomorrow }).eq('household_id', b)
    const admin = adminClient()
    const sub = await ann.client.rpc('save_push_subscription', { p_endpoint: `https://fcm.googleapis.com/fcm/send/${ann.id}`, p_p256dh: 'p'.repeat(64), p_auth: 'a'.repeat(16) })
    expect(sub.error).toBeNull()
    const { data, error } = await admin.rpc('due_expiry_alerts', { p_user: ann.id })
    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    const items = (data as { items: { name: string; household: string }[] }[])[0].items
    expect(items.map((i) => `${i.name} @ ${i.household}`).sort()).toEqual(['Bread B @ Chalet B', 'Milk A @ Maison A'])
  })

  it('leaving one household keeps the other; the owner of two deletes the one named', async () => {
    expect((await ann.client.rpc('leave_household', { p_household_id: b })).error).toBeNull()
    expect((await bea.client.from('household_members').select('user_id').eq('household_id', b)).data).toHaveLength(2)
    const second = (await ann.client.rpc('create_household', { p_name: 'Second', p_code: '' })).data.id
    // Owner of two: deleting without saying which is refused.
    expect((await ann.client.rpc('delete_household', { p_confirm_name: 'Second' })).error?.message).toBe('not_owner')
    expect((await ann.client.rpc('delete_household', { p_confirm_name: 'Maison A', p_household_id: second })).error?.message).toBe('wrong_name')
    expect((await ann.client.rpc('delete_household', { p_confirm_name: 'Second', p_household_id: second })).error).toBeNull()
    expect((await ann.client.from('households').select('id')).data).toEqual([{ id: a }])
  })

  it('nobody removes B’s owner, and nobody removes people from B through A', async () => {
    // Cal manages B but can never remove its owner.
    expect((await cal.client.rpc('remove_member', { p_user_id: bea.id, p_household_id: b })).error?.message).toBe('not_allowed')
    expect((await ann.client.rpc('remove_member', { p_user_id: cal.id, p_household_id: b })).error?.message).toBe('not_owner')
    expect((await ann.client.rpc('remove_member', { p_user_id: cal.id, p_household_id: a })).error?.message).toBe('not_a_member')
  })
})

describe('the household’s language (for the food names the AI writes)', () => {
  it('starts in its creator’s language; members change it; others can’t; only en or fr-CA', async () => {
    // Test users are made in French (the profile default); a guest picks English.
    const guest = await createGuest('en')
    try {
      const own = await createHousehold(guest, 'English home')
      expect(own.error).toBeNull()
      expect(own.data.language).toBe('en')
      const fr = await ann.client.from('households').select('language').eq('id', a).single()
      expect(fr.data!.language).toBe('fr-CA')

      const set = await cal.client.from('households').update({ language: 'en' }).eq('id', b).select('language').single()
      expect(set.error).toBeNull()
      expect(set.data!.language).toBe('en')

      // Nora is in no household: the update reaches no row.
      const other = await nora.client.from('households').update({ language: 'en' }).eq('id', a).select('id')
      expect(other.data).toEqual([])
      expect((await ann.client.from('households').select('language').eq('id', a).single()).data!.language).toBe('fr-CA')

      const bad = await cal.client.from('households').update({ language: 'es' }).eq('id', b)
      expect(bad.error).not.toBeNull()
    } finally {
      await deleteTestUsers([guest])
    }
  })
})
