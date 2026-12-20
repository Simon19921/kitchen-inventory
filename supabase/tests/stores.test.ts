// The chains a household compares in Price Check (M8; chains only since 2026-12-20: no
// addresses, no other stores, never prices). Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

let ann: TestUser // owner
let ben: TestUser // manager in the same household
let cal: TestUser // plain member in the same household
let olga: TestUser // other household
let lone: TestUser // no household
let home: string

beforeAll(async () => {
  ;[ann, ben, cal, olga, lone] = await Promise.all(['Ann', 'Ben', 'Cal', 'Olga', 'Lone'].map((n) => createTestUser(n)))
  home = (await createHousehold(ann, 'Maison A')).data.id
  for (const u of [ben, cal]) {
    const invite = await ann.client.rpc('create_invite')
    await u.client.rpc('join_household', { p_code: invite.data.code })
  }
  await ann.client.rpc('set_member_role', { p_household_id: home, p_user_id: ben.id, p_role: 'manager' })
  await createHousehold(olga, 'Maison O')
})

afterAll(async () => {
  await deleteTestUsers([ann, ben, cal, olga, lone].filter(Boolean))
})

const chains = async () =>
  (await ann.client.from('stores').select('banner').eq('household_id', home).order('banner')).data?.map((s) => s.banner)

describe('stores (chains)', () => {
  it('a new household starts with Metro, Super C, Maxi and IGA; no address column', async () => {
    const { data } = await ann.client.from('stores').select('banner, name, website').eq('household_id', home).order('name')
    expect(data).toEqual([
      { banner: 'iga', name: 'IGA', website: 'https://www.iga.net' },
      { banner: 'maxi', name: 'Maxi', website: 'https://www.maxi.ca' },
      { banner: 'metro', name: 'Metro', website: 'https://www.metro.ca' },
      { banner: 'superc', name: 'Super C', website: 'https://www.superc.ca' },
    ])
    expect((await ann.client.from('stores').select('address').limit(1)).error).not.toBeNull()
  })

  it('a manager ticks a chain; its name and website come from the chain, whatever is sent', async () => {
    const added = await ben.client
      .from('stores')
      .insert({ household_id: home, banner: 'gianttiger', name: 'Mon Tigre', website: 'https://evil.example' })
      .select('id, name, website')
      .single()
    expect(added.error).toBeNull()
    expect(added.data).toMatchObject({ name: 'Giant Tiger', website: 'https://www.gianttiger.com' })
    // Ticked twice: refused (the app shows "already on the list").
    expect((await ann.client.from('stores').insert({ household_id: home, banner: 'gianttiger', name: 'Giant Tiger' })).error?.code).toBe('23505')
    await ben.client.from('stores').delete().eq('id', added.data!.id)
    expect(await chains()).toEqual(['iga', 'maxi', 'metro', 'superc'])
  })

  it('only the chains the app has prices for; no other store', async () => {
    for (const banner of ['other', 'costco', null]) {
      expect((await ann.client.from('stores').insert({ household_id: home, banner, name: 'Avril' })).error, String(banner)).not.toBeNull()
    }
    for (const banner of ['provigo', 'wholesaleclub', 'voila']) {
      expect((await ann.client.from('stores').insert({ household_id: home, banner, name: banner })).error, banner).toBeNull()
    }
    expect(await chains()).toEqual(['iga', 'maxi', 'metro', 'provigo', 'superc', 'voila', 'wholesaleclub'])
    await ann.client.from('stores').delete().eq('household_id', home).in('banner', ['provigo', 'wholesaleclub', 'voila'])
  })

  it('a chain is never edited, not even by the owner: untick and tick again', async () => {
    const r = await ann.client.from('stores').update({ banner: 'provigo' }).eq('household_id', home).eq('banner', 'maxi').select('id')
    expect(r.error ?? r.data).toBeTruthy()
    if (!r.error) expect(r.data).toEqual([])
    expect(await chains()).toEqual(['iga', 'maxi', 'metro', 'superc'])
  })

  it('a plain member and outsiders change nothing; outsiders see nothing', async () => {
    const maxi = (await ann.client.from('stores').select('id').eq('household_id', home).eq('banner', 'maxi').single()).data!.id
    expect((await cal.client.from('stores').select('banner').eq('household_id', home)).data).toHaveLength(4)
    for (const u of [cal, olga, lone]) {
      if (u !== cal) expect((await u.client.from('stores').select('id').eq('household_id', home)).data).toEqual([])
      expect((await u.client.from('stores').insert({ household_id: home, banner: 'provigo', name: 'Provigo' })).error).not.toBeNull()
      await u.client.from('stores').delete().eq('id', maxi)
    }
    expect(await chains()).toEqual(['iga', 'maxi', 'metro', 'superc'])
  })
})
