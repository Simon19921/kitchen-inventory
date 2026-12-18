// M2: inventory security, real-time sync, leave household / remove member.
// Runs against the local Supabase stack through the real API, exactly as the app does.
// Run: npm run test:rls
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, anonClient, createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

type Item = { id: string; household_id: string; name: string; location: string; deleted_at: string | null }

let alice: TestUser // owner
let bob: TestUser // member
let carol: TestUser // member, removed later
let eve: TestUser // outsider with her own household
let householdId: string
let eveHouseholdId: string
let itemId: string
const channels: RealtimeChannel[] = []

async function joinWithInvite(owner: TestUser, member: TestUser) {
  const invite = await owner.client.rpc('create_invite')
  const joined = await member.client.rpc('join_household', { p_code: invite.data.code })
  if (joined.error) throw joined.error
}

/** Subscribes to inventory changes and resolves once the server has confirmed the subscription. */
async function listen(user: TestUser, filter?: string) {
  const events: RealtimePostgresChangesPayload<Item>[] = []
  await user.client.realtime.setAuth()
  const channel = user.client.channel(`test-${crypto.randomUUID()}`)
  channel.on<Item>(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'inventory_items', ...(filter ? { filter } : {}) },
    (payload) => events.push(payload),
  )
  // Ready once the server confirms the database subscription, not just the channel.
  const ready = new Promise<void>((resolve) => {
    channel.on('system', {}, (msg: { extension?: string; status?: string }) => {
      if (msg.extension === 'postgres_changes' && msg.status === 'ok') resolve()
    })
  })
  // Early CHANNEL_ERRORs are retried by the client (Realtime may still be starting after
  // `db reset`); only give up after 15 s.
  channel.subscribe()
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    ready,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Realtime subscription not ready within 15 s')), 15_000)
    }),
  ]).finally(() => clearTimeout(timer))
  channels.push(channel)
  return events
}

async function waitFor<T>(check: () => T | undefined, timeoutMs: number): Promise<{ value: T; ms: number }> {
  const start = Date.now()
  for (;;) {
    const value = check()
    if (value !== undefined) return { value, ms: Date.now() - start }
    if (Date.now() - start > timeoutMs) throw new Error(`not received within ${timeoutMs} ms`)
    await new Promise((r) => setTimeout(r, 20))
  }
}

/** Realtime restarts with `db reset`; wait until it answers before subscribing. */
async function realtimeReady() {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    const res = await fetch(`${process.env.SUPABASE_URL}/realtime/v1/api/ping`).catch(() => undefined)
    if (res?.ok) return
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('Realtime is not reachable')
}

beforeAll(async () => {
  await realtimeReady()
  ;[alice, bob, carol, eve] = await Promise.all([
    createTestUser('Alice'),
    createTestUser('Bob'),
    createTestUser('Carol'),
    createTestUser('Eve'),
  ])
  const created = await createHousehold(alice, 'Maison')
  householdId = created.data.id
  await joinWithInvite(alice, bob)
  await joinWithInvite(alice, carol)
  eveHouseholdId = (await createHousehold(eve, 'Eve home')).data.id
})

afterAll(async () => {
  await Promise.all(channels.map((c) => c.unsubscribe()))
  await deleteTestUsers([alice, bob, carol, eve].filter(Boolean))
})

describe('inventory items', () => {
  it('a member adds an item; the server stamps who and when', async () => {
    const { data, error } = await alice.client
      .from('inventory_items')
      .insert({ household_id: householdId, name: 'Milk 2%', category: 'dairy', quantity: 1, unit: 'L', location: 'fridge', expires_on: '2026-12-20' })
      .select()
      .single()
    expect(error).toBeNull()
    expect(data).toMatchObject({ name: 'Milk 2%', status: 'ok', confirmed: true, created_by: alice.id, updated_by: alice.id, deleted_at: null })
    itemId = data.id
  })

  it('another member sees it, edits it and moves it to the freezer', async () => {
    const list = await bob.client.from('inventory_items').select('id, name')
    expect(list.data).toEqual([{ id: itemId, name: 'Milk 2%' }])

    const { data, error } = await bob.client
      .from('inventory_items')
      .update({ location: 'freezer', quantity: 0.5 })
      .eq('id', itemId)
      .select('location, quantity, updated_by')
      .single()
    expect(error).toBeNull()
    expect(data).toEqual({ location: 'freezer', quantity: 0.5, updated_by: bob.id })
  })

  it('invalid values are refused by the database', async () => {
    const base = { household_id: householdId, name: 'x', location: 'fridge' }
    for (const bad of [{ location: 'garage' }, { category: 'candy' }, { name: '   ' }, { quantity: -1 }, { status: 'gone' }]) {
      const { error } = await alice.client.from('inventory_items').insert({ ...base, ...bad })
      expect(error?.code, JSON.stringify(bad)).toBe('23514')
    }
  })

  it('an item cannot be moved to another household or have its author changed', async () => {
    const moved = await alice.client.from('inventory_items').update({ household_id: eveHouseholdId }).eq('id', itemId)
    expect(moved.error?.code).toBe('42501')
    const forged = await alice.client.from('inventory_items').update({ created_by: eve.id }).eq('id', itemId)
    expect(forged.error?.code).toBe('42501')
  })

  it('members cannot hard-delete; removing is a soft delete', async () => {
    const hard = await alice.client.from('inventory_items').delete().eq('id', itemId)
    expect(hard.error?.code).toBe('42501')
  })
})

