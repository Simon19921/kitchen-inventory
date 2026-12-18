import {
  FunctionsFetchError,
  FunctionsHttpError,
  createClient,
  isAuthRetryableFetchError,
  type AuthError,
  type PostgrestError,
  type RealtimeChannel,
  type Session as SbSession,
  type SupabaseClient,
} from '@supabase/supabase-js'
import {
  ServiceError,
  type AuthService,
  type Household,
  type HouseholdService,
  type InventoryItem,
  type InventoryService,
  type AIService,
  type ProposedChange,
  type ProposedItem,
  type ServiceErrorCode,
  type Invite,
  type InviteKind,
  type ItemPatch,
  type Language,
  type Member,
  type NewItem,
  type ProfileService,
  type PushService,
  type PushTestResult,
  type Services,
  type Session,
} from './types'

type HouseholdRow = { id: string; name: string; dietary_preference: string | null }
type InviteRow = { code: string; expires_at: string }
type ItemRow = {
  id: string
  household_id: string
  name: string
  canonical_name: string | null
  category: InventoryItem['category']
  quantity: number | string | null
  unit: string | null
  location: InventoryItem['location']
  added_at: string
  expires_on: string | null
  expiry_estimated: boolean
  status: InventoryItem['status']
  confirmed: boolean
  updated_at: string
  deleted_at: string | null
}

const ITEM_COLUMNS =
  'id, household_id, name, canonical_name, category, quantity, unit, location, added_at, expires_on, expiry_estimated, status, confirmed, updated_at, deleted_at'

const KNOWN_DB_ERRORS = ['already_in_household', 'invalid_invite', 'not_in_household', 'not_owner', 'too_many_invites'] as const

/** Last signed-in identity, so the app can open offline after the access token expired. */
const LAST_SESSION_KEY = 'lastSession'

/** Turns Supabase, network and database errors into the app's error codes (exported for tests). */
export function toServiceError(err: AuthError | PostgrestError | Error | null | unknown): ServiceError {
  if (err instanceof ServiceError) return err
  const e = (err ?? {}) as { message?: string; code?: string; status?: number; name?: string }
  const message = e.message ?? ''
  if (e.name === 'AuthRetryableFetchError' || /Failed to fetch|NetworkError|Load failed/i.test(message)) {
    return new ServiceError('network', message)
  }
  const known = KNOWN_DB_ERRORS.find((k) => message === k)
  if (known) return new ServiceError(known)
  if (e.status === 429 || /rate[ _]?limit/i.test(`${e.code ?? ''} ${message}`)) return new ServiceError('rate_limited', message)
  if (/not authorized/i.test(message)) return new ServiceError('email_not_allowed', message)
  if (e.code === 'email_address_invalid' || /invalid.*email|email.*invalid/i.test(message)) {
    return new ServiceError('invalid_email', message)
  }
  // Only a sign-in code Supabase refused; other "invalid …" errors (database input) stay unknown.
  if (e.code === 'otp_expired' || /token has expired or is invalid|invalid (otp|token)/i.test(message)) {
    return new ServiceError('invalid_code', message)
  }
  return new ServiceError('unknown', message)
}

function toHousehold(r: HouseholdRow): Household {
  return { id: r.id, name: r.name, dietaryPreference: r.dietary_preference }
}

function toInvite(r: InviteRow): Invite {
  return { code: r.code, expiresAt: new Date(r.expires_at) }
}

function toItem(r: ItemRow): InventoryItem {
  return {
    id: r.id,
    householdId: r.household_id,
    name: r.name,
    canonicalName: r.canonical_name,
    category: r.category,
    quantity: r.quantity === null ? null : Number(r.quantity),
    unit: r.unit,
    location: r.location,
    addedAt: r.added_at,
    expiresOn: r.expires_on,
    expiryEstimated: r.expiry_estimated,
    status: r.status,
    confirmed: r.confirmed,
    updatedAt: r.updated_at,
  }
}

function toItemColumns(i: ItemPatch) {
  const row: Record<string, unknown> = {}
  if (i.name !== undefined) row.name = i.name.trim()
  if (i.canonicalName !== undefined) row.canonical_name = i.canonicalName?.trim().toLowerCase() || null
  if (i.category !== undefined) row.category = i.category
  if (i.quantity !== undefined) row.quantity = i.quantity
  if (i.unit !== undefined) row.unit = i.unit?.trim() || null
  if (i.location !== undefined) row.location = i.location
  if (i.expiresOn !== undefined) row.expires_on = i.expiresOn
  if (i.expiryEstimated !== undefined) row.expiry_estimated = i.expiryEstimated
  if (i.status !== undefined) row.status = i.status
  return row
}

