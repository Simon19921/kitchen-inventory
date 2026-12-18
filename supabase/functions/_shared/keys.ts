// The project's API keys as Supabase gives them to Edge Functions (Deno only).
const env = (name: string) => Deno.env.get(name) ?? undefined

/** The project's public key: SUPABASE_ANON_KEY, or the first of SUPABASE_PUBLISHABLE_KEYS. */
export function publicKey(): string {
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
export function secretKey(): string {
  const legacy = env('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  try {
    const keys = JSON.parse(env('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>
    return Object.values(keys)[0] ?? ''
  } catch {
    return ''
  }
}