describe('an outsider cannot read or change the inventory', () => {
  it('Eve sees no items of the household, even by id', async () => {
    const all = await eve.client.from('inventory_items').select('id')
    expect(all.data).toEqual([])
    const byId = await eve.client.from('inventory_items').select('id').eq('id', itemId)
    expect(byId.data).toEqual([])
  })

  it('Eve cannot add an item to the household', async () => {
    const { error } = await eve.client.from('inventory_items').insert({ household_id: householdId, name: 'Spy', location: 'fridge' })
    expect(error?.code).toBe('42501')
  })

  it('Eve cannot change or remove an item of the household', async () => {
    const { data } = await eve.client.from('inventory_items').update({ name: 'Hacked', deleted_at: new Date().toISOString() }).eq('id', itemId).select()
    expect(data).toEqual([])
    const check = await alice.client.from('inventory_items').select('name, deleted_at').eq('id', itemId).single()
    expect(check.data).toEqual({ name: 'Milk 2%', deleted_at: null })
  })

  it('Eve cannot move her own item into the household', async () => {
    const own = await eve.client.from('inventory_items').insert({ household_id: eveHouseholdId, name: 'Eve jam', location: 'pantry' }).select('id').single()
    expect(own.error).toBeNull()
    const moved = await eve.client.from('inventory_items').update({ household_id: householdId }).eq('id', own.data!.id)
    expect(moved.error?.code).toBe('42501')
  })

  it('signed-out visitors cannot read items', async () => {
    const { error } = await anonClient().from('inventory_items').select('*')
    expect(error?.code).toBe('42501')
  })
})

describe('clearing one place (big cleanup) and undo', () => {
  it('a member empties one place of the household only; undo puts the items back', async () => {
    const added = await alice.client
      .from('inventory_items')
      .insert([
        { household_id: householdId, name: 'Rice', location: 'pantry' },
        { household_id: householdId, name: 'Flour', location: 'pantry' },
        { household_id: householdId, name: 'Jam', location: 'fridge' },
      ])
      .select('id, name')
    expect(added.error).toBeNull()

    // Same query as the app: one UPDATE, scoped to the household, the place and live items.
    const cleared = await bob.client
      .from('inventory_items')
      .update({ deleted_at: new Date().toISOString() })
      .eq('household_id', householdId)
      .eq('location', 'pantry')
      .is('deleted_at', null)
      .select('id')
    expect(cleared.error).toBeNull()
    const ids = cleared.data!.map((r) => r.id)
    const pantry = added.data!.filter((r) => r.name !== 'Jam').map((r) => r.id)
    expect(ids.sort()).toEqual(pantry.sort())

    const live = await alice.client.from('inventory_items').select('name').eq('household_id', householdId).is('deleted_at', null)
    expect(live.data!.map((r) => r.name)).toContain('Jam')
    expect(live.data!.map((r) => r.name)).not.toContain('Rice')
    // Eve's own pantry is untouched.
    const evePantry = await eve.client.from('inventory_items').select('name, deleted_at').eq('household_id', eveHouseholdId)
    expect(evePantry.data!.every((r) => r.deleted_at === null)).toBe(true)

    const restored = await bob.client.from('inventory_items').update({ deleted_at: null }).in('id', ids).select('name, deleted_at')
    expect(restored.error).toBeNull()
    expect(restored.data!.map((r) => r.name).sort()).toEqual(['Flour', 'Rice'])
  })

  it('an outsider cannot clear or restore the household\'s items', async () => {
    const own = await alice.client.from('inventory_items').insert({ household_id: householdId, name: 'Oats', location: 'pantry' }).select('id').single()
    const tried = await eve.client
      .from('inventory_items')
      .update({ deleted_at: new Date().toISOString() })
      .eq('household_id', householdId)
      .eq('location', 'pantry')
      .select('id')
    expect(tried.data).toEqual([])
    const check = await alice.client.from('inventory_items').select('deleted_at').eq('id', own.data!.id).single()
    expect(check.data!.deleted_at).toBeNull()

    await alice.client.from('inventory_items').update({ deleted_at: new Date().toISOString() }).eq('id', own.data!.id)
    const undo = await eve.client.from('inventory_items').update({ deleted_at: null }).eq('id', own.data!.id).select('id')
    expect(undo.data).toEqual([])
  })
})

