// Used up or thrown out, counted per month; regulars (owner ideas, 2026-12-18).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

let owner: TestUser
let reader: TestUser
let outsider: TestUser
let home: string

beforeAll(async () => {
  ;[owner, reader, outsider] = await Promise.all(['Uma', 'Ray', 'Oz'].map((n) => createTestUser(n)))
  home = (await createHousehold(owner, 'Outcomes home')).data.id
  const invite = await owner.client.rpc('create_invite', { p_household_id: home })
  await reader.client.rpc('join_household', { p_code: invite.data.code })
  await owner.client.rpc('set_member_role', { p_household_id: home, p_user_id: reader.id, p_role: 'recipes' })
  await createHousehold(outsider, 'Elsewhere')
})

afterAll(async () => {
  await deleteTestUsers([owner, reader, outsider])
})

const addItem = async (name: string) =>
  (await owner.client.from('inventory_items').insert({ household_id: home, name, location: 'fridge' }).select('id').single()).data!.id as string
const removeAs = (id: string, removed_as: string | null) =>
  owner.client.from('inventory_items').update({ deleted_at: new Date().toISOString(), removed_as }).eq('id', id)
const counts = async (user = owner) => {
  const { data } = await user.client.from('food_outcomes').select('used, thrown').eq('household_id', home)
  return data?.[0] ?? null
}

describe('used up or thrown out', () => {
  it('counts each removal with a reason in this month; a removal without one is not counted', async () => {
    const milk = await addItem('Milk')
    const lettuce = await addItem('Lettuce')
    const eggs = await addItem('Eggs')
    const cheese = await addItem('Cheese')
    expect((await removeAs(milk, 'used')).error).toBeNull()
    expect((await removeAs(eggs, 'used')).error).toBeNull()
    expect((await removeAs(lettuce, 'thrown')).error).toBeNull()
    expect((await removeAs(cheese, null)).error).toBeNull()
    expect(await counts()).toEqual({ used: 2, thrown: 1 })
    const month = await owner.client.from('food_outcomes').select('month').eq('household_id', home).single()
    expect(month.data!.month).toMatch(/^\d{4}-\d{2}-01$/)

    // Undo puts it back and takes it off the count; the reason is cleared.
    expect((await owner.client.from('inventory_items').update({ deleted_at: null }).eq('id', lettuce)).error).toBeNull()
    expect(await counts()).toEqual({ used: 2, thrown: 0 })
    const back = await owner.client.from('inventory_items').select('removed_as').eq('id', lettuce).single()
    expect(back.data!.removed_as).toBeNull()

    // A reason given afterwards, or to a current item, changes nothing.
    await owner.client.from('inventory_items').update({ removed_as: 'thrown' }).eq('id', cheese)
    await owner.client.from('inventory_items').update({ removed_as: 'thrown' }).eq('id', lettuce)
    expect(await counts()).toEqual({ used: 2, thrown: 0 })
    expect((await owner.client.from('inventory_items').select('removed_as').eq('id', lettuce).single()).data!.removed_as).toBeNull()
    expect((await removeAs(lettuce, 'spoiled')).error?.code).toBe('23514')
  })

  it('every member reads the count; nobody writes it; outsiders see nothing', async () => {
    expect(await counts(reader)).toEqual({ used: 2, thrown: 0 })
    expect(await counts(outsider)).toBeNull()
    // The removed food itself, read for the money saved estimate: members only.
    const gone = (u: TestUser) => u.client.from('inventory_items').select('name').eq('household_id', home).not('removed_as', 'is', null)
    expect((await gone(reader)).data).toHaveLength(2)
    expect((await gone(outsider)).data).toEqual([])
    const write = await owner.client.from('food_outcomes').update({ thrown: 0 }).eq('household_id', home)
    expect(write.error?.code).toBe('42501')
    const insert = await outsider.client.from('food_outcomes').insert({ household_id: home, month: '2026-12-01' })
    expect(insert.error?.code).toBe('42501')
  })

  it('a mistake between used up and thrown out is corrected while the item is kept (2026-12-31)', async () => {
    const before = (await counts())!
    const bread = await addItem('Bread')
    await removeAs(bread, 'used')
    const change = (u: TestUser, removed_as: string | null) =>
      u.client.from('inventory_items').update({ removed_as }).eq('id', bread).not('deleted_at', 'is', null).select('removed_as')
    expect((await change(owner, 'thrown')).data).toEqual([{ removed_as: 'thrown' }])
    expect(await counts()).toEqual({ used: before.used, thrown: before.thrown + 1 })
    // The same again counts nothing twice; back to used up moves it back.
    await change(owner, 'thrown')
    expect(await counts()).toEqual({ used: before.used, thrown: before.thrown + 1 })
    await change(owner, 'used')
    expect(await counts()).toEqual({ used: before.used + 1, thrown: before.thrown })
    // The reason can't be taken away, and nobody without the right to change the inventory changes it.
    await change(owner, null)
    expect((await owner.client.from('inventory_items').select('removed_as').eq('id', bread).single()).data!.removed_as).toBe('used')
    expect((await change(reader, 'thrown')).data).toEqual([])
    expect((await change(outsider, 'thrown')).data).toEqual([])
    expect(await counts()).toEqual({ used: before.used + 1, thrown: before.thrown })
  })

  it('a correction moves the count in the month the food was counted in, and its date can’t move', async () => {
    const admin = adminClient()
    const now = new Date()
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15, 12)).toISOString()
    const month = `${day.slice(0, 7)}-01`
    // Removed last month (written as it would have been then).
    const soup = (await admin.from('inventory_items').insert({ household_id: home, name: 'Soup', location: 'fridge', deleted_at: day, removed_as: 'used' }).select('id').single()).data!.id as string
    expect((await admin.from('food_outcomes').insert({ household_id: home, month, used: 1, thrown: 0 })).error).toBeNull()
    const thisMonth = await counts()
    const months = async () => (await owner.client.from('food_outcomes').select('month, used, thrown').eq('household_id', home).order('month')).data
    const rowsBefore = (await months())!.length
    const update = (row: Record<string, unknown>) => owner.client.from('inventory_items').update(row).eq('id', soup)
    await update({ removed_as: 'thrown' })
    expect((await months())!.find((m) => m.month === month)).toEqual({ month, used: 0, thrown: 1 })
    expect((await months())!.find((m) => m.month !== month)).toMatchObject(thisMonth!)
    // Its date can't be moved to put a count in another month.
    await update({ deleted_at: '1990-02-15T12:00:00Z' })
    await update({ deleted_at: '1990-03-15T12:00:00Z', removed_as: 'used' })
    expect((await admin.from('inventory_items').select('deleted_at').eq('id', soup).single()).data!.deleted_at).toMatch(day.slice(0, 10))
    expect((await months())!).toHaveLength(rowsBefore)
    expect((await months())!.find((m) => m.month === month)).toEqual({ month, used: 1, thrown: 0 })
  })

  it('a removal is dated by the server, so it is counted in the month of its date', async () => {
    const jam = await addItem('Jam')
    await owner.client.from('inventory_items').update({ deleted_at: '2001-01-31T23:59:00Z', removed_as: 'thrown' }).eq('id', jam)
    const at = (await owner.client.from('inventory_items').select('deleted_at').eq('id', jam).single()).data!.deleted_at as string
    expect(Math.abs(Date.parse(at) - Date.now())).toBeLessThan(60_000)
  })
})

