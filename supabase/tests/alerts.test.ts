// M4: push subscriptions, alert settings, the morning check and the server-only functions.
// Run: npm run test:rls (local Supabase stack).
import { webcrypto } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, createHousehold, createTestUser, deleteTestUsers, psql, type TestUser } from './helpers'

/** Who owns a phone (read as the database owner: the server key has no table access). */
const ownerOf = (endpoint: string) =>
  psql(`select coalesce(user_id::text, '') from public.push_subscriptions where endpoint = '${endpoint.replace(/'/g, "''")}'`).out


const sub = (n: number | string) => ({
  p_endpoint: `https://fcm.googleapis.com/fcm/send/${n}-${crypto.randomUUID()}`,
  p_p256dh: 'B'.repeat(87),
  p_auth: 'a'.repeat(22),
})

let ann: TestUser // owner, alerts on
let ben: TestUser // same household
let olga: TestUser // other household
let householdId: string

beforeAll(async () => {
  ;[ann, ben, olga] = await Promise.all([createTestUser('Ann'), createTestUser('Ben'), createTestUser('Olga')])
  householdId = (await createHousehold(ann, 'Maison A')).data.id
  const invite = await ann.client.rpc('create_invite')
  await ben.client.rpc('join_household', { p_code: invite.data.code })
  await createHousehold(olga, 'Maison O')
})

afterAll(async () => {
  await deleteTestUsers([ann, ben, olga].filter(Boolean))
})

describe('push subscriptions', () => {
  it('a person saves this phone and sees it, but never the keys', async () => {
    const s = sub('ann')
    expect((await ann.client.rpc('save_push_subscription', s)).error).toBeNull()
    const mine = await ann.client.from('push_subscriptions').select('endpoint')
    expect(mine.data).toEqual([{ endpoint: s.p_endpoint }])
    const keys = await ann.client.from('push_subscriptions').select('p256dh, auth')
    expect(keys.error?.code).toBe('42501')
  })

  it('nobody sees or removes another person\'s phones, or adds rows directly', async () => {
    const s = sub('ann2')
    await ann.client.rpc('save_push_subscription', s)
    expect((await ben.client.from('push_subscriptions').select('endpoint')).data).toEqual([])
    await ben.client.from('push_subscriptions').delete().eq('endpoint', s.p_endpoint)
    expect(ownerOf(s.p_endpoint)).toBe(ann.id)
    const direct = await ben.client.from('push_subscriptions').insert({ user_id: ben.id, endpoint: 'https://x.test/1', p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) })
    expect(direct.error?.code).toBe('42501')
  })

  it('a phone used by someone else next moves to them; a person removes their own', async () => {
    const s = sub('shared')
    await ann.client.rpc('save_push_subscription', s)
    await ben.client.rpc('save_push_subscription', s)
    expect(ownerOf(s.p_endpoint)).toBe(ben.id)
    await ben.client.from('push_subscriptions').delete().eq('endpoint', s.p_endpoint)
    expect(ownerOf(s.p_endpoint)).toBe('')
  })

  it('keeps at most 10 phones per person, and refuses bad values', async () => {
    for (let n = 0; n < 12; n++) await olga.client.rpc('save_push_subscription', sub(`olga${n}`))
    expect((await olga.client.from('push_subscriptions').select('id')).data).toHaveLength(10)
    expect((await olga.client.rpc('save_push_subscription', { ...sub('bad'), p_endpoint: 'http://insecure.test/x' })).error?.code).toBe('22023')
    // Only the push services browsers use: any other server could hold up everyone's alerts.
    for (const p_endpoint of ['https://evil.test/x', 'https://evil.test/https://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://fcm.googleapis.com@evil.test/x', 'https://evilgoogle.com/x'])
      expect((await olga.client.rpc('save_push_subscription', { ...sub('bad'), p_endpoint })).error?.message, p_endpoint).toBe('invalid_endpoint')
    for (const p_endpoint of ['https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a', 'https://wns2-by3p.notify.windows.com/w/?token=a'])
      expect((await olga.client.rpc('save_push_subscription', { ...sub('ok'), p_endpoint: `${p_endpoint}${crypto.randomUUID()}` })).error, p_endpoint).toBeNull()
    expect((await olga.client.rpc('save_push_subscription', { ...sub('bad'), p_auth: '' })).error?.code).toBe('23514')
    await olga.client.from('push_subscriptions').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  })
})

