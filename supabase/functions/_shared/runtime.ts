// Deno-only wiring: secrets, the Supabase client acting as the caller, and the provider.
import { createClient } from '@supabase/supabase-js'
import { FakeProvider } from './ai/fake.ts'
import { DEFAULT_TEXT_MODELS, DEFAULT_VISION_MODELS, GeminiProvider, modelList } from './ai/gemini.ts'
import type { AIProvider, InventoryContextItem } from './ai/provider.ts'
import type { Deps, UserDb } from './handlers.ts'

const env = (name: string) => Deno.env.get(name) ?? undefined

function providerFromEnv(): AIProvider | null {
  if (env('AI_PROVIDER') === 'fake') return new FakeProvider()
  const apiKey = env('GEMINI_API_KEY')
  if (!apiKey) return null
  return new GeminiProvider({
    apiKey,
    visionModels: modelList(env('GEMINI_VISION_MODELS'), DEFAULT_VISION_MODELS),
    textModels: modelList(env('GEMINI_TEXT_MODELS'), DEFAULT_TEXT_MODELS),
    log: (l) => console.log(l),
  })
}

/** The project's public key: SUPABASE_ANON_KEY, or the first of SUPABASE_PUBLISHABLE_KEYS. */
function publicKey(): string {
  const anon = env('SUPABASE_ANON_KEY')
  if (anon) return anon
  try {
    const keys = JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') ?? '{}') as Record<string, string>
    return Object.values(keys)[0] ?? ''
  } catch {
    return ''
  }
}

/** The project's secret key, for the one server-only call (refund_ai_quota). */
function secretKey(): string {
  const legacy = env('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  try {
    const keys = JSON.parse(env('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>
    return Object.values(keys)[0] ?? ''
  } catch {
    return ''
  }
}

function userDb(authorization: string): UserDb {
  const sb = createClient(env('SUPABASE_URL')!, publicKey(), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const token = authorization.replace(/^Bearer\s+/i, '')
  let user: string | null = null
  return {
    async userId() {
      const { data, error } = await sb.auth.getUser(token)
      user = error ? null : (data.user?.id ?? null)
      return user
    },
    async refundQuota(kind, amount) {
      const key = secretKey()
      if (!user || !key) throw new Error('no secret key')
      const admin = createClient(env('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } })
      const { error } = await admin.rpc('refund_ai_quota', { p_user_id: user, p_kind: kind, p_amount: amount })
      if (error) throw new Error(error.message)
    },
    async useQuota(kind, amount) {
      const { data, error } = await sb.rpc('use_ai_quota', { p_kind: kind, p_amount: amount })
      if (error) throw new Error(error.message)
      return data as number
    },
    async inventory() {
      const { data, error } = await sb
        .from('inventory_items')
        .select('id, name, canonical_name, category, quantity, unit, location')
        .is('deleted_at', null)
        .order('name')
        .limit(300)
      if (error) throw new Error(error.message)
      return (data ?? []).map(
        (r): InventoryContextItem => ({
          id: r.id,
          name: r.name,
          canonicalName: r.canonical_name,
          category: r.category,
          quantity: r.quantity === null ? null : Number(r.quantity),
          unit: r.unit,
          location: r.location,
        }),
      )
    },
  }
}

export function deps(): Deps {
  return { provider: providerFromEnv(), db: userDb, log: (l) => console.log(l) }
}