describe('usual amounts and the order of the aisles', () => {
  it('every member changes a usual and the order; outsiders neither read nor write them', async () => {
    const made = await owner.client.from('regular_items').insert({ household_id: home, name: 'Coffee' }).select('id').single()
    const id = made.data!.id as string
    const patch = (u: TestUser, row: Record<string, unknown>) => u.client.from('regular_items').update(row).eq('id', id).select('name, quantity, aisle')
    expect((await patch(reader, { quantity: '1 kg', aisle: 'pantry' })).data).toEqual([{ name: 'Coffee', quantity: '1 kg', aisle: 'pantry' }])
    expect((await patch(outsider, { quantity: '9' })).data).toEqual([])
    expect((await patch(owner, { aisle: 'Not an aisle!' })).error?.code).toBe('23514')
    // A usual never moves to another household.
    expect((await patch(owner, { household_id: home })).error?.code).toBe('42501')
    await owner.client.from('regular_items').delete().eq('id', id)

    const order = (u: TestUser) => u.client.from('shopping_settings').select('aisle_order').eq('household_id', home)
    expect((await outsider.client.from('shopping_settings').insert({ household_id: home, aisle_order: ['dairy'] })).error?.code).toBe('42501')
    expect((await reader.client.from('shopping_settings').insert({ household_id: home, aisle_order: ['dairy'] })).error).toBeNull()
    expect((await owner.client.from('shopping_settings').update({ aisle_order: ['frozen', 'dairy'] }).eq('household_id', home)).error).toBeNull()
    expect((await order(reader)).data).toEqual([{ aisle_order: ['frozen', 'dairy'] }])
    expect((await order(outsider)).data).toEqual([])
    expect((await outsider.client.from('shopping_settings').update({ aisle_order: [] }).eq('household_id', home).select()).data).toEqual([])
    const long = await owner.client.from('shopping_settings').update({ aisle_order: Array(21).fill('a') }).eq('household_id', home)
    expect(long.error?.code).toBe('23514')
    expect((await owner.client.from('shopping_settings').delete().eq('household_id', home)).error?.code).toBe('42501')
  })
})

describe('regulars', () => {
  it('members (the "Recipes and list" level too) add, read and remove; one name once; outsiders nothing', async () => {
    const milk = await reader.client.from('regular_items').insert({ household_id: home, name: 'Milk 2%', quantity: '4 L' }).select('id, name, quantity').single()
    expect(milk.error).toBeNull()
    expect((await owner.client.from('regular_items').insert({ household_id: home, name: ' milk 2% ' })).error?.code).toBe('23505')
    expect((await owner.client.from('regular_items').insert({ household_id: home, name: 'Bread' })).error).toBeNull()
    expect((await owner.client.from('regular_items').select('name').eq('household_id', home).order('created_at')).data).toEqual([
      { name: 'Milk 2%' },
      { name: 'Bread' },
    ])
    expect((await outsider.client.from('regular_items').select('id').eq('household_id', home)).data).toEqual([])
    expect((await outsider.client.from('regular_items').insert({ household_id: home, name: 'Cake' })).error?.code).toBe('42501')
    const gone = await outsider.client.from('regular_items').delete().eq('id', milk.data!.id).select('id')
    expect(gone.data).toEqual([])
    expect((await reader.client.from('regular_items').delete().eq('id', milk.data!.id).select('id')).data).toHaveLength(1)
  })
})
