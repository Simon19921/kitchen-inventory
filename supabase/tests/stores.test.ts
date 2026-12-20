// M8: the household's stores (names, addresses, websites; never prices).
// Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

let ann: TestUser // owner
let ben: TestUser // same household
let olga: TestUser // other household
let lone: TestUser // no household
let home: string

beforeAll(async () => {
  ;[ann, ben, olga, lone] = await Promise.all([createTestUser('Ann'), createTestUser('Ben'), createTestUser('Olga'), createTestUser('Lone')])
  home = (await createHousehold(ann, 'Maison A')).data.id
  const invite = await ann.client.rpc('create_invite')
  await ben.client.rpc('join_household', { p_code: invite.data.code })
  await ann.client.rpc('set_member_role', { p_household_id: home, p_user_id: ben.id, p_role: 'manager' })
  await createHousehold(olga, 'Maison O')
})

afterAll(async () => {
  await deleteTestUsers([ann, ben, olga, lone].filter(Boolean))
})

describe('stores', () => {
  it('a new household starts with Metro, Super C, Maxi and IGA', async () => {
    const { data } = await ann.client.from('stores').select('banner, name, address, website').eq('household_id', home).order('name')
    expect(data).toEqual([
      { banner: 'iga', name: 'IGA', address: null, website: 'https://www.iga.net' },
      { banner: 'maxi', name: 'Maxi', address: null, website: 'https://www.maxi.ca' },
      { banner: 'metro', name: 'Metro', address: null, website: 'https://www.metro.ca' },
      { banner: 'superc', name: 'Super C', address: null, website: 'https://www.superc.ca' },
    ])
  })

  it('members add, edit and remove stores; others see nothing and change nothing', async () => {
    const added = await ben.client.from('stores').insert({ household_id: home, name: 'Avril', address: '123 rue X' }).select('id, banner').single()
    expect(added.error).toBeNull()
    expect(added.data?.banner).toBe('other')

    const edited = await ann.client.from('stores').update({ address: '100, rue Principale' }).eq('id', added.data!.id).select('address')
    expect(edited.data).toEqual([{ address: '100, rue Principale' }])
    // The chain can be changed later (2026-12-20), only to a known one.
    expect((await ann.client.from('stores').update({ banner: 'maxi' }).eq('id', added.data!.id)).error).toBeNull()
    expect((await ann.client.from('stores').update({ banner: 'nope' }).eq('id', added.data!.id)).error).not.toBeNull()

    for (const u of [olga, lone]) {
      expect((await u.client.from('stores').select('id').eq('household_id', home)).data).toEqual([])
      expect((await u.client.from('stores').insert({ household_id: home, name: 'X' })).error).not.toBeNull()
      expect((await u.client.from('stores').update({ name: 'Hacked' }).eq('id', added.data!.id).select('id')).data).toEqual([])
      await u.client.from('stores').delete().eq('id', added.data!.id)
    }
    expect((await ann.client.from('stores').select('name').eq('id', added.data!.id)).data).toEqual([{ name: 'Avril' }])

    await ann.client.from('stores').delete().eq('id', added.data!.id)
    expect((await ann.client.from('stores').select('id').eq('id', added.data!.id)).data).toEqual([])
  })

  it('the chain can be one GroceryPulse follows, set when adding and changed later; not by outsiders', async () => {
    const added = await ann.client.from('stores').insert({ household_id: home, name: 'Provigo Test', banner: 'provigo' }).select('id, banner').single()
    expect(added.error).toBeNull()
    expect(added.data?.banner).toBe('provigo')
    const id = added.data!.id
    for (const banner of ['gianttiger', 'wholesaleclub', 'voila', 'other']) {
      const r = await ben.client.from('stores').update({ banner }).eq('id', id).select('banner').single()
      expect(r.error, banner).toBeNull()
      expect(r.data?.banner).toBe(banner)
    }
    expect((await ann.client.from('stores').update({ banner: 'costco' }).eq('id', id)).error?.code).toBe('23514')
    const outsider = await olga.client.from('stores').update({ banner: 'maxi' }).eq('id', id).select('id')
    expect(outsider.data).toEqual([])
    await ann.client.from('stores').delete().eq('id', id)
  })

  it('refuses a website that is not https, a duplicate name, and more than 10 stores', async () => {
    for (const website of ['http://x.com', 'javascript:alert(1)', 'https://a b.com']) {
      expect((await ann.client.from('stores').insert({ household_id: home, name: `Bad ${website}`, website })).error, website).not.toBeNull()
    }
    expect((await ann.client.from('stores').insert({ household_id: home, name: 'Maxi' })).error).not.toBeNull()

    for (let i = 5; i <= 10; i++) expect((await ann.client.from('stores').insert({ household_id: home, name: `Store ${i}` })).error).toBeNull()
    const eleventh = await ann.client.from('stores').insert({ household_id: home, name: 'Store 11' })
    expect(eleventh.error?.message).toContain('too_many_stores')
  })
})