function toSession(s: SbSession): Session {
  return { userId: s.user.id, email: s.user.email ?? '', anonymous: s.user.is_anonymous === true }
}

function rememberSession(s: Session | null) {
  try {
    if (s) localStorage.setItem(LAST_SESSION_KEY, JSON.stringify(s))
    else localStorage.removeItem(LAST_SESSION_KEY)
  } catch {
    // Storage full or blocked: offline start just won't work.
  }
}

function lastSession(): Session | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_SESSION_KEY) ?? 'null') as Session | null
    return v?.userId ? { ...v, anonymous: v.anonymous === true } : null
  } catch {
    return null
  }
}

export function createSupabaseServices(url: string, publishableKey: string): Services {
  const sb: SupabaseClient = createClient(url, publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  })

  async function uid(): Promise<string> {
    const { data } = await sb.auth.getSession()
    if (!data.session) throw new ServiceError('unknown', 'not signed in')
    return data.session.user.id
  }

  const auth: AuthService = {
    async getSession() {
      // Offline with an expired access token, the library retries the refresh for about
      // 30 s before answering. A known identity lets the app open from its cache meanwhile.
      const known = lastSession()
      if (known && !navigator.onLine) return known
      const pending = sb.auth.getSession()
      const result = known
        ? await Promise.race([pending, new Promise<null>((r) => setTimeout(() => r(null), 5000))])
        : await pending
      if (!result) return known
      const { data, error } = result
      if (data.session) {
        const s = toSession(data.session)
        rememberSession(s)
        return s
      }
      // Offline with an expired access token: the library keeps the stored session and
      // refreshes it once back online. Stay signed in meanwhile (cached data, read-only).
      if (error && isAuthRetryableFetchError(error)) return lastSession()
      return null
    },
    onSessionChange(cb) {
      const { data } = sb.auth.onAuthStateChange((event, s) => {
        // The initial state comes from getSession(), which also handles the offline case.
        if (event === 'INITIAL_SESSION') return
        const session = s ? toSession(s) : null
        rememberSession(session)
        cb(session)
      })
      return () => data.subscription.unsubscribe()
    },
    async sendSignInEmail(email: string, language: Language) {
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}/`,
          data: { preferred_language: language },
        },
      })
      if (error) throw toServiceError(error)
    },
    async verifyCode(email: string, code: string) {
      const { error } = await sb.auth.verifyOtp({ email, token: code, type: 'email' })
      if (error) throw toServiceError(error)
    },
    async signInAsGuest(language) {
      const { error } = await sb.auth.signInAnonymously({ options: { data: { preferred_language: language } } })
      if (error) throw toServiceError(error)
    },
    async addEmail(email, language) {
      const { error } = await sb.auth.updateUser(
        { email, data: { preferred_language: language } },
        { emailRedirectTo: `${window.location.origin}/` },
      )
      if (error) throw (error as { code?: string }).code === 'email_exists' ? new ServiceError('email_taken') : toServiceError(error)
    },
    async confirmEmail(email, code) {
      const { error } = await sb.auth.verifyOtp({ email, token: code, type: 'email_change' })
      if (error) throw toServiceError(error)
      // The access token still says "guest" until it is refreshed.
      await sb.auth.refreshSession()
    },
    async signOut() {
      const { error } = await sb.auth.signOut()
      if (error) throw toServiceError(error)
    },
  }

  const households: HouseholdService = {
    async getMine() {
      const me = await uid()
      const mine = await sb.from('household_members').select('household_id').eq('user_id', me).maybeSingle()
      if (mine.error) throw toServiceError(mine.error)
      if (!mine.data) return null
      const householdId = mine.data.household_id as string

      const [h, m] = await Promise.all([
        sb.from('households').select('id, name, dietary_preference').eq('id', householdId).single(),
        sb
          .from('household_members')
          .select('user_id, role, joined_at, profiles(display_name)')
          .eq('household_id', householdId)
          .order('joined_at'),
      ])
      if (h.error) throw toServiceError(h.error)
      if (m.error) throw toServiceError(m.error)
      const members: Member[] = (m.data as unknown as Array<{
        user_id: string
        role: 'owner' | 'member'
        profiles: { display_name: string } | null
      }>).map((r) => ({ userId: r.user_id, role: r.role, displayName: r.profiles?.display_name ?? '' }))
      return { household: toHousehold(h.data as HouseholdRow), members }
    },
    async create(name: string, code: string) {
      const { data, error } = await sb.rpc('create_household', { p_name: name, p_code: code })
      if (error) throw toServiceError(error)
      return toHousehold(data as HouseholdRow)
    },
    async join(code: string) {
      const { data, error } = await sb.rpc('join_household', { p_code: code })
      if (error) throw toServiceError(error)
      return toHousehold(data as HouseholdRow)
    },
    async inviteKind(code: string) {
      const { data, error } = await sb.rpc('invite_kind', { p_code: code })
      if (error) throw toServiceError(error)
      return (data as InviteKind | null) ?? null
    },
    async createInvite() {
      const { data, error } = await sb.rpc('create_invite')
      if (error) throw toServiceError(error)
      return toInvite(data as InviteRow)
    },
    async createAppInvite() {
      const { data, error } = await sb.rpc('create_app_invite')
      if (error) throw toServiceError(error)
      return toInvite(data as InviteRow)
    },
    async revokeInvite(code: string) {
      // Row-Level Security limits this to codes of the caller's own household.
      const { error } = await sb.from('invite_codes').delete().eq('code', code).eq('used', false)
      if (error) throw toServiceError(error)
    },
    async getActiveInvite() {
      const { data, error } = await sb
        .from('invite_codes')
        .select('code, expires_at')
        .eq('kind', 'join')
        .eq('used', false)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw toServiceError(error)
      return data ? toInvite(data as InviteRow) : null
    },
    async update(id, patch) {
      const row: Record<string, unknown> = {}
      if (patch.name !== undefined) row.name = patch.name.trim()
      if (patch.dietaryPreference !== undefined) row.dietary_preference = patch.dietaryPreference?.trim() || null
      const { data, error } = await sb.from('households').update(row).eq('id', id).select('id, name, dietary_preference').single()
      if (error) throw toServiceError(error)
      return toHousehold(data as HouseholdRow)
    },
    async leave() {
      const { error } = await sb.rpc('leave_household')
      if (error) throw toServiceError(error)
    },
    async removeMember(userId) {
      const { error } = await sb.rpc('remove_member', { p_user_id: userId })
      if (error) throw toServiceError(error)
    },
  }

  const profiles: ProfileService = {
    async getMine() {
      const me = await uid()
      const { data, error } = await sb
        .from('profiles')
        .select('id, display_name, preferred_language, units, time_zone, notify_time, notify_days_before')
        .eq('id', me)
        .single()
      if (error) throw toServiceError(error)
      return {
        id: data.id,
        displayName: data.display_name,
        preferredLanguage: data.preferred_language,
        units: data.units,
        timeZone: data.time_zone,
        notifyTime: String(data.notify_time ?? '08:00').slice(0, 5),
        notifyDaysBefore: data.notify_days_before,
      }
    },
    async update(patch) {
      const me = await uid()
      const row: Record<string, unknown> = {}
      if (patch.preferredLanguage !== undefined) row.preferred_language = patch.preferredLanguage
      if (patch.units !== undefined) row.units = patch.units
      if (patch.timeZone !== undefined) row.time_zone = patch.timeZone
      if (patch.notifyTime !== undefined) row.notify_time = patch.notifyTime
      if (patch.notifyDaysBefore !== undefined) row.notify_days_before = patch.notifyDaysBefore
      const { error } = await sb.from('profiles').update(row).eq('id', me)
      if (error) throw toServiceError(error)
    },
    async updateDisplayName(name: string) {
      const me = await uid()
      const { error } = await sb.from('profiles').update({ display_name: name.trim() }).eq('id', me)
      if (error) throw toServiceError(error)
    },
  }

  const inventory: InventoryService = {
    async list(householdId) {
      const { data, error } = await sb
        .from('inventory_items')
        .select(ITEM_COLUMNS)
        .eq('household_id', householdId)
        .is('deleted_at', null)
      if (error) throw toServiceError(error)
      return (data as ItemRow[]).map(toItem)
    },
    async add(householdId, item: NewItem) {
      const { data, error } = await sb
        .from('inventory_items')
        .insert({ household_id: householdId, ...toItemColumns(item) })
        .select(ITEM_COLUMNS)
        .single()
      if (error) throw toServiceError(error)
      return toItem(data as ItemRow)
    },
    async update(id, patch) {
      const { data, error } = await sb.from('inventory_items').update(toItemColumns(patch)).eq('id', id).select(ITEM_COLUMNS).single()
      if (error) throw toServiceError(error)
      return toItem(data as ItemRow)
    },
    async remove(id) {
      // Soft delete: Realtime applies RLS to updates, not to deletes (see the M2 migration).
      const { error } = await sb.from('inventory_items').update({ deleted_at: new Date().toISOString() }).eq('id', id)
      if (error) throw toServiceError(error)
    },
    async clearLocation(householdId, location) {
      // One soft-delete UPDATE: all or nothing. RLS limits it to the user's own household.
      const { data, error } = await sb
        .from('inventory_items')
        .update({ deleted_at: new Date().toISOString() })
        .eq('household_id', householdId)
        .eq('location', location)
        .is('deleted_at', null)
        .select('id')
      if (error) throw toServiceError(error)
      return (data as { id: string }[]).map((r) => r.id)
    },
    async restore(ids) {
      const restored: InventoryItem[] = []
      // Chunks keep the request URL short (ids go in the query string).
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await sb
          .from('inventory_items')
          .update({ deleted_at: null })
          .in('id', ids.slice(i, i + 100))
          .select(ITEM_COLUMNS)
        if (error) throw toServiceError(error)
        restored.push(...(data as ItemRow[]).map(toItem))
      }
      return restored
    },
    subscribe(householdId, onChange, onStatus) {
      let channel: RealtimeChannel | null = null
      let retry: ReturnType<typeof setTimeout> | undefined
      let stopped = false

      const start = () => {
        if (stopped) return
        const ch = sb.channel(`inventory:${householdId}:${crypto.randomUUID()}`)
        channel = ch
        ch.on<ItemRow>(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'inventory_items', filter: `household_id=eq.${householdId}` },
          (p) => {
            if (p.eventType === 'DELETE') {
              if (p.old.id) onChange({ type: 'remove', id: p.old.id })
            } else if (p.new.deleted_at) {
              onChange({ type: 'remove', id: p.new.id })
            } else {
              onChange({ type: 'upsert', item: toItem(p.new) })
            }
          },
        )
          // Fires once the database subscription is in place, including after a reconnect.
          .on('system', {}, (msg: { extension?: string; status?: string }) => {
            if (channel === ch && msg.extension === 'postgres_changes' && msg.status === 'ok') onStatus('live')
          })
          .subscribe((status) => {
            if (channel !== ch || stopped) return
            if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
              // Rebuild the channel ourselves: after a dropped connection (phone asleep,
              // network change) the built-in rejoin can take a long time.
              onStatus('reconnecting')
              channel = null
              void sb.removeChannel(ch)
              clearTimeout(retry)
              retry = setTimeout(start, 3000)
            }
          })
      }

      void sb.realtime.setAuth().finally(start)
      return () => {
        stopped = true
        clearTimeout(retry)
        if (channel) void sb.removeChannel(channel)
        channel = null
      }
    },
  }

  /** Calls an Edge Function; its error codes become ServiceErrors the screens can explain. */
  async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
    const { data, error } = await sb.functions.invoke<T>(name, { body })
    if (!error) return data as T
    if (error instanceof FunctionsFetchError) throw new ServiceError('network', error.message)
    if (error instanceof FunctionsHttpError) {
      const payload = (await (error.context as Response).json().catch(() => ({}))) as { error?: string }
      const known: ServiceErrorCode[] = ['household_limit', 'ai_busy', 'ai_unavailable', 'ai_bad_output', 'not_in_household', 'no_subscription']
      const code = known.find((k) => k === payload.error)
      throw new ServiceError(code ?? 'unknown', payload.error)
    }
    throw toServiceError(error)
  }

  const ai: AIService = {
    async analyzePhotos(photos, language) {
      const r = await callFunction<{ items: ProposedItem[]; used: number; limit: number }>('analyze-photo', {
        photos: photos.map((p) => ({ data: p.jpegBase64, location: p.location })),
        language,
      })
      return { items: r.items, usage: { used: r.used, limit: r.limit } }
    },
    async parseText(text, language) {
      const r = await callFunction<{ changes: ProposedChange[]; used: number; limit: number }>('parse-text-update', { text, language })
      return { changes: r.changes, usage: { used: r.used, limit: r.limit } }
    },
  }

  const push: PushService = {
    async publicKey() {
      return (await callFunction<{ publicKey: string }>('send-expiry-push', { action: 'key' })).publicKey
    },
    async save(a) {
      const { error } = await sb.rpc('save_push_subscription', { p_endpoint: a.endpoint, p_p256dh: a.p256dh, p_auth: a.auth })
      if (error) throw toServiceError(error)
    },
    async remove(endpoint) {
      const { error } = await sb.from('push_subscriptions').delete().eq('endpoint', endpoint)
      if (error) throw toServiceError(error)
    },
    async sendTest() {
      return callFunction<PushTestResult>('send-expiry-push', { action: 'test' })
    },
  }

  return { auth, households, profiles, inventory, ai, push }
}