describe('real-time sync', () => {
  it('a change by one member reaches another within 2 seconds, and never reaches an outsider', async () => {
    const bobEvents = await listen(bob, `household_id=eq.${householdId}`)
    const eveEvents = await listen(eve) // unfiltered: RLS alone must hide other households

    // Warm-up: right after `supabase start` or `db reset` the first event can take several
    // seconds while Realtime connects to the database. The 2-second target is for normal use.
    const probe = await alice.client
      .from('inventory_items')
      .insert({ household_id: householdId, name: 'Warm-up', location: 'pantry' })
      .select('id')
      .single()
    await waitFor(() => bobEvents.find((e) => e.eventType === 'INSERT' && e.new.id === probe.data!.id), 15_000)

    const added = await alice.client
      .from('inventory_items')
      .insert({ household_id: householdId, name: 'Eggs', category: 'eggs', quantity: 12, location: 'fridge' })
      .select('id')
      .single()
    const insert = await waitFor(() => bobEvents.find((e) => e.eventType === 'INSERT' && e.new.id === added.data!.id), 2000)
    expect(insert.ms).toBeLessThan(2000)

    await alice.client.from('inventory_items').update({ deleted_at: new Date().toISOString() }).eq('id', added.data!.id)
    const removed = await waitFor(
      () => bobEvents.find((e) => e.eventType === 'UPDATE' && e.new.id === added.data!.id && e.new.deleted_at !== null),
      2000,
    )
    expect(removed.ms).toBeLessThan(2000)

    // Give the outsider's subscription the same time to (wrongly) receive anything.
    await new Promise((r) => setTimeout(r, 1500))
    expect(eveEvents.filter((e) => (e.new as Item).household_id === householdId)).toEqual([])
  })
})

describe('preferences', () => {
  it('a user sets metric or imperial units, nothing else', async () => {
    const ok = await alice.client.from('profiles').update({ units: 'imperial' }).eq('id', alice.id).select('units').single()
    expect(ok.data).toEqual({ units: 'imperial' })
    const bad = await alice.client.from('profiles').update({ units: 'cubits' }).eq('id', alice.id)
    expect(bad.error?.code).toBe('23514')
  })
})

describe('remove member and leave household', () => {
  it('only the owner can remove a member', async () => {
    const { error } = await bob.client.rpc('remove_member', { p_user_id: carol.id })
    expect(error?.message).toBe('not_owner')
  })

  it('the owner cannot remove themself or a non-member', async () => {
    expect((await alice.client.rpc('remove_member', { p_user_id: alice.id })).error?.message).toBe('cannot_remove_self')
    expect((await alice.client.rpc('remove_member', { p_user_id: eve.id })).error?.message).toBe('not_a_member')
  })

  it('a removed member loses access to the household and its items', async () => {
    const { error } = await alice.client.rpc('remove_member', { p_user_id: carol.id })
    expect(error).toBeNull()
    expect((await carol.client.from('households').select('id')).data).toEqual([])
    expect((await carol.client.from('inventory_items').select('id')).data).toEqual([])
    const members = await alice.client.from('household_members').select('user_id')
    expect(members.data?.map((m) => m.user_id).sort()).toEqual([alice.id, bob.id].sort())
  })

  it('when the owner leaves, the remaining member becomes owner and keeps the items', async () => {
    const { error } = await alice.client.rpc('leave_household')
    expect(error).toBeNull()
    expect((await alice.client.from('inventory_items').select('id')).data).toEqual([])
    const members = await bob.client.from('household_members').select('user_id, role')
    expect(members.data).toEqual([{ user_id: bob.id, role: 'owner' }])
    expect((await bob.client.from('inventory_items').select('id').eq('id', itemId)).data).toHaveLength(1)
  })

  it('the last member leaving deletes the household and its items', async () => {
    expect((await bob.client.rpc('leave_household')).error).toBeNull()
    const admin = adminClient()
    expect((await admin.from('households').select('id').eq('id', householdId)).data).toEqual([])
    expect((await admin.from('inventory_items').select('id').eq('household_id', householdId)).data).toEqual([])
  })

  it('someone without a household cannot leave one', async () => {
    expect((await bob.client.rpc('leave_household')).error?.message).toBe('not_in_household')
  })

  it('a former member can start or join another household afterwards', async () => {
    const { error } = await createHousehold(alice, 'Nouveau départ')
    expect(error).toBeNull()
  })

  it('signed-out visitors cannot call these functions', async () => {
    expect((await anonClient().rpc('leave_household')).error).not.toBeNull()
    expect((await anonClient().rpc('remove_member', { p_user_id: bob.id })).error).not.toBeNull()
  })
})
