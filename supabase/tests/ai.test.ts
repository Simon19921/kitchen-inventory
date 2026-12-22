// M3: the per-household AI quota (database) and the two AI functions end to end, with the
// fake AI (AI_PROVIDER=fake in supabase/functions/.env, written by CI before `supabase start`).
// The function tests need the edge runtime; locally they are skipped if it is not running,
// in CI (CI=true) they must run.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, anonClient, createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

let alice: TestUser
let bob: TestUser
let eve: TestUser
let loner: TestUser
let householdId: string

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })

async function functionsUp(): Promise<boolean> {
  const res = await fetch(`${process.env.SUPABASE_URL}/functions/v1/parse-text-update`, { method: 'OPTIONS' }).catch(() => null)
  return res?.status === 204
}
const up = await functionsUp()
if (!up && process.env.CI) throw new Error('Edge functions are not running in CI')

beforeAll(async () => {
  ;[alice, bob, eve, loner] = await Promise.all([
    createTestUser('Alice'),
    createTestUser('Bob'),
    createTestUser('Eve'),
    createTestUser('Loner'),
  ])
  householdId = (await createHousehold(alice, 'Maison')).data.id
  const invite = await alice.client.rpc('create_invite')
  await bob.client.rpc('join_household', { p_code: invite.data.code })
  await createHousehold(eve, 'Eve home')
})

afterAll(async () => {
  await deleteTestUsers([alice, bob, eve, loner].filter(Boolean))
})

describe('AI quota (database)', () => {
  it('counts requests per household and day, shared by its members', async () => {
    expect((await alice.client.rpc('use_ai_quota', { p_kind: 'photo' })).data).toBe(1)
    expect((await bob.client.rpc('use_ai_quota', { p_kind: 'photo' })).data).toBe(2)
    expect((await bob.client.rpc('use_ai_quota', { p_kind: 'text' })).data).toBe(1)
    const rows = await alice.client.from('ai_usage').select('day, kind, count').order('kind')
    expect(rows.data).toEqual([
      { day: today(), kind: 'photo', count: 2 },
      { day: today(), kind: 'text', count: 1 },
    ])
  })

  it('another household has its own count and cannot see ours', async () => {
    expect((await eve.client.rpc('use_ai_quota', { p_kind: 'photo' })).data).toBe(1)
    const seen = await eve.client.from('ai_usage').select('household_id, count')
    expect(seen.data?.every((r) => r.household_id !== householdId)).toBe(true)
  })

  it('a new household is not a new day of requests: the person’s own count stays (at most twice a household’s share)', async () => {
    const zoe = await createTestUser('Zoe')
    try {
      const use = (p_household_id: string, n = 4) => zoe.client.rpc('use_ai_quota', { p_kind: 'photo', p_amount: n, p_household_id })
      const first = (await createHousehold(zoe, 'One')).data.id
      expect((await use(first)).data).toBe(4)
      expect((await use(first)).data).toBe(8)
      // From a second one: its own count until half of the person's passes it.
      const { data: second, error } = await createHousehold(zoe, 'Two')
      expect(error).toBeNull()
      expect((await use(second.id)).data).toBe(6) // 12 in all, 4 here
      expect((await zoe.client.rpc('delete_household', { p_household_id: second.id, p_confirm_name: 'Two' })).error).toBeNull()
      const { data: third } = await createHousehold(zoe, 'Three')
      expect((await use(third.id)).data).toBe(8) // 16 in all
      await adminClient().rpc('refund_ai_quota', { p_user_id: zoe.id, p_kind: 'photo', p_amount: 4, p_household_id: third.id })
      expect((await use(third.id, 2)).data).toBe(7) // 14 in all
    } finally {
      await deleteTestUsers([zoe])
    }
  })

  it('counts several photos at once (1 to 4), and the server gives them back the same way', async () => {
    expect((await eve.client.rpc('use_ai_quota', { p_kind: 'photo', p_amount: 3 })).data).toBe(4)
    expect((await eve.client.rpc('use_ai_quota', { p_kind: 'photo', p_amount: 0 })).error?.message).toBe('invalid_amount')
    expect((await eve.client.rpc('use_ai_quota', { p_kind: 'photo', p_amount: 5 })).error?.message).toBe('invalid_amount')
    expect((await eve.client.rpc('use_ai_quota', { p_kind: 'photo', p_amount: -2 })).error?.message).toBe('invalid_amount')
    expect((await adminClient().rpc('refund_ai_quota', { p_user_id: eve.id, p_kind: 'photo', p_amount: 2 })).error).toBeNull()
    expect((await eve.client.from('ai_usage').select('count').eq('kind', 'photo').single()).data?.count).toBe(2)
    expect((await adminClient().rpc('refund_ai_quota', { p_user_id: eve.id, p_kind: 'photo', p_amount: 9 })).error?.message).toBe('invalid_amount')
  })

  it('members cannot reset or forge the count', async () => {
    const reset = await alice.client.from('ai_usage').update({ count: 0 }).eq('household_id', householdId)
    expect(reset.error?.code).toBe('42501')
    const forged = await eve.client.from('ai_usage').insert({ household_id: householdId, day: today(), kind: 'text', count: 999 })
    expect(forged.error?.code).toBe('42501')
    const del = await alice.client.from('ai_usage').delete().eq('household_id', householdId)
    expect(del.error?.code).toBe('42501')
  })

  it('refuses unknown kinds, people without a household, and signed-out visitors', async () => {
    expect((await alice.client.rpc('use_ai_quota', { p_kind: 'recipes' })).error?.message).toBe('invalid_kind')
    expect((await loner.client.rpc('use_ai_quota', { p_kind: 'text' })).error?.message).toBe('not_in_household')
    expect((await anonClient().rpc('use_ai_quota', { p_kind: 'text' })).error).not.toBeNull()
    expect((await anonClient().from('ai_usage').select('*')).error?.code).toBe('42501')
  })
})

