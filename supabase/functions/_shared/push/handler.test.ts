import { describe, expect, it, vi } from 'vitest'
import { handleExpiryPush, SEND_DEADLINE_MS, type DueAlert, type DueThaw, type PushDb, type PushSender, type SendResult, type Subscription, type VapidKeys } from './handler.ts'
import { eatNotice, expiryNotice, secondsKept, testNotice, thawNotice } from './messages.ts'
import type { Notice } from './messages.ts'

const KEYS: VapidKeys = { publicKey: 'P'.repeat(87), privateKey: 'k'.repeat(43) }
const sub = (n: number): Subscription => ({ endpoint: `https://push.example/${n}`, p256dh: 'p', auth: 'a' })

function setup(opts: { due?: DueAlert[]; eat?: { userId: string; language: 'en' | 'fr-CA' }[]; subs?: Record<string, Subscription[]>; results?: Record<string, SendResult>; keys?: VapidKeys | null; thaw?: DueThaw[]; alreadyMarked?: boolean } = {}) {
  let keys = opts.keys === undefined ? null : opts.keys
  const subs: Record<string, Subscription[]> = structuredClone(opts.subs ?? { u1: [sub(1)] })
  const sent: { endpoint: string; notice: Notice }[] = []
  const calls = { dueArgs: [] as (string | undefined)[], urls: [] as string[], marked: [] as string[], generated: 0 }
  const db: PushDb = {
    userId: async (a) => (a === 'Bearer good' ? 'u1' : null),
    checkCronSecret: async (s) => s === 'cron-secret',
    keys: async () => keys,
    saveKeys: async (k) => (keys ??= k),
    saveFunctionUrl: async (u) => void calls.urls.push(u),
    due: async (userId) => {
      calls.dueArgs.push(userId)
      const all = opts.due ?? [{ userId: 'u1', language: 'en', daysBefore: 2, items: [] }]
      return userId ? all.filter((d) => d.userId === userId) : all
    },
    dueEatReminders: async () => opts.eat ?? [],
    dueThawReminders: async () => opts.thaw ?? [],
    markThawReminded: async (u, day) => {
      calls.marked.push(`${u} ${day}`)
      return !opts.alreadyMarked
    },
    subscriptions: async (u) => subs[u] ?? [],
    removeSubscription: async (e) => {
      for (const u of Object.keys(subs)) subs[u] = subs[u].filter((s) => s.endpoint !== e)
    },
  }
  const sender: PushSender = {
    generateKeys: () => (calls.generated++, KEYS),
    send: async (s, notice) => {
      sent.push({ endpoint: s.endpoint, notice })
      return opts.results?.[s.endpoint] ?? 'sent'
    },
  }
  const call = (body: unknown, headers: Record<string, string> = {}) =>
    handleExpiryPush(new Request('http://x/send-expiry-push', { method: 'POST', body: JSON.stringify(body), headers }), {
      db,
      sender,
      functionUrl: 'https://p.supabase.co/functions/v1/send-expiry-push',
    })
  return { call, sent, subs, calls }
}

const milk = { id: 'i1', name: 'Milk', daysLeft: 1 }

