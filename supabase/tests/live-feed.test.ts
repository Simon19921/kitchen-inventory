// The app's real live feed (services/supabase.ts liveTable) against the local stack: what one
// person changes reaches the other's app. Its own file: jsdom's Event breaks Node's WebSocket.
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createSupabaseServices } from '../../apps/web/src/services/supabase'
import type { Services } from '../../apps/web/src/services/types'
import { adminClient, appInvite, createTestUser, deleteTestUsers } from './helpers'

let app: Services
let me: string
let h: string

beforeAll(async () => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  })
  app = createSupabaseServices(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!)
  await app.auth.signInAsGuest('en')
  me = (await app.auth.getSession())!.userId
  h = (await app.households.create('Live home', await appInvite())).id
})

afterAll(async () => {
  await app?.auth.signOut().catch(() => {})
  await deleteTestUsers([{ id: me, email: '', client: adminClient() }].filter((u) => u.id))
  vi.unstubAllGlobals()
})

it('live changes: another person’s add, change and removal reach the app; the shopping list too', async () => {
  const mate = await createTestUser('Mate')
  const seen: string[] = []
  const until = async (what: string) => {
    for (let i = 0; i < 100 && !seen.includes(what); i++) await new Promise((r) => setTimeout(r, 100))
    expect(seen, what).toContain(what)
  }
  let stopFood = () => {}
  let stopList = () => {}
  try {
    const invite = await app.households.createInvite(h)
    expect((await mate.client.rpc('join_household', { p_code: invite.code })).error).toBeNull()
    stopFood = app.inventory.subscribe(h, (c) => seen.push(c.type === 'upsert' ? `food ${c.item.name} ${c.item.quantity}` : `food gone ${c.id}`), (s) => seen.push(`food ${s}`))
    stopList = app.shopping.subscribe(h, (c) => seen.push(c.type === 'upsert' ? `list ${c.item.name}` : `list gone ${c.id}`), (s) => seen.push(`list ${s}`))
    await until('food live')
    await until('list live')
    const { data: food } = await mate.client.from('inventory_items').insert({ household_id: h, name: 'Live kiwis', category: 'produce', quantity: 4, location: 'fridge' }).select('id').single()
    await until('food Live kiwis 4')
    await mate.client.from('inventory_items').update({ quantity: 2 }).eq('id', food!.id)
    await until('food Live kiwis 2')
    await mate.client.from('inventory_items').update({ deleted_at: new Date().toISOString() }).eq('id', food!.id)
    await until(`food gone ${food!.id}`)
    const { data: line } = await mate.client.from('shopping_list_items').insert({ household_id: h, name: 'Live soap' }).select('id').single()
    await until('list Live soap')
    await mate.client.from('shopping_list_items').update({ deleted_at: new Date().toISOString() }).eq('id', line!.id)
    await until(`list gone ${line!.id}`)
  } finally {
    stopFood()
    stopList()
    await deleteTestUsers([mate])
  }
}, 40_000)
