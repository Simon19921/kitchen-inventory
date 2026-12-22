// The Edge Functions' database code (supabase/functions/_shared/runtime.ts and keys.ts) against
// the local stack. In Supabase it runs in Deno; here a stand-in `Deno.env` gives it the local
// URL and keys, so the queries, RPC names and refunds are checked without the edge runtime.
// Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createECDH, randomBytes } from 'node:crypto'
import { adminClient, createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

// The Web Push library always calls the push service over HTTPS; its send step is replaced so
// the sender's handling of each answer can be checked (the keys still come from the library).
const { sendNotification } = vi.hoisted(() => ({ sendNotification: vi.fn() }))
vi.mock('web-push', async (orig) => ({ ...(await orig<object>()), sendNotification }))

/** Keys as a phone's push subscription gives them (an EC P-256 public key and 16 random bytes). */
function phoneKeys() {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  return { p256dh: ecdh.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url') }
}

const fakeEnv: Record<string, string | undefined> = {}
;(globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => fakeEnv[k] } }

const { deps, recipeDeps } = await import('../functions/_shared/runtime.ts')
const { publicKey, secretKey } = await import('../functions/_shared/keys.ts')
const { FakeProvider } = await import('../functions/_shared/ai/fake.ts')
const { GeminiProvider } = await import('../functions/_shared/ai/gemini.ts')

let ann: TestUser // one household
let ben: TestUser // two households
let a: string
let b1: string
let b2: string
const bearer = async (u: TestUser) => `Bearer ${(await u.client.auth.getSession()).data.session!.access_token}`
const used = async (household: string, kind: string) => {
  const { data } = await adminClient().from('ai_usage').select('count').eq('household_id', household).eq('kind', kind)
  return (data ?? []).reduce((sum, r) => sum + (r.count as number), 0)
}

beforeAll(async () => {
  Object.assign(fakeEnv, {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: process.env.SUPABASE_PUBLISHABLE_KEY }),
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: process.env.SUPABASE_SECRET_KEY }),
  })
  ;[ann, ben] = await Promise.all([createTestUser('Ann'), createTestUser('Ben')])
  a = (await createHousehold(ann, 'Maison A')).data.id
  b1 = (await createHousehold(ben, 'Maison B')).data.id
  b2 = (await ben.client.rpc('create_household', { p_name: 'Chalet B', p_code: '' })).data.id
  await ann.client.from('households').update({ language: 'en' }).eq('id', a)
  await ann.client.from('inventory_items').insert([
    { household_id: a, name: 'Milk 2%', canonical_name: 'milk', category: 'dairy', quantity: 2, unit: 'L', location: 'fridge', expires_on: '2026-12-20' },
    { household_id: a, name: 'Rice', category: 'grains', location: 'pantry' },
  ])
})

afterAll(async () => {
  await deleteTestUsers([ann, ben].filter(Boolean))
})

describe('function keys', () => {
  it('reads the new key lists, and the legacy names first', () => {
    expect(publicKey()).toBe(process.env.SUPABASE_PUBLISHABLE_KEY)
    expect(secretKey()).toBe(process.env.SUPABASE_SECRET_KEY)
    fakeEnv.SUPABASE_ANON_KEY = 'legacy-anon'
    fakeEnv.SUPABASE_SERVICE_ROLE_KEY = 'legacy-service'
    expect([publicKey(), secretKey()]).toEqual(['legacy-anon', 'legacy-service'])
    delete fakeEnv.SUPABASE_ANON_KEY
    delete fakeEnv.SUPABASE_SERVICE_ROLE_KEY
    fakeEnv.SUPABASE_PUBLISHABLE_KEYS = 'not json'
    expect(publicKey()).toBe('')
    fakeEnv.SUPABASE_PUBLISHABLE_KEYS = JSON.stringify({ default: process.env.SUPABASE_PUBLISHABLE_KEY })
  })
})

describe('which AI the functions use', () => {
  it('none without a key, the stand-in on request, Gemini with a key', () => {
    expect(deps().provider).toBeNull()
    fakeEnv.AI_PROVIDER = 'fake'
    expect(deps().provider).toBeInstanceOf(FakeProvider)
    delete fakeEnv.AI_PROVIDER
    fakeEnv.GEMINI_API_KEY = 'test-key'
    expect(recipeDeps().provider).toBeInstanceOf(GeminiProvider)
    delete fakeEnv.GEMINI_API_KEY
  })
})

describe('photo and typed-change functions: the caller’s database access', () => {
  it('a bad token has no user', async () => {
    expect(await deps().db('Bearer nope').userId()).toBeNull()
  })

  it('counts, reads the inventory and the household’s language, and refunds', async () => {
    const db = deps().db(await bearer(ann))
    expect(await db.userId()).toBe(ann.id)
    expect(await db.useQuota('photo', 3)).toBe(3)
    expect(await db.useQuota('photo', 1, a)).toBe(4)
    const items = await db.inventory()
    expect(items.map((i) => i.name)).toEqual(['Milk 2%', 'Rice'])
    expect(items[0]).toMatchObject({ canonicalName: 'milk', quantity: 2, unit: 'L', location: 'fridge' })
    expect(await db.foodLanguage()).toBe('en')
    expect(await db.foodLanguage(a)).toBe('en')
    await db.refundQuota('photo', 3, a)
    expect(await used(a, 'photo')).toBe(1)
  })

  it('someone in two households must say which; each one is read apart', async () => {
    const db = deps().db(await bearer(ben))
    await db.userId()
    await expect(db.useQuota('text', 1)).rejects.toThrow('choose_household')
    await expect(db.useQuota('text', 1, a)).rejects.toThrow('not_in_household')
    expect(await db.useQuota('text', 1, b2)).toBe(1)
    expect(await db.inventory(b2)).toEqual([])
    expect(await db.foodLanguage(b2)).toBe('fr-CA')
    expect(await used(b1, 'text')).toBe(0)
  })
})