describe('send-expiry-push', () => {
  it('answers CORS preflight and refuses other methods', async () => {
    const { calls } = setup()
    const deps = { db: {} as PushDb, sender: {} as PushSender, functionUrl: null }
    expect((await handleExpiryPush(new Request('http://x', { method: 'OPTIONS' }), deps)).status).toBe(204)
    expect((await handleExpiryPush(new Request('http://x', { method: 'GET' }), deps)).status).toBe(405)
    expect(calls.urls).toEqual([])
  })

  it('needs a signed-in person for key and test, and refuses unknown actions', async () => {
    const { call, calls } = setup()
    expect((await call({ action: 'key' })).status).toBe(401)
    expect((await call({ action: 'test' }, { authorization: 'Bearer bad' })).status).toBe(401)
    expect((await call({ action: 'nope' }, { authorization: 'Bearer good' })).status).toBe(400)
    expect(calls.urls).toEqual([])
    expect(calls.generated).toBe(0)
  })

  it('makes the push keys once and records its own address', async () => {
    const { call, calls } = setup()
    const first = await call({ action: 'key' }, { authorization: 'Bearer good' })
    expect(await first.json()).toEqual({ publicKey: KEYS.publicKey })
    await call({ action: 'key' }, { authorization: 'Bearer good' })
    expect(calls.generated).toBe(1)
    expect(calls.urls).toEqual(Array(2).fill('https://p.supabase.co/functions/v1/send-expiry-push'))
  })

  it('never sends the private key', async () => {
    const { call } = setup({ keys: KEYS })
    const text = await (await call({ action: 'key' }, { authorization: 'Bearer good' })).text()
    expect(text).not.toContain(KEYS.privateKey)
  })

  it('test: sends the caller what expires, or a "nothing expires" message', async () => {
    const empty = setup()
    const res = await empty.call({ action: 'test' }, { authorization: 'Bearer good' })
    expect(await res.json()).toEqual({ sent: 1, gone: 0, failed: 0 })
    expect(empty.calls.dueArgs).toEqual(['u1'])
    expect(empty.sent[0].notice).toEqual(testNotice('en', 2))

    const withItem = setup({ due: [{ userId: 'u1', language: 'en', daysBefore: 2, items: [milk] }] })
    await withItem.call({ action: 'test' }, { authorization: 'Bearer good' })
    expect(withItem.sent[0].notice.title).toBe('Milk is expiring soon!')
  })

  it('test: says so when this person has no phone with alerts on', async () => {
    const { call } = setup({ due: [] })
    expect((await call({ action: 'test' }, { authorization: 'Bearer good' })).status).toBe(409)
  })

  it('run: needs the Cron secret', async () => {
    const { call, sent, calls } = setup()
    expect((await call({ action: 'run' })).status).toBe(401)
    expect((await call({ action: 'run' }, { 'x-cron-secret': 'wrong' })).status).toBe(401)
    expect((await call({ action: 'run' }, { authorization: 'Bearer good' })).status).toBe(401)
    expect(sent).toEqual([])
    expect(calls.dueArgs).toEqual([])
  })

  it('run: one notification per person with food expiring, to each of their phones; forgets dead phones', async () => {
    const { call, sent, subs } = setup({
      due: [
        { userId: 'u1', language: 'en', daysBefore: 2, items: [milk] },
        { userId: 'u2', language: 'fr-CA', daysBefore: 1, items: [{ id: 'i2', name: 'Lait', daysLeft: 0 }] },
        { userId: 'u3', language: 'en', daysBefore: 2, items: [] },
      ],
      subs: { u1: [sub(1), sub(2)], u2: [sub(3)], u3: [sub(4)] },
      results: { 'https://push.example/2': 'gone', 'https://push.example/3': 'failed' },
    })
    const res = await call({ action: 'run' }, { 'x-cron-secret': 'cron-secret' })
    expect(await res.json()).toEqual({ people: 2, sent: 1, gone: 1, failed: 1, eat: { people: 0, sent: 0, gone: 0, failed: 0 }, thaw: { people: 0, sent: 0, gone: 0, failed: 0 } })
    expect(sent.map((s) => s.endpoint)).toEqual(['https://push.example/1', 'https://push.example/2', 'https://push.example/3'])
    expect(sent[2].notice.title).toBe('Lait expire bientôt !')
    expect(subs.u1.map((s) => s.endpoint)).toEqual(['https://push.example/1'])
    expect(subs.u2).toHaveLength(1)
  })

  it('run: then the evening reminders, to each phone of each person due', async () => {
    const { call, sent } = setup({
      due: [],
      eat: [{ userId: 'u1', language: 'en' }, { userId: 'u2', language: 'fr-CA' }],
      subs: { u1: [sub(1), sub(2)], u2: [sub(3)] },
      results: { 'https://push.example/2': 'gone' },
    })
    const res = await call({ action: 'run' }, { 'x-cron-secret': 'cron-secret' })
    expect((await res.json()).eat).toEqual({ people: 2, sent: 2, gone: 1, failed: 0 })
    expect(sent.map((s) => [s.endpoint, s.notice.tag, s.notice.url])).toEqual([
      ['https://push.example/1', 'eat', '/eaten'],
      ['https://push.example/2', 'eat', '/eaten'],
      ['https://push.example/3', 'eat', '/eaten'],
    ])
    expect(sent[2].notice).toEqual(eatNotice('fr-CA'))
  })

  it('run: a push service that never answers, or one person whose phones cannot be read, does not stop the others', async () => {
    vi.useFakeTimers()
    try {
      const sent: string[] = []
      const lines: string[] = []
      const people = ['slow', 'broken', 'ok']
      const db = {
        checkCronSecret: async () => true,
        keys: async () => ({ publicKey: 'p', privateKey: 'k' }),
        due: async () => people.map((userId) => ({ userId, language: 'en', daysBefore: 1, items: [milk] })),
        dueEatReminders: async () => [],
        dueThawReminders: async () => [],
        subscriptions: async (id: string) => {
          if (id === 'broken') throw new Error('no answer')
          return [{ endpoint: `https://push.example/${id}`, p256dh: 'x', auth: 'y' }]
        },
        removeSubscription: async () => undefined,
      } as unknown as PushDb
      const sender = {
        send: (x: { endpoint: string }) => (x.endpoint.endsWith('slow') ? new Promise(() => undefined) : (sent.push(x.endpoint), Promise.resolve('sent'))),
      } as unknown as PushSender
      const pending = handleExpiryPush(new Request('http://x', { method: 'POST', body: JSON.stringify({ action: 'run' }), headers: { 'x-cron-secret': 's' } }), { db, sender, functionUrl: null, log: (l) => lines.push(l) })
      await vi.advanceTimersByTimeAsync(SEND_DEADLINE_MS)
      expect(await (await pending).json()).toMatchObject({ people: 3, sent: 1, gone: 0, failed: 2 })
      expect(sent).toEqual(['https://push.example/ok'])
      expect(lines).toContain('push: one person skipped: no answer')
    } finally {
      vi.useRealTimers()
    }
  })

  const chicken = { id: 'f', name: 'Chicken thighs', canonicalName: 'chicken thighs', category: 'meat', location: 'freezer' as const, expiresOn: null, expiryEstimated: false }
  const curry = { meal: 'supper', title: 'Chicken curry', ingredients: [{ name: 'Chicken thighs', status: 'have', itemId: null }] }
  const thawDue = (userId: string, items = [chicken]): DueThaw => ({ userId, language: 'en', today: '2026-12-23', households: [{ household: null, meals: [curry], items }] })

  it('run: what to take out of the freezer for tomorrow; nothing frozen, no notification and not noted', async () => {
    const { call, sent, calls } = setup({
      due: [],
      thaw: [thawDue('u1'), thawDue('u2', [{ ...chicken, location: 'fridge' as never }]), { ...thawDue('u3'), households: null as never }],
      subs: { u1: [sub(1)], u2: [sub(2)], u3: [sub(3)] },
    })
    const res = await call({ action: 'run' }, { 'x-cron-secret': 'cron-secret' })
    expect((await res.json()).thaw).toEqual({ people: 1, sent: 1, gone: 0, failed: 0 })
    expect(sent).toEqual([
      { endpoint: 'https://push.example/1', notice: { title: 'Take out of the freezer tonight', body: 'Chicken thighs, for tomorrow: Chicken curry.', url: '/recipes/week', tag: 'thaw' } },
    ])
    expect(calls.marked).toEqual(['u1 2026-12-23'])
  })

  it('run: a thaw alert already noted by another run is not sent again', async () => {
    const { call, sent } = setup({ due: [], thaw: [thawDue('u1')], alreadyMarked: true })
    expect((await (await call({ action: 'run' }, { 'x-cron-secret': 'cron-secret' })).json()).thaw).toEqual({ people: 0, sent: 0, gone: 0, failed: 0 })
    expect(sent).toEqual([])
  })

  it('“tonight, for tomorrow” is not kept until the next morning for a phone that is off', () => {
    expect(secondsKept(thawNotice('en', [{ household: null, foods: ['chicken'], meals: ['Curry'] }])!)).toBe(3 * 3600)
    expect(secondsKept(eatNotice('en'))).toBe(12 * 3600)
  })

  it.each(['due', 'dueEatReminders', 'dueThawReminders'])('run: %s failing does not stop the other alerts, and no food is logged', async (broken) => {
    const sent: string[] = []
    const lines: string[] = []
    const db = {
      checkCronSecret: async () => true,
      keys: async () => ({ publicKey: 'p', privateKey: 'k' }),
      due: async () => [{ userId: 'u1', language: 'en', daysBefore: 1, items: [milk] }],
      dueEatReminders: async () => [{ userId: 'u1', language: 'en' }],
      dueThawReminders: async () => [thawDue('u1')],
      markThawReminded: async () => true,
      subscriptions: async () => [sub(1)],
      removeSubscription: async () => undefined,
      [broken]: async () => {
        throw new Error('database says no')
      },
    } as unknown as PushDb
    const sender = { send: async (_s: Subscription, n: Notice) => (sent.push(n.tag), 'sent') } as unknown as PushSender
    const res = await handleExpiryPush(new Request('http://x', { method: 'POST', body: JSON.stringify({ action: 'run' }), headers: { 'x-cron-secret': 's' } }), { db, sender, functionUrl: null, log: (l) => lines.push(l) })
    expect(res.status).toBe(500)
    expect(sent).toHaveLength(2)
    expect(lines.join('\n')).toContain('database says no')
    expect(lines.join('\n')).not.toMatch(/Chicken|Milk/)
  })

  it('a server error still answers with CORS headers (never looks like "no connection")', async () => {
    const lines: string[] = []
    const db = { userId: async () => 'u1', keys: async () => { throw new Error('permission denied for function push_keys') } } as unknown as PushDb
    const res = await handleExpiryPush(
      new Request('http://x', { method: 'POST', body: JSON.stringify({ action: 'key' }), headers: { authorization: 'Bearer good' } }),
      { db, sender: {} as PushSender, functionUrl: null, log: (l) => lines.push(l) },
    )
    expect(res.status).toBe(500)
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    expect(await res.json()).toEqual({ error: 'server_error' })
    expect(lines).toEqual(['push: request failed: permission denied for function push_keys'])
  })

  it('refuses a body that is not JSON', async () => {
    const { calls } = setup()
    const res = await handleExpiryPush(new Request('http://x', { method: 'POST', body: '{' }), {
      db: {} as PushDb,
      sender: {} as PushSender,
      functionUrl: null,
    })
    expect(res.status).toBe(400)
    expect(calls.dueArgs).toEqual([])
  })
})

