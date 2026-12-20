// send-expiry-push: the morning expiry alerts (M4). Written against small interfaces so it runs
// (and is tested) the same in Deno and Node; the push service is swappable (PushSender).
//   POST {action:"key"}   signed in  → {publicKey} (made on first use)
//   POST {action:"test"}  signed in  → sends the caller's alert now, to their phones
//   POST {action:"run"}   x-cron-secret (hourly Cron job) → sends the alerts that are due, then
//                         the evening reminders ("anything eaten from the inventory?")
// Never logs item names or push addresses.
import { CORS_HEADERS } from '../cors.ts'
import { eatNotice, expiryNotice, testNotice, type AlertItem, type Language, type Notice } from './messages.ts'

export type VapidKeys = { publicKey: string; privateKey: string }
export type Subscription = { endpoint: string; p256dh: string; auth: string }
export type DueAlert = { userId: string; language: Language; daysBefore: number; items: AlertItem[] }
export type SendResult = 'sent' | 'gone' | 'failed'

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

/** Sends to every phone of the person; forgets phones the push service says are gone. */
async function notify(deps: PushDeps, userId: string, notice: Notice, keys: VapidKeys) {
  const counts = { sent: 0, gone: 0, failed: 0 }
  for (const sub of await deps.db.subscriptions(userId)) {
    const result = await deps.sender.send(sub, notice, keys)
    counts[result]++
    if (result === 'gone') await deps.db.removeSubscription(sub.endpoint)
  }
  return counts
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
    const keys = await ensureKeys(deps)
    const due = await deps.db.due()
    const totals = { people: 0, sent: 0, gone: 0, failed: 0 }
    for (const d of due) {
      const notice = expiryNotice(d.language, d.items)
      if (!notice) continue
      totals.people++
      const c = await notify(deps, d.userId, notice, keys)
      totals.sent += c.sent
      totals.gone += c.gone
      totals.failed += c.failed
    }
    deps.log?.(`push run: ${due.length} checked, ${totals.people} with food expiring, ${totals.sent} sent, ${totals.gone} gone, ${totals.failed} failed`)
    const evening = await deps.db.dueEatReminders()
    const eat = { people: evening.length, sent: 0, gone: 0, failed: 0 }
    for (const r of evening) {
      const c = await notify(deps, r.userId, eatNotice(r.language), keys)
      eat.sent += c.sent
      eat.gone += c.gone
      eat.failed += c.failed
    }
    if (evening.length) deps.log?.(`push run: ${eat.people} evening reminders, ${eat.sent} sent, ${eat.gone} gone, ${eat.failed} failed`)
    return json(200, { ...totals, eat })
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
