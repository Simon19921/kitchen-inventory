// M9: delete household data (owner only, with the household's name typed again).
// Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

let ann: TestUser // owner
let ben: TestUser // member
let olga: TestUser // other household
let home: string
let other: string

beforeAll(async () => {
  ;[ann, ben, olga] = await Promise.all([createTestUser('Ann'), createTestUser('Ben'), createTestUser('Olga')])
  home = (await createHousehold(ann, 'Maison A')).data.id
  const invite = await ann.client.rpc('create_invite')
  await ben.client.rpc('join_household', { p_code: invite.data.code })
  other = (await createHousehold(olga, 'Maison O')).data.id
  await ann.client.from('inventory_items').insert({ household_id: home, name: 'Milk', category: 'dairy', location: 'fridge' })
  await ben.client.from('shopping_list_items').insert({ household_id: home, name: 'Eggs' })
})

afterAll(async () => {
  await deleteTestUsers([ann, ben, olga].filter(Boolean))
})

describe('delete household data', () => {
  it('a member who is not the owner cannot, nor the owner with the wrong name', async () => {
    expect((await ben.client.rpc('delete_household', { p_confirm_name: 'Maison A' })).error?.message).toBe('not_owner')
    expect((await ann.client.rpc('delete_household', { p_confirm_name: 'Maison' })).error?.message).toBe('wrong_name')
    expect((await ann.client.rpc('delete_household', { p_confirm_name: '' })).error?.message).toBe('wrong_name')
    expect((await ann.client.from('households').select('id').eq('id', home)).data).toHaveLength(1)
  })

  it('the owner deletes the household and everything in it; other households are untouched', async () => {
    expect((await ann.client.rpc('delete_household', { p_confirm_name: '  maison a ' })).error).toBeNull()
    const admin = adminClient()
    for (const table of ['households', 'household_members', 'inventory_items', 'shopping_list_items', 'stores', 'recipe_sites']) {
      const column = table === 'households' ? 'id' : 'household_id'
      expect((await admin.from(table).select(column).eq(column, home)).data, table).toEqual([])
    }
    // Both stay signed in, with no household; they can start a new one later with an invitation.
    expect((await ben.client.from('household_members').select('user_id').eq('user_id', ben.id)).data).toEqual([])
    expect((await olga.client.from('households').select('id').eq('id', other)).data).toHaveLength(1)
  })
})
