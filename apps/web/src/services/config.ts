import { createSupabaseServices } from './supabase'
import type { Services } from './types'

/**
 * Builds the real services from build-time settings. Returns null when the app was built
 * without them, so the UI can say so instead of crashing.
 * VITE_SUPABASE_PUBLISHABLE_KEY is public by design: Row-Level Security protects the data.
 */
export function servicesFromEnv(): Services | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
  if (!url || !key) return null
  return createSupabaseServices(url, key)
}
