// send-expiry-push: the morning expiry alerts (M4). Written against small interfaces so it runs
// (and is tested) the same in Deno and Node; the push service is swappable (PushSender).
//   POST {action:"key"}   signed in  → {publicKey} (made on first use)
//   POST {action:"test"}  signed in  → sends the caller's alert now, to their phones
//   POST {action:"run"}   x-cron-secret (hourly Cron job) → sends the alerts that are due, then
//                         the evening reminders ("anything eaten from the inventory?") and what to
//                         take out of the freezer for tomorrow. One of the three failing never
//                         stops the others.
// Never logs item names or push addresses.
import { CORS_HEADERS } from '../cors.ts'
import { eatNotice, expiryNotice, testNotice, thawNotice, type AlertItem, type Language, type Notice } from './messages.ts'
import { thawFoods, type ThawHousehold } from './thaw.ts'

export type VapidKeys = { publicKey: string; privateKey: string }
export type Subscription = { endpoint: string; p256dh: string; auth: string }
export type DueAlert = { userId: string; language: Language; daysBefore: number; items: AlertItem[] }
export type SendResult = 'sent' | 'gone' | 'failed'
/** today: the person's local day. */
export type DueThaw = { userId: string; language: Language; today: string; households: ThawHousehold[] }

/** The push service (Web Push with VAPID). */
export interface PushSender {
  generateKeys(): VapidKeys
  send(sub: Subscription, notice: Notice, keys: VapidKeys): Promise<SendResult>
}

/** Server-side database access (service role). */
export interface PushDb {
  /** null when the token is missing or invalid. */
  userId(authorization: string): Promise<string | null>
  checkCronSecret(secret: string): Promise<boolean>
  keys(): Promise<VapidKeys | null>
  saveKeys(keys: VapidKeys): Promise<VapidKeys>
  saveFunctionUrl(url: string): Promise<void>
  /** Marks the people it returns as checked for today, unless `userId` is given (a test). */
  due(userId?: string): Promise<DueAlert[]>
  /** People whose evening reminder is due now; marks them as reminded for today. */
  dueEatReminders(): Promise<{ userId: string; language: Language }[]>
  /** People to look at for the thaw alert now (something planned tomorrow and something frozen). */
  dueThawReminders(): Promise<DueThaw[]>
  /** Notes the day's thaw alert just before it is sent; false when it already was. */
  markThawReminded(userId: string, day: string): Promise<boolean>
  subscriptions(userId: string): Promise<Subscription[]>
  removeSubscription(endpoint: string): Promise<void>
}

export type PushDeps = { db: PushDb; sender: PushSender; functionUrl: string | null; log?: (line: string) => void }

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'content-type': 'application/json' } })
}

async function ensureKeys(deps: PushDeps): Promise<VapidKeys> {
  return (await deps.db.keys()) ?? (await deps.db.saveKeys(deps.sender.generateKeys()))
}

type Counts = Record<SendResult, number>

/** One phone gets at most this long: a push service that doesn't answer never holds up the others. */
export const SEND_DEADLINE_MS = 5000
/** People whose alerts are sent at the same time. */
const PEOPLE_AT_ONCE = 10

async function sendWithDeadline(deps: PushDeps, sub: Subscription, notice: Notice, keys: VapidKeys): Promise<SendResult> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<SendResult>((resolve) => {
    timer = setTimeout(() => {
      deps.log?.('push: send gave up (no answer in time)')
      resolve('failed')
    }, SEND_DEADLINE_MS)
  })
  try {
    return await Promise.race([deps.sender.send(sub, notice, keys), late])
  } finally {
    clearTimeout(timer)
  }
}

/** Sends to every phone of the person; forgets phones the push service says are gone. */
async function notify(deps: PushDeps, userId: string, notice: Notice, keys: VapidKeys): Promise<Counts> {
  const counts: Counts = { sent: 0, gone: 0, failed: 0 }
  const subs = await deps.db.subscriptions(userId)
  await Promise.all(
    subs.map(async (sub) => {
      const result = await sendWithDeadline(deps, sub, notice, keys)
      counts[result]++
      if (result === 'gone') await deps.db.removeSubscription(sub.endpoint)
    }),
  )
  return counts
}

/** Everyone's alerts, a few people at a time. One person's error is logged and never stops the others. */
async function notifyAll(deps: PushDeps, people: { userId: string; notice: Notice }[], keys: VapidKeys): Promise<Counts> {
  const totals: Counts = { sent: 0, gone: 0, failed: 0 }
  for (let i = 0; i < people.length; i += PEOPLE_AT_ONCE) {
    await Promise.all(
      people.slice(i, i + PEOPLE_AT_ONCE).map(async (p) => {
        try {
          const c = await notify(deps, p.userId, p.notice, keys)
          totals.sent += c.sent
          totals.gone += c.gone
          totals.failed += c.failed
        } catch (e) {
          totals.failed++
          deps.log?.(`push: one person skipped: ${(e as Error)?.message ?? String(e)}`)
        }
      }),
    )
  }
  return totals
}