describe('alert settings', () => {
  it('a person sets their time zone, morning time and days before', async () => {
    const ok = await ann.client.from('profiles').update({ time_zone: 'America/Vancouver', notify_time: '07:30', notify_days_before: 3 }).eq('id', ann.id)
    expect(ok.error).toBeNull()
    expect((await ann.client.from('profiles').update({ time_zone: 'Mars/Olympus' }).eq('id', ann.id)).error?.message).toBe('invalid_time_zone')
    expect((await ann.client.from('profiles').update({ notify_time: '23:00' }).eq('id', ann.id)).error?.code).toBe('23514')
    expect((await ann.client.from('profiles').update({ last_expiry_check: '2026-01-01' }).eq('id', ann.id)).error?.code).toBe('42501')
  })

  it('a person turns the evening reminder on and sets its time; the server marks the day', async () => {
    const ok = await ann.client.from('profiles').update({ eat_reminder: true, eat_reminder_time: '20:00' }).eq('id', ann.id)
    expect(ok.error).toBeNull()
    expect((await ann.client.from('profiles').update({ eat_reminder_time: '08:00' }).eq('id', ann.id)).error?.code).toBe('23514')
    expect((await ann.client.from('profiles').update({ eat_reminder_time: '20:00:30' }).eq('id', ann.id)).error?.code).toBe('23514')
    expect((await ann.client.from('profiles').update({ last_eat_reminder: '2026-01-01' }).eq('id', ann.id)).error?.code).toBe('42501')
    // Nobody changes someone else's reminder.
    const other = await ben.client.from('profiles').update({ eat_reminder: false }).eq('id', ann.id).select('id')
    expect(other.data).toEqual([])
    await ann.client.from('profiles').update({ eat_reminder: false }).eq('id', ann.id)
  })
})

describe('server-only functions', () => {
  it('signed-in users cannot read keys, the Cron secret or who is due', async () => {
    for (const [fn, args] of [
      ['push_keys', {}],
      ['save_push_keys', { p_public: 'B'.repeat(87), p_private: 'p'.repeat(43) }],
      ['check_expiry_cron_secret', { p_secret: 'x' }],
      ['save_expiry_function_url', { p_url: 'https://evil.test/functions/v1/send-expiry-push' }],
      ['due_expiry_alerts', {}],
      ['due_eat_reminders', {}],
      ['vault_read', { p_name: 'expiry_cron_secret' }],
      ['vault_write', { p_name: 'expiry_cron_secret', p_value: 'x' }],
    ] as const) {
      const { error } = await ann.client.rpc(fn, args)
      expect(error?.code, fn).toBe('42501')
    }
  })

  it('signed-in users cannot reach Vault, Cron or the queue of outgoing requests', async () => {
    // Through the API (the only way in for app users), these schemas are not served at all.
    for (const [schema, table] of [['net', 'http_request_queue'], ['vault', 'decrypted_secrets'], ['cron', 'job'], ['private', 'x']]) {
      const { error } = await ann.client.schema(schema).from(table).select('*')
      expect(error?.code, schema).toBe('PGRST106')
    }
    // And with a database role, Vault, Cron and the job's function stay closed.
    for (const q of ['select count(*) from vault.decrypted_secrets', 'select count(*) from cron.job', 'select private.run_expiry_alerts()']) {
      for (const role of ['authenticated', 'anon']) expect(psql(q, role).error, `${role}: ${q}`).toMatch(/permission denied/)
    }
  })

  it('the first push keys saved stay; a wrong Cron secret is refused', async () => {
    const admin = adminClient()
    const first = await admin.rpc('save_push_keys', { p_public: 'B'.repeat(87), p_private: 'p'.repeat(43) })
    const second = await admin.rpc('save_push_keys', { p_public: 'C'.repeat(87), p_private: 'q'.repeat(43) })
    expect(second.data).toEqual(first.data)
    expect((await admin.rpc('check_expiry_cron_secret', { p_secret: 'wrong' })).data).toBe(false)
    const real = psql("select decrypted_secret from vault.decrypted_secrets where name = 'expiry_cron_secret'").out
    expect(real).toMatch(/^[0-9a-f]{64}$/)
    expect((await admin.rpc('check_expiry_cron_secret', { p_secret: real })).data).toBe(true)
  })

  it('the hourly job exists and does nothing before the function gave its address', () => {
    expect(psql("select schedule || ' ' || command from cron.job where jobname = 'expiry-alerts'").out).toBe(
      '7 * * * * select private.run_expiry_alerts()',
    )
    psql("delete from vault.secrets where name = 'expiry_function_url'")
    const before = psql('select count(*) from net.http_request_queue').out
    expect(psql('select private.run_expiry_alerts()').error).toBeNull()
    expect(psql('select count(*) from net.http_request_queue').out).toBe(before)
    expect(psql("select public.save_expiry_function_url('https://evil.test/steal')").error).toMatch(/invalid_url/)
  })
})