describe('recipe functions: the caller’s database access', () => {
  it('reads the household’s context, keeps suggestions, counts and refunds', async () => {
    const db = recipeDeps().db(await bearer(ann))
    expect(await db.userId()).toBe(ann.id)
    const ctx = await db.context()
    if (!ctx || ctx === 'choose_household') throw new Error('no context')
    expect(ctx.householdId).toBe(a)
    expect(ctx.inventory.map((i) => i.name)).toEqual(['Milk 2%', 'Rice'])
    expect(ctx.sites.map((s) => s.domain)).toContain('ricardocuisine.com')
    expect(ctx.hiddenTitles).toEqual([])

    expect(await db.kept(a, 'suggest:supper')).toBeNull()
    const milk = ctx.inventory[0].id
    await db.keep(a, 'suggest:supper', { day: '2026-12-18', language: 'en', recipes: [], inventoryIds: [milk] })
    expect(await db.kept(a, 'suggest:supper')).toEqual({ day: '2026-12-18', language: 'en', recipes: [], inventoryIds: [milk] })

    const before = await used(a, 'recipe')
    expect(await db.useRecipeQuota(a)).toBe(before + 1)
    await db.refundRecipeQuota(a)
    expect(await used(a, 'recipe')).toBe(before)

    expect(await db.useWebSearch(a, 5, 20)).toBe(true)
    await db.refundWebSearch(a)
  })

  it('in two households: no household named gives choose_household; a named one works', async () => {
    const db = recipeDeps().db(await bearer(ben))
    await db.userId()
    expect(await db.context()).toBe('choose_household')
    expect(await db.context(a)).toBeNull()
    const ctx = await db.context(b1)
    expect(ctx && ctx !== 'choose_household' ? ctx.householdId : null).toBe(b1)
  })
})

describe('morning alerts: the server-side database access and the Web Push sender', async () => {
  const { pushDeps } = await import('../functions/send-expiry-push/runtime.ts')
  const { webPushSender } = await import('../functions/_shared/push/webpush.ts')

  it('checks the cron secret, keeps the first push keys, lists and forgets addresses', async () => {
    const { db, functionUrl } = pushDeps()
    expect(functionUrl).toBe(`${process.env.SUPABASE_URL}/functions/v1/send-expiry-push`)
    expect(await db.userId(await bearer(ann))).toBe(ann.id)
    expect(await db.userId('Bearer nope')).toBeNull()
    expect(await db.checkCronSecret('not the secret')).toBe(false)

    const fresh = webPushSender('https://example.test').generateKeys()
    const saved = await db.saveKeys(fresh)
    expect(await db.keys()).toEqual(saved)
    // A second pair never replaces the first (two calls racing get the same keys).
    expect(await db.saveKeys(webPushSender('https://example.test').generateKeys())).toEqual(saved)

    const saved1 = await ann.client.rpc('save_push_subscription', { p_endpoint: 'https://fcm.googleapis.com/fcm/send/ann', p_p256dh: phoneKeys().p256dh, p_auth: phoneKeys().auth })
    expect(saved1.error).toBeNull()
    expect((await db.subscriptions(ann.id)).map((s) => s.endpoint)).toEqual(['https://fcm.googleapis.com/fcm/send/ann'])
    await db.removeSubscription('https://fcm.googleapis.com/fcm/send/ann')
    expect(await db.subscriptions(ann.id)).toEqual([])
    expect(Array.isArray(await db.due(ann.id))).toBe(true)
  })

  it('sends with the app’s VAPID keys; a gone address says gone, other errors say failed', async () => {
    const sent: { endpoint: string; options: Record<string, unknown> }[] = []
    sendNotification.mockImplementation(async (sub: { endpoint: string }, _payload: string, options: Record<string, unknown>) => {
      sent.push({ endpoint: sub.endpoint, options })
      const status = { '/gone': 410, '/missing': 404, '/broken': 500 }[new URL(sub.endpoint).pathname]
      if (status) throw Object.assign(new Error('push service said no'), { statusCode: status })
      if (sub.endpoint.endsWith('/offline')) throw new TypeError('fetch failed')
      return { statusCode: 201 }
    })
    const lines: string[] = []
    const sender = webPushSender('https://example.test', (l) => lines.push(l))
    const keys = sender.generateKeys()
    expect(keys.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/)
    const sub = (path: string) => ({ endpoint: `https://push.example${path}`, ...phoneKeys() })
    const notice = { title: 'Milk', body: 'Today', url: '/alert', tag: 'expiry' }
    expect(await sender.send(sub('/ok'), notice, keys)).toBe('sent')
    expect(sent[0].options).toMatchObject({ vapidDetails: { subject: 'https://example.test', ...keys }, TTL: 43200, topic: 'expiry' })
    expect(await sender.send(sub('/gone'), notice, keys)).toBe('gone')
    expect(await sender.send(sub('/missing'), notice, keys)).toBe('gone')
    expect(await sender.send(sub('/broken'), notice, keys)).toBe('failed')
    expect(await sender.send(sub('/offline'), notice, keys)).toBe('failed')
    expect(lines).toEqual(['push: send failed (500)', 'push: send failed (TypeError)'])
  })
})