/** The thaw alerts to send. One person's bad data is logged (without it) and skips only them. */
async function thawAlerts(deps: PushDeps, due: DueThaw[]): Promise<{ userId: string; notice: Notice }[]> {
  const alerts: { userId: string; notice: Notice }[] = []
  for (const d of due) {
    try {
      const entries = d.households.map((h) => ({ household: h.household, ...thawFoods(h, d.today) }))
      const notice = thawNotice(d.language, entries)
      // Nothing to take out: not noted, so a meal planned a little later is still seen.
      if (notice && (await deps.db.markThawReminded(d.userId, d.today))) alerts.push({ userId: d.userId, notice })
    } catch {
      deps.log?.('push: one person skipped: their freezer could not be checked')
    }
  }
  return alerts
}

/** The hourly run: the three kinds of alerts, each on its own. */
async function run(deps: PushDeps, keys: VapidKeys): Promise<Response> {
  let failed = false
  const part = async (name: string, send: () => Promise<void>) => {
    try {
      await send()
    } catch (e) {
      failed = true
      deps.log?.(`push run: ${name} failed: ${(e as Error)?.message ?? String(e)}`)
    }
  }
  const none = () => ({ people: 0, sent: 0, gone: 0, failed: 0 })
  let totals = none()
  let eat = none()
  let thaw = none()
  await part('morning alerts', async () => {
    const due = await deps.db.due()
    const morning = due.flatMap((d) => {
      const notice = expiryNotice(d.language, d.items)
      return notice ? [{ userId: d.userId, notice }] : []
    })
    totals = { people: morning.length, ...(await notifyAll(deps, morning, keys)) }
    deps.log?.(`push run: ${due.length} checked, ${totals.people} with food expiring, ${totals.sent} sent, ${totals.gone} gone, ${totals.failed} failed`)
  })
  await part('evening reminders', async () => {
    const evening = (await deps.db.dueEatReminders()).map((r) => ({ userId: r.userId, notice: eatNotice(r.language) }))
    eat = { people: evening.length, ...(await notifyAll(deps, evening, keys)) }
    if (evening.length) deps.log?.(`push run: ${eat.people} evening reminders, ${eat.sent} sent, ${eat.gone} gone, ${eat.failed} failed`)
  })
  await part('thaw alerts', async () => {
    const alerts = await thawAlerts(deps, await deps.db.dueThawReminders())
    thaw = { people: alerts.length, ...(await notifyAll(deps, alerts, keys)) }
    if (alerts.length) deps.log?.(`push run: ${thaw.people} thaw alerts, ${thaw.sent} sent, ${thaw.gone} gone, ${thaw.failed} failed`)
  })
  return failed ? json(500, { error: 'server_error' }) : json(200, { ...totals, eat, thaw })
}

/**
 * Never lets an error escape: an uncaught error would come back without the CORS headers, and
 * the browser would report it as "no connection". Logs the error (database or push errors carry
 * no item names), answers 500 server_error.
 */
export async function handleExpiryPush(req: Request, deps: PushDeps): Promise<Response> {
  try {
    return await handle(req, deps)
  } catch (e) {
    deps.log?.(`push: request failed: ${(e as Error)?.message ?? String(e)}`)
    return json(500, { error: 'server_error' })
  }
}

async function handle(req: Request, deps: PushDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })
  if (req.method !== 'POST') return json(405, { error: 'bad_request' })
  let action: unknown
  try {
    action = ((await req.json()) as { action?: unknown })?.action
  } catch {
    return json(400, { error: 'bad_request' })
  }
  if (action === 'run') {
    const secret = req.headers.get('x-cron-secret') ?? ''
    if (!secret || !(await deps.db.checkCronSecret(secret))) return json(401, { error: 'not_authenticated' })
    return run(deps, await ensureKeys(deps))
  }

  if (action !== 'key' && action !== 'test') return json(400, { error: 'bad_request' })
  const authorization = req.headers.get('authorization') ?? ''
  const userId = /^Bearer\s+\S+/.test(authorization) ? await deps.db.userId(authorization) : null
  if (!userId) return json(401, { error: 'not_authenticated' })
  // Tells the hourly Cron job where this function lives (the database cannot know the project's URL).
  if (deps.functionUrl) {
    await deps.db.saveFunctionUrl(deps.functionUrl).catch(() => deps.log?.('push: could not save the function address'))
  }
  const keys = await ensureKeys(deps)
  if (action === 'key') return json(200, { publicKey: keys.publicKey })

  const [mine] = await deps.db.due(userId)
  if (!mine) return json(409, { error: 'no_subscription' })
  const notice = expiryNotice(mine.language, mine.items) ?? testNotice(mine.language, mine.daysBefore)
  const c = await notify(deps, userId, notice, keys)
  return json(200, c)
}