describe('the server reads phones only through its functions', () => {
  it('no direct table access with the server key (as on the hosted project); the functions work', async () => {
    const s = sub('server-read')
    await ann.client.rpc('save_push_subscription', s)
    expect((await adminClient().from('push_subscriptions').select('endpoint')).error?.code).toBe('42501')
    const mine = await adminClient().rpc('push_addresses_of', { p_user: ann.id })
    expect(mine.error).toBeNull()
    expect(mine.data).toContainEqual({ endpoint: s.p_endpoint, p256dh: s.p_p256dh, auth: s.p_auth })
    expect((await adminClient().rpc('forget_push_address', { p_endpoint: s.p_endpoint })).error).toBeNull()
    const after = (await adminClient().rpc('push_addresses_of', { p_user: ann.id })).data as { endpoint: string }[]
    expect(after.map((a) => a.endpoint)).not.toContain(s.p_endpoint)
  })

  it('app users cannot call them', async () => {
    expect((await ann.client.rpc('push_addresses_of', { p_user: ann.id })).error).not.toBeNull()
    expect((await ann.client.rpc('forget_push_address', { p_endpoint: 'https://x.test/a' })).error).not.toBeNull()
  })
})

describe('the morning check', () => {
  const at = (iso: string) => adminClient().rpc('due_expiry_alerts', { p_now: iso })
  const mine = (rows: { user_id: string }[] | null) => (rows ?? []).filter((r) => r.user_id === ann.id)

  beforeAll(async () => {
    await ann.client.from('profiles').update({ time_zone: 'America/Toronto', notify_time: '08:00', notify_days_before: 2, preferred_language: 'en' }).eq('id', ann.id)
    await adminClient().from('profiles').update({ last_expiry_check: null }).eq('id', ann.id)
    await ann.client.rpc('save_push_subscription', sub('morning'))
    const items = [
      { name: 'Milk', expires_on: '2026-12-19' },
      { name: 'Spinach', expires_on: '2026-12-18' },
      { name: 'Yogurt', expires_on: '2026-12-20' },
      { name: 'Cheese', expires_on: '2026-12-21' },
      { name: 'Old jam', expires_on: '2026-12-10' },
      { name: 'Rice', expires_on: null },
    ]
    const added = await ann.client
      .from('inventory_items')
      .insert(items.map((i) => ({ household_id: householdId, location: 'fridge', ...i })))
      .select('id, name')
    const used = added.data!.find((i) => i.name === 'Yogurt')!
    await ann.client.from('inventory_items').update({ status: 'used_up' }).eq('id', used.id)
    const gone = await ann.client.from('inventory_items').insert({ household_id: householdId, name: 'Gone peas', location: 'freezer', expires_on: '2026-12-19' }).select('id').single()
    await ann.client.from('inventory_items').update({ deleted_at: new Date().toISOString() }).eq('id', gone.data!.id)
  })

  it('nothing before the morning time in the person\'s own time zone', async () => {
    // 12:30 UTC is 7:30 in Toronto.
    expect(mine((await at('2026-12-18T12:30:00Z')).data)).toEqual([])
  })

  it('at the morning time: the food expiring today to 2 days ahead, soonest first, once a day', async () => {
    const first = mine((await at('2026-12-18T13:07:00Z')).data)
    expect(first).toHaveLength(1)
    expect(first[0]).toMatchObject({ language: 'en', days_before: 2 })
    expect(first[0].items.map((i: { name: string; daysLeft: number }) => [i.name, i.daysLeft])).toEqual([
      ['Spinach', 0],
      ['Milk', 1],
    ])
    // The next hour, the same day: already checked.
    expect(mine((await at('2026-12-18T14:07:00Z')).data)).toEqual([])
    // A test tap still answers, without changing anything.
    const test = await adminClient().rpc('due_expiry_alerts', { p_now: '2026-12-18T14:07:00Z', p_user: ann.id })
    expect(test.data).toHaveLength(1)
  })

  it('not late at night, and again the next morning', async () => {
    expect(mine((await at('2026-12-19T03:00:00Z')).data)).toEqual([]) // 22:00 local, same day
    const next = mine((await at('2026-12-19T13:07:00Z')).data)
    expect(next[0].items.map((i: { name: string }) => i.name)).toEqual(['Milk', 'Cheese'])
  })

  it('a late time still comes (the window does not wrap past midnight)', async () => {
    await ann.client.from('profiles').update({ notify_time: '21:00' }).eq('id', ann.id)
    // 02:07 UTC on the 21st is 21:07 on the 20th in Toronto.
    expect(mine((await at('2026-12-21T02:07:00Z')).data)).toHaveLength(1)
    // Just after midnight is the next day, before its time.
    expect(mine((await at('2026-12-21T05:07:00Z')).data)).toEqual([])
    await ann.client.from('profiles').update({ notify_time: '08:00' }).eq('id', ann.id)
  })

  it('only people with alerts on, and only their own household\'s food', async () => {
    const rows = (await adminClient().rpc('due_expiry_alerts', { p_now: '2026-12-20T13:07:00Z', p_user: ben.id })).data
    expect(rows).toEqual([]) // Ben has no phone with alerts on
    await olga.client.rpc('save_push_subscription', sub('olga-morning'))
    const olgaRows = (await adminClient().rpc('due_expiry_alerts', { p_now: '2026-12-18T13:07:00Z', p_user: olga.id })).data
    expect(olgaRows![0].items).toEqual([])
  })
  it('leftovers in the fridge come the day before and on their last day, whatever "days before" says', async () => {
    await ann.client.from('profiles').update({ notify_days_before: 0 }).eq('id', ann.id)
    await ann.client.from('inventory_items').insert([
      { household_id: householdId, name: 'Leftovers: Chili', category: 'leftovers', location: 'fridge', expires_on: '2026-12-21' },
      { household_id: householdId, name: 'Leftovers: Soup', category: 'leftovers', location: 'fridge', expires_on: '2026-12-22' },
      { household_id: householdId, name: 'Leftovers: Stew', category: 'leftovers', location: 'freezer', expires_on: '2026-12-21' },
      { household_id: householdId, name: 'Cream', category: 'dairy', location: 'fridge', expires_on: '2026-12-21' },
    ])
    const items = (d: string) => async () =>
      (await adminClient().rpc('due_expiry_alerts', { p_now: d, p_user: ann.id })).data![0].items.map((i: { name: string; daysLeft: number; leftovers: boolean }) => [i.name, i.daysLeft, i.leftovers])
    // "On the day" only: the cream waits for its day, the chili leftovers come a day early.
    expect(await items('2026-12-20T13:07:00Z')()).toEqual([['Leftovers: Chili', 1, true]])
    expect(await items('2026-12-21T13:07:00Z')()).toEqual([
      ['Cheese', 0, false],
      ['Cream', 0, false],
      ['Leftovers: Chili', 0, true],
      // Frozen leftovers are ordinary food: on their own day only.
      ['Leftovers: Stew', 0, false],
      ['Leftovers: Soup', 1, true],
    ])
    await ann.client.from('profiles').update({ notify_days_before: 2 }).eq('id', ann.id)
  })
})