describe('expiry messages', () => {
  it('one item, in English and French', () => {
    expect(expiryNotice('en', [{ id: 'a', name: 'Milk', daysLeft: 0 }])).toEqual({
      title: 'Milk is expiring soon!',
      body: 'Expires today. Chef Popote has ideas for it.',
      url: '/alert?items=a',
      tag: 'expiry',
    })
    expect(expiryNotice('fr-CA', [{ id: 'a', name: 'Lait', daysLeft: 3 }])?.body).toBe('Expire dans 3 jours. Chef Popote a des idées.')
    expect(expiryNotice('fr-CA', [{ id: 'a', name: 'Lait', daysLeft: 1 }])?.body).toBe('Expire demain. Chef Popote a des idées.')
  })

  it('leftovers: eat them by tomorrow or freeze them; on their last day, eat them or throw them out', () => {
    expect(expiryNotice('en', [{ id: 'a', name: 'Leftovers: Chili', daysLeft: 1, leftovers: true }])).toEqual({
      title: 'Leftovers: Chili: eat by tomorrow',
      body: 'Or freeze them: they keep about 2 months.',
      url: '/alert?items=a',
      tag: 'expiry',
    })
    expect(expiryNotice('en', [{ id: 'a', name: 'Leftovers: Chili', daysLeft: 0, leftovers: true }])?.title).toBe('Leftovers: Chili: last day')
    expect(expiryNotice('fr-CA', [{ id: 'a', name: 'Restes : Chili', daysLeft: 0, leftovers: true }])).toMatchObject({
      title: 'Restes : Chili : dernier jour',
      body: 'Mangez-les aujourd’hui, sinon jetez-les.',
    })
    // With other food, the usual list.
    expect(expiryNotice('en', [{ id: 'a', name: 'Leftovers: Chili', daysLeft: 1, leftovers: true }, { id: 'b', name: 'Milk', daysLeft: 1 }])?.title).toBe('2 items expire soon')
  })

  it('leftovers say today or tomorrow only when that is true', () => {
    const at = (lang: 'en' | 'fr-CA', daysLeft: number) => expiryNotice(lang, [{ id: 'a', name: 'Chili', daysLeft, leftovers: true }])!
    expect([0, 1, 2, 7].map((d) => at('en', d).title)).toEqual(['Chili: last day', 'Chili: eat by tomorrow', 'Chili is expiring soon!', 'Chili is expiring soon!'])
    expect([0, 1, 2, 7].map((d) => at('fr-CA', d).title)).toEqual(['Chili : dernier jour', 'Chili : à manger d’ici demain', 'Chili expire bientôt !', 'Chili expire bientôt !'])
    expect(at('en', 2).body).toBe('Expires in 2 days. Chef Popote has ideas for it.')
    expect(at('fr-CA', 7).body).toBe('Expire dans 7 jours. Chef Popote a des idées.')
  })

  it('several items: a count, the first four and how many more', () => {
    const items = ['A', 'B', 'C', 'D', 'E', 'F'].map((n, i) => ({ id: n.toLowerCase(), name: n, daysLeft: i % 3 }))
    const en = expiryNotice('en', items)!
    expect(en.title).toBe('6 items expire soon')
    expect(en.body).toBe('A (today), B (tomorrow), C (in 2 days), D (today) and 2 more. Chef Popote has ideas.')
    expect(en.url).toBe('/alert?items=a,b,c,d,e,f')
    const fr = expiryNotice('fr-CA', items.slice(0, 5))!
    expect(fr.title).toBe('5 aliments expirent bientôt')
    expect(fr.body).toBe('A (aujourd’hui), B (demain), C (dans 2 jours), D (aujourd’hui) et 1 autre. Chef Popote a des idées.')
  })

  it('names the household of each item when they come from more than one', () => {
    const items = [
      { id: 'a', name: 'Milk', daysLeft: 0, household: 'Maison' },
      { id: 'b', name: 'Bread', daysLeft: 1, household: 'Chalet' },
    ]
    expect(expiryNotice('en', items)!.body).toBe('Milk (Maison, today), Bread (Chalet, tomorrow). Chef Popote has ideas.')
    expect(expiryNotice('fr-CA', items)!.body).toBe('Milk (Maison, aujourd’hui), Bread (Chalet, demain). Chef Popote a des idées.')
    // One household: no need to say which.
    expect(expiryNotice('en', items.map((i) => ({ ...i, household: 'Maison' })))!.body).toBe('Milk (today), Bread (tomorrow). Chef Popote has ideas.')
  })

  it('links at most 20 items and nothing when nothing expires', () => {
    const items = Array.from({ length: 25 }, (_, i) => ({ id: `id${i}`, name: `n${i}`, daysLeft: 1 }))
    expect(expiryNotice('en', items)!.url.split(',')).toHaveLength(20)
    expect(expiryNotice('en', [])).toBeNull()
  })

  it('the evening reminder, in English and French', () => {
    expect(eatNotice('en')).toEqual({ title: 'Did you eat anything from the inventory today?', body: 'Tap to update it.', url: '/eaten', tag: 'eat' })
    expect(eatNotice('fr-CA').title).toBe('Avez-vous mangé quelque chose de l’inventaire aujourd’hui\u00a0?')
  })

  it('the test message names the days before', () => {
    expect(testNotice('en', 0).body).toBe('Nothing expires today.')
    expect(testNotice('en', 1).body).toBe('Nothing expires today or tomorrow.')
    expect(testNotice('fr-CA', 1).body).toBe('Rien n’expire aujourd’hui ni demain.')
    expect(testNotice('fr-CA', 3)).toMatchObject({ title: 'Les alertes fonctionnent', body: 'Rien n’expire d’ici 3 jours.' })
  })
})