describe('AI quota refund (failed AI requests)', () => {
  const photoCount = async () =>
    (await alice.client.from('ai_usage').select('count').eq('kind', 'photo').eq('day', today()).single()).data?.count

  it('only the server can give a request back, and never below zero', async () => {
    const before = await photoCount()
    const byMember = await alice.client.rpc('refund_ai_quota', { p_user_id: alice.id, p_kind: 'photo' })
    expect(byMember.error?.code).toBe('42501')
    expect((await anonClient().rpc('refund_ai_quota', { p_user_id: alice.id, p_kind: 'photo' })).error).not.toBeNull()
    expect(await photoCount()).toBe(before)

    expect((await adminClient().rpc('refund_ai_quota', { p_user_id: bob.id, p_kind: 'photo' })).error).toBeNull()
    expect(await photoCount()).toBe(before - 1)
    for (let i = 0; i < before + 2; i++) await adminClient().rpc('refund_ai_quota', { p_user_id: bob.id, p_kind: 'photo' })
    expect(await photoCount()).toBe(0)
  })
})

describe.skipIf(!up)('AI functions (edge runtime, fake AI)', () => {
  it('refuses calls without a signed-in user', async () => {
    const { error } = await anonClient().functions.invoke('parse-text-update', { body: { text: 'add milk', language: 'en' } })
    expect((error as { context?: Response })?.context?.status).toBe(401)
  })

  it('turns a sentence into changes matched against the household inventory, and counts it', async () => {
    const milk = await alice.client
      .from('inventory_items')
      .insert({ household_id: householdId, name: 'Milk 2%', canonical_name: 'milk', category: 'dairy', location: 'fridge' })
      .select('id')
      .single()
    const before = (await alice.client.from('ai_usage').select('count').eq('kind', 'text').single()).data!.count
    const { data, error } = await bob.client.functions.invoke('parse-text-update', {
      body: { text: 'move the milk to the freezer', language: 'en' },
    })
    expect(error).toBeNull()
    expect(data.model).toBe('fake')
    expect(data.changes).toEqual([expect.objectContaining({ action: 'move', itemId: milk.data!.id, location: 'freezer' })])
    expect(data.used).toBe(before + 1)
  })

  it('never matches items of another household', async () => {
    const { data } = await eve.client.functions.invoke('parse-text-update', { body: { text: 'we finished the milk', language: 'en' } })
    expect(data.changes).toEqual([expect.objectContaining({ action: 'remove', itemId: null, unmatched: true })])
  })

  it('analyzes photos and proposes an update for food already in the same place', async () => {
    const photo = Buffer.from('fake jpeg bytes '.repeat(20)).toString('base64')
    const { data, error } = await alice.client.functions.invoke('analyze-photo', {
      body: { photos: [{ data: photo, location: 'fridge' }], language: 'fr-CA' },
    })
    expect(error).toBeNull()
    expect(data.items[0]).toMatchObject({ name: 'Lait 2 %', location: 'fridge' })
    expect(data.items[1].question).toBe('Qu’y a-t-il dans le contenant bleu?')
  })

  it('translates saved names into the household’s language read on the server, counted as a typed change', async () => {
    expect((await alice.client.from('households').update({ language: 'fr-CA' }).eq('id', householdId)).error).toBeNull()
    const before = (await alice.client.from('ai_usage').select('count').eq('kind', 'text').single()).data!.count
    const { data, error } = await bob.client.functions.invoke('translate-names', { body: { names: ['Milk 2%', 'Lait', 'Bread'] } })
    expect(error).toBeNull()
    expect(data).toMatchObject({ language: 'fr-CA', names: [{ i: 0, name: 'Lait 2 %' }, { i: 2, name: 'Pain' }], used: before + 1 })
    // Someone outside any household gets nothing.
    const outsider = await loner.client.functions.invoke('translate-names', { body: { names: ['Milk'] } })
    expect((outsider.error as { context?: Response }).context!.status).toBe(403)
  })

  it('stops a household at its daily limit', async () => {
    const admin = adminClient()
    await admin.from('ai_usage').upsert({ household_id: householdId, day: today(), kind: 'text', count: 1000 })
    const { error } = await alice.client.functions.invoke('parse-text-update', { body: { text: 'add milk', language: 'en' } })
    const res = (error as { context?: Response }).context!
    expect(res.status).toBe(429)
    expect(await res.json()).toMatchObject({ error: 'household_limit' })
  })
})