describe('the evening reminder', () => {
  const at = async (iso: string) => ((await adminClient().rpc('due_eat_reminders', { p_now: iso })).data ?? []).filter((r: { user_id: string }) => r.user_id === ben.id || r.user_id === olga.id)

  beforeAll(async () => {
    await ben.client.from('profiles').update({ time_zone: 'America/Toronto', eat_reminder_time: '19:30', preferred_language: 'fr-CA' }).eq('id', ben.id)
    await olga.client.from('profiles').update({ time_zone: 'America/Toronto', eat_reminder: true, eat_reminder_time: '19:30' }).eq('id', olga.id)
  })

  it('off by default; on, it needs a phone with alerts', async () => {
    // 00:37 UTC is 19:37 in Toronto. Ben: off. Olga: on, with a phone (saved above).
    await ben.client.rpc('save_push_subscription', sub('ben-evening'))
    const rows = await at('2026-12-22T00:37:00Z')
    expect(rows).toEqual([{ user_id: olga.id, language: expect.any(String) }])
  })

  it('at the time, once a day, in the person\'s language; not before, not 3 hours later', async () => {
    await ben.client.from('profiles').update({ eat_reminder: true }).eq('id', ben.id)
    expect(await at('2026-12-23T00:07:00Z')).toEqual([]) // 19:07
    const first = await at('2026-12-23T00:37:00Z') // 19:37
    expect(first).toContainEqual({ user_id: ben.id, language: 'fr-CA' })
    expect(first).toContainEqual({ user_id: olga.id, language: expect.any(String) })
    expect(await at('2026-12-23T01:37:00Z')).toEqual([]) // already reminded today
    expect(await at('2026-12-24T03:37:00Z')).toEqual([]) // 22:37 the next day: too late
  })

  it('a reminder at 23:00 comes at 23:07, not after midnight', async () => {
    await ben.client.from('profiles').update({ eat_reminder_time: '23:00' }).eq('id', ben.id)
    expect((await at('2026-12-25T05:07:00Z')).map((r: { user_id: string }) => r.user_id)).not.toContain(ben.id) // 00:07 local
    expect((await at('2026-12-26T04:07:00Z')).map((r: { user_id: string }) => r.user_id)).toContain(ben.id) // 23:07 local
    await ben.client.from('profiles').update({ eat_reminder: false, eat_reminder_time: '19:30' }).eq('id', ben.id)
    await olga.client.from('profiles').update({ eat_reminder: false }).eq('id', olga.id)
  })
})

