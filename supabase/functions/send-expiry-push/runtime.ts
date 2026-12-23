// Deno-only wiring for send-expiry-push: the service-role database client and the Web Push sender.
import { createClient } from '@supabase/supabase-js'
import type { DueAlert, DueThaw, PushDb, PushDeps } from '../_shared/push/handler.ts'
import type { Language } from '../_shared/push/messages.ts'
import { webPushSender } from '../_shared/push/webpush.ts'
import { publicKey, secretKey } from '../_shared/keys.ts'

const env = (name: string) => Deno.env.get(name) || undefined
const APP_URL = 'https://kitchen-inventory.simon-charbonneau.workers.dev'

type KeyRow = { public_key: string; private_key: string }
type DueRow = { user_id: string; language: string; days_before: number; items: DueAlert['items'] }

function check<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message)
  return data
}

function db(): PushDb {
  const url = env('SUPABASE_URL')!
  const options = { auth: { persistSession: false, autoRefreshToken: false } }
  const admin = createClient(url, secretKey(), options)
  const keysOf = (rows: KeyRow[] | null) => (rows?.[0] ? { publicKey: rows[0].public_key, privateKey: rows[0].private_key } : null)
  return {
    async userId(authorization) {
      const { data, error } = await createClient(url, publicKey(), options).auth.getUser(authorization.replace(/^Bearer\s+/i, ''))
      return error ? null : (data.user?.id ?? null)
    },
    async checkCronSecret(secret) {
      return check(await admin.rpc('check_expiry_cron_secret', { p_secret: secret })) === true
    },
    async keys() {
      return keysOf(check(await admin.rpc('push_keys')) as KeyRow[])
    },
    async saveKeys(keys) {
      const saved = keysOf(check(await admin.rpc('save_push_keys', { p_public: keys.publicKey, p_private: keys.privateKey })) as KeyRow[])
      if (!saved) throw new Error('push keys not saved')
      return saved
    },
    async saveFunctionUrl(functionUrl) {
      check(await admin.rpc('save_expiry_function_url', { p_url: functionUrl }))
    },
    async due(userId) {
      const rows = check(await admin.rpc('due_expiry_alerts', userId ? { p_user: userId } : {})) as DueRow[]
      return (rows ?? []).map((r) => ({
        userId: r.user_id,
        language: (r.language === 'fr-CA' ? 'fr-CA' : 'en') as Language,
        daysBefore: r.days_before,
        items: r.items ?? [],
      }))
    },
    async dueEatReminders() {
      const rows = check(await admin.rpc('due_eat_reminders')) as { user_id: string; language: string }[]
      return (rows ?? []).map((r) => ({ userId: r.user_id, language: (r.language === 'fr-CA' ? 'fr-CA' : 'en') as Language }))
    },
    async dueThawReminders() {
      const rows = check(await admin.rpc('due_thaw_reminders')) as { user_id: string; language: string; local_day: string; households: DueThaw['households'] }[]
      return (rows ?? []).map((r) => ({
        userId: r.user_id,
        language: (r.language === 'fr-CA' ? 'fr-CA' : 'en') as Language,
        today: r.local_day,
        households: r.households ?? [],
      }))
    },
    async markThawReminded(userId, day) {
      return check(await admin.rpc('mark_thaw_reminded', { p_user: userId, p_day: day })) === true
    },
    async subscriptions(userId) {
      return (check(await admin.rpc('push_addresses_of', { p_user: userId })) as { endpoint: string; p256dh: string; auth: string }[]) ?? []
    },
    async removeSubscription(endpoint) {
      check(await admin.rpc('forget_push_address', { p_endpoint: endpoint }))
    },
  }
}

export function pushDeps(): PushDeps {
  const log = (l: string) => console.log(l)
  // Locally SUPABASE_URL is the stack's inside address (http://kong:8000), which the database reaches too.
  const base = env('SUPABASE_URL')
  return {
    db: db(),
    sender: webPushSender(env('PUSH_SUBJECT') ?? APP_URL, log),
    functionUrl: base ? `${base.replace(/\/$/, '')}/functions/v1/send-expiry-push` : null,
    log,
  }
}
