// Deno-only wiring: secrets, the Supabase client acting as the caller, and the provider.
import { createClient } from '@supabase/supabase-js'
import { FakeProvider } from './ai/fake.ts'
import { DEFAULT_SEARCH_MODELS, DEFAULT_TEXT_MODELS, DEFAULT_VISION_MODELS, GeminiProvider, modelList } from './ai/gemini.ts'
import type { AIProvider, InventoryContextItem } from './ai/provider.ts'
import { FallbackProvider } from './ai/fallback.ts'
import { DEFAULT_WORKERS_TEXT_MODELS, DEFAULT_WORKERS_VISION_MODELS, WorkersAIProvider } from './ai/workers.ts'
import type { Recipe } from './ai/recipes/normalize.ts'
import type { Deps, UserDb } from './handlers.ts'
import { MAX_DISLIKED, type RecipeDb, type RecipeDeps } from './recipes/handler.ts'
import { publicKey, secretKey } from './keys.ts'

const env = (name: string) => Deno.env.get(name) ?? undefined

function providerFromEnv(): AIProvider | null {
  if (env('AI_PROVIDER') === 'fake') return new FakeProvider()
  const apiKey = env('GEMINI_API_KEY')
  if (!apiKey) return null
  const gemini = new GeminiProvider({
    apiKey,
    visionModels: modelList(env('GEMINI_VISION_MODELS'), DEFAULT_VISION_MODELS),
    textModels: modelList(env('GEMINI_TEXT_MODELS'), DEFAULT_TEXT_MODELS),
    recipeModels: modelList(env('GEMINI_RECIPE_MODELS'), modelList(env('GEMINI_TEXT_MODELS'), DEFAULT_TEXT_MODELS)),
    searchModels: modelList(env('GEMINI_SEARCH_MODELS'), DEFAULT_SEARCH_MODELS),
    log: (l) => console.log(l),
  })
  // The second AI (Cloudflare Workers AI), when its two secrets are set: used only when Gemini is busy or down.
  const accountId = env('CLOUDFLARE_ACCOUNT_ID')
  const apiToken = env('CLOUDFLARE_API_TOKEN')
  if (!accountId || !apiToken) return gemini
  const workers = new WorkersAIProvider({
    accountId,
    apiToken,
    visionModels: modelList(env('WORKERS_AI_VISION_MODELS'), DEFAULT_WORKERS_VISION_MODELS),
    textModels: modelList(env('WORKERS_AI_TEXT_MODELS'), DEFAULT_WORKERS_TEXT_MODELS),
    log: (l) => console.log(l),
  })
  return new FallbackProvider(gemini, workers, { log: (l) => console.log(l) })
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
    async refundQuota(kind, amount, householdId) {
      const key = secretKey()
      if (!user || !key) throw new Error('no secret key')
      const admin = createClient(env('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } })
      const { error } = await admin.rpc('refund_ai_quota', { p_user_id: user, p_kind: kind, p_amount: amount, p_household_id: householdId ?? null })
      if (error) throw new Error(error.message)
    },
    async useQuota(kind, amount, householdId) {
      const { data, error } = await sb.rpc('use_ai_quota', { p_kind: kind, p_amount: amount, p_household_id: householdId ?? null })
      if (error) throw new Error(error.message)
      return data as number
    },
    async inventory(householdId) {
      let query = sb
        .from('inventory_items')
        .select('id, name, canonical_name, category, quantity, unit, location')
        .is('deleted_at', null)
      if (householdId) query = query.eq('household_id', householdId)
      const { data, error } = await query.order('name').limit(300)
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
    async foodLanguage(householdId) {
      // Without an id the caller has one household (useQuota checked), the only row they can read.
      let query = sb.from('households').select('language')
      if (householdId) query = query.eq('id', householdId)
      const { data, error } = await query.limit(1).single()
      if (error) throw new Error(error.message)
      return data.language === 'en' ? 'en' : 'fr-CA'
    },
  }
}

export function deps(): Deps {
  return { provider: providerFromEnv(), db: userDb, log: (l) => console.log(l) }
}

/** The caller's client (RLS applies) and, for refunds only, the server key. */
function clients(authorization: string) {
  const sb = createClient(env('SUPABASE_URL')!, publicKey(), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const admin = () => {
    const key = secretKey()
    if (!key) throw new Error('no secret key')
    return createClient(env('SUPABASE_URL')!, key, { auth: { persistSession: false, autoRefreshToken: false } })
  }
  return { sb, admin, token: authorization.replace(/^Bearer\s+/i, '') }
}

function recipeDb(authorization: string): RecipeDb {
  const { sb, admin, token } = clients(authorization)
  let user: string | null = null
  const check = <T>(r: { data: T; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message)
    return r.data
  }
  return {
    async userId() {
      const { data, error } = await sb.auth.getUser(token)
      user = error ? null : (data.user?.id ?? null)
      return user
    },
    async context(wanted) {
      let query = sb.from('household_members').select('household_id').eq('user_id', user!)
      if (wanted) query = query.eq('household_id', wanted)
      const members = check(await query.limit(2)) ?? []
      if (members.length === 0) return null
      if (members.length > 1) return 'choose_household'
      const householdId = members[0].household_id as string
      const [household, items, hidden, sites, favorites, disliked] = await Promise.all([
        sb.from('households').select('dietary_preference, language').eq('id', householdId).single(),
        sb.from('inventory_items')
          .select('id, name, canonical_name, quantity, unit, location, expires_on, expiry_estimated, category')
          .eq('household_id', householdId).is('deleted_at', null).neq('status', 'used_up')
          .order('expires_on', { ascending: true, nullsFirst: false }).limit(300),
        sb.from('hidden_recipes').select('title').eq('household_id', householdId).order('created_at', { ascending: false }).limit(500),
        sb.from('recipe_sites').select('name, domain').eq('household_id', householdId).order('name'),
        sb.from('saved_recipes').select('title, source_site').eq('household_id', householdId).eq('starred', true)
          .order('updated_at', { ascending: false }).limit(20),
        sb.from('disliked_foods').select('name').eq('household_id', householdId).order('created_at').order('name_key').limit(MAX_DISLIKED),
      ])
      return {
        householdId,
        dietaryPreference: (check(household) as { dietary_preference: string | null }).dietary_preference,
        foodLanguage: (check(household) as { language: string }).language === 'en' ? 'en' : 'fr-CA',
        disliked: (check(disliked) ?? []).map((d) => d.name as string),
        inventory: (check(items) ?? []).map((r) => ({
          id: r.id,
          name: r.name,
          canonicalName: r.canonical_name,
          quantity: r.quantity === null ? null : Number(r.quantity),
          unit: r.unit,
          location: r.location,
          expiresOn: r.expires_on,
          estimated: r.expiry_estimated,
          category: r.category,
        })),
        hiddenTitles: (check(hidden) ?? []).map((h) => h.title as string),
        sites: (check(sites) ?? []) as { name: string; domain: string }[],
        favorites: (check(favorites) ?? []).map((f) => ({ title: f.title as string, site: (f.source_site as string | null) ?? null })),
      }
    },
    async kept(householdId, key) {
      const row = check(await sb.from('recipe_suggestions').select('day, language, recipes, inventory_ids')
        .eq('household_id', householdId).eq('cache_key', key).maybeSingle())
      return row ? { day: row.day, language: row.language, recipes: row.recipes as Recipe[], inventoryIds: row.inventory_ids ?? [] } : null
    },
    async keep(householdId, key, a) {
      check(await sb.from('recipe_suggestions').upsert({
        household_id: householdId, cache_key: key, day: a.day, language: a.language, recipes: a.recipes, inventory_ids: a.inventoryIds,
      }))
    },
    async useRecipeQuota(householdId, kind = 'recipe', amount = 1) {
      return check(await sb.rpc('use_ai_quota', { p_kind: kind, p_amount: amount, p_household_id: householdId })) as number
    },
    async refundRecipeQuota(householdId, kind = 'recipe', amount = 1) {
      check(await admin().rpc('refund_ai_quota', { p_user_id: user, p_kind: kind, p_amount: amount, p_household_id: householdId }))
    },
    async useWebSearch(householdId, perHousehold, project) {
      return check(await sb.rpc('use_web_search', { p_household_limit: perHousehold, p_project_limit: project, p_household_id: householdId })) === true
    },
    async refundWebSearch(householdId) {
      check(await admin().rpc('refund_web_search', { p_user_id: user, p_household_id: householdId }))
    },
  }
}

export function recipeDeps(): RecipeDeps {
  // Supabase's runtime: work still running after the response is not cut off.
  const { EdgeRuntime } = globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }
  const background = EdgeRuntime?.waitUntil ? (p: Promise<unknown>) => EdgeRuntime.waitUntil!(p) : undefined
  return { provider: providerFromEnv(), db: recipeDb, log: (l) => console.log(l), background }
}