// The send-expiry-push function in the edge runtime. Locally it is skipped when the runtime is
// not running; in CI (CI=true) it must run. The "phone" is a made-up Google push address, so
// Google answers "gone" (or the send fails without network): the encryption still runs.
const FN = `${process.env.SUPABASE_URL}/functions/v1/send-expiry-push`
const probe = await fetch(FN, { method: 'OPTIONS' }).catch((e: Error) => e)
const fnUp = probe instanceof Response && probe.status === 204
if (!fnUp && process.env.CI) {
  const detail = probe instanceof Response ? `${probe.status} ${await probe.text()}` : String(probe)
  throw new Error(`send-expiry-push is not running in CI: ${detail.slice(0, 500)}`)
}

describe.skipIf(!fnUp)('send-expiry-push (edge runtime)', () => {
  let pia: TestUser
  const call = async (body: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(FN, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
    return { status: res.status, body: await res.json().catch(() => null) }
  }
  const signedIn = async () => {
    const { data } = await pia.client.auth.getSession()
    return { authorization: `Bearer ${data.session!.access_token}` }
  }

  beforeAll(async () => {
    pia = await createTestUser('Pia')
    await createHousehold(pia, 'Maison P')
  })
  afterAll(async () => {
    await deleteTestUsers([pia].filter(Boolean))
  })

  it('gives signed-in people the public push key, the same each time, and records its address', async () => {
    expect((await call({ action: 'key' })).status).toBe(401)
    const first = await call({ action: 'key' }, await signedIn())
    expect(first.status).toBe(200)
    expect(first.body.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/)
    expect((await call({ action: 'key' }, await signedIn())).body).toEqual(first.body)
    expect(psql("select public.vault_read('push_vapid_public')").out).toBe(first.body.publicKey)
    expect(psql("select public.vault_read('expiry_function_url')").out).toMatch(/\/functions\/v1\/send-expiry-push$/)
  })

  it('a test needs a phone with alerts on, then sends to it and forgets a phone that is gone', async () => {
    expect((await call({ action: 'test' }, await signedIn())).status).toBe(409)
    const phone = webcrypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
    const raw = Buffer.from(await webcrypto.subtle.exportKey('raw', (await phone).publicKey)).toString('base64url')
    const endpoint = `https://fcm.googleapis.com/fcm/send/kitchen-test-${crypto.randomUUID()}`
    await pia.client.rpc('save_push_subscription', { p_endpoint: endpoint, p_p256dh: raw, p_auth: Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString('base64url') })
    const res = await call({ action: 'test' }, await signedIn())
    expect(res.status).toBe(200)
    expect(res.body.sent + res.body.gone + res.body.failed).toBe(1)
    expect(ownerOf(endpoint)).toBe(res.body.gone ? '' : pia.id)
  }, 30_000)

  it('the hourly run needs the Cron secret, and the Cron job reaches the function', async () => {
    expect((await call({ action: 'run' }, { 'x-cron-secret': 'wrong' })).status).toBe(401)
    expect((await call({ action: 'run' }, await signedIn())).status).toBe(401)
    const secret = psql("select public.vault_read('expiry_cron_secret')").out
    const run = await call({ action: 'run' }, { 'x-cron-secret': secret })
    expect(run.status).toBe(200)
    expect(run.body).toMatchObject({ people: expect.any(Number), sent: expect.any(Number) })
    // What the Cron job does every hour: the database calls the function through pg_net.
    const id = psql('select private.run_expiry_alerts()').out
    let status = ''
    for (let i = 0; i < 40 && !status; i++) {
      await new Promise((r) => setTimeout(r, 500))
      status = psql(`select status_code from net._http_response where id = ${Number(id)}`).out
    }
    expect(status).toBe('200')
  }, 60_000)
})
