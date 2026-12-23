// One package opened out of several, in one step (evening round 2026-12-23).
// Run: npm run test:rls (local Supabase stack).
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

let ann: TestUser
let rita: TestUser
let olga: TestUser
let home: string
let other: string

beforeAll(async () => {
  ;[ann, rita, olga] = await Promise.all(['Ann', 'Rita', 'Olga'].map((n) => createTestUser(n)))
  home = (await createHousehold(ann, 'Maison A')).data.id
  other = (await createHousehold(olga, 'Maison O')).data.id
  const invite = await ann.client.rpc('create_invite', { p_household_id: home })
  expect((await rita.client.rpc('join_household', { p_code: invite.data.code })).error).toBeNull()
  expect((await ann.client.rpc('set_member_role', { p_household_id: home, p_user_id: rita.id, p_role: 'recipes' })).error).toBeNull()
})

afterAll(() => deleteTestUsers([ann, rita, olga].filter(Boolean)))

const cans = async (quantity: number | null = 4) =>
  (await ann.client.from('inventory_items').insert({ household_id: home, name: 'Kidney beans', category: 'canned', quantity, unit: 'can', location: 'pantry', expires_on: '2028-06-01' }).select('id').single()).data!.id as string
const opened = { name: 'Kidney beans', canonical_name: null, category: 'canned', unit: 'can', location: 'fridge', expires_on: '2026-12-26', expiry_estimated: true, opened_on: '2026-12-23', added_at: '2026-11-02T17:00:00+00:00' }
const open = (who: TestUser, id: string, newId: string, rest: object = {}, one: object = {}) =>
  who.client.rpc('open_one', { p_item_id: id, p_new_id: newId, p_rest: rest, p_opened: { ...opened, ...one } })
const rows = async (...ids: string[]) =>
  (await ann.client.from('inventory_items').select('id, household_id, name, quantity, location, expires_on, opened_on, added_at, status, deleted_at').in('id', ids).order('quantity')).data!

describe('open_one', () => {
  it('takes one from the closed ones, which keep the rest, and gives both back', async () => {
    const [id, one] = [await cans(), randomUUID()]
    const r = await open(ann, id, one)
    expect(r.error).toBeNull()
    expect(r.data).toHaveLength(2)
    expect(await rows(id, one)).toMatchObject([
      { id: one, household_id: home, quantity: 1, location: 'fridge', expires_on: '2026-12-26', opened_on: '2026-12-23', added_at: opened.added_at },
      { id, quantity: 3, location: 'pantry', expires_on: '2028-06-01', opened_on: null },
    ])
  })

  it('the same id again takes nothing more, and saves what changed in the form since', async () => {
    const [id, one] = [await cans(), randomUUID()]
    await open(ann, id, one)
    expect((await open(ann, id, one, {}, { location: 'pantry' })).error).toBeNull()
    expect(await rows(id, one)).toMatchObject([{ id: one, quantity: 1, location: 'pantry' }, { id, quantity: 3 }])
    expect((await open(ann, id, one, { name: 'Black beans', quantity: 6 }, { name: 'Black beans' })).error).toBeNull()
    expect(await rows(id, one)).toMatchObject([{ name: 'Black beans', quantity: 1 }, { name: 'Black beans', quantity: 5 }])
  })

  it('a second try goes through when the closed one was partly used meanwhile', async () => {
    const [id, one] = [await cans(2), randomUUID()]
    await open(ann, id, one)
    await ann.client.from('inventory_items').update({ quantity: 0.5 }).eq('id', id)
    expect((await open(ann, id, one, {}, { location: 'pantry' })).error).toBeNull()
    expect(await rows(id, one)).toMatchObject([{ id, quantity: 0.5 }, { id: one, quantity: 1, location: 'pantry' }])
  })

  it('two tries at the same time take one', async () => {
    const [id, one] = [await cans(), randomUUID()]
    await Promise.all([1, 2, 3, 4].map(() => open(ann, id, one)))
    expect((await rows(id, one)).map((x) => x.quantity)).toEqual([1, 3])
  })

  it('refused as a whole: one or no amount left, a bad value, an id already used elsewhere', async () => {
    const theirs = (await olga.client.from('inventory_items').insert({ household_id: other, name: 'Theirs', location: 'fridge', quantity: 1 }).select('id').single()).data!.id
    for (const [quantity, newId, one, message] of [
      [1, randomUUID(), {}, 'not_several'],
      [null, randomUUID(), {}, 'not_several'],
      [4, randomUUID(), { location: 'garage' }, 'inventory_items_location_check'],
      [4, theirs, {}, 'duplicate key'],
    ] as const) {
      const id = await cans(quantity)
      expect((await open(ann, id, newId, {}, one)).error?.message).toContain(message)
      expect(await rows(id, newId)).toMatchObject([{ id, quantity }])
    }
    expect((await olga.client.from('inventory_items').select('name').eq('id', theirs).single()).data?.name).toBe('Theirs')
    expect((await open(ann, randomUUID(), randomUUID())).error?.message).toBe('item_gone')
  })

  it('only for people who may change this inventory', async () => {
    const [id, one] = [await cans(), randomUUID()]
    expect((await open(rita, id, one)).error).not.toBeNull()
    expect((await open(olga, id, one)).error?.message).toBe('item_gone')
    expect(await rows(id, one)).toMatchObject([{ id, quantity: 4 }])
  })

  it('saves nothing but the food’s own details', async () => {
    const [id, one] = [await cans(), randomUUID()]
    const more = { household_id: other, status: 'used_up', deleted_at: '2026-12-01T00:00:00Z', id: randomUUID(), location: 'freezer' }
    expect((await open(ann, id, one, more, { household_id: other, status: 'used_up', deleted_at: '2026-12-01T00:00:00Z', quantity: 50 })).error).toBeNull()
    expect(await rows(id, one)).toMatchObject([
      { id: one, household_id: home, quantity: 1, status: 'ok', deleted_at: null },
      { id, household_id: home, quantity: 3, status: 'ok', deleted_at: null, location: 'pantry' },
    ])
  })
})
