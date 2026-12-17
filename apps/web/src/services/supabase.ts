import { createClient, type AuthError, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js'
import {
  ServiceError,
  type AuthService,
  type Household,
  type HouseholdService,
  type Invite,
  type Language,
  type Member,
  type ProfileService,
  type Services,
} from './types'

type HouseholdRow = { id: string; name: string; dietary_preference: string | null }
type InviteRow = { code: string; expires_at: string }

const KNOWN_DB_ERRORS = ['already_in_household', 'invalid_invite', 'not_in_household'] as const

function toServiceError(err: AuthError | PostgrestError | Error | null | unknown): ServiceError {
  if (err instanceof ServiceError) return err
  const e = (err ?? {}) as { message?: string; code?: string; status?: number; name?: string }
  const message = e.message ?? ''
  if (e.name === 'AuthRetryableFetchError' || /Failed to fetch|NetworkError|Load failed/i.test(message)) {
    return new ServiceError('network', message)
  }
  const known = KNOWN_DB_ERRORS.find((k) => message === k)
  if (known) return new ServiceError(known)
  if (e.status === 429 || /rate limit/i.test(e.code ?? message)) return new ServiceError('rate_limited', message)
  if (/not authorized/i.test(message)) return new ServiceError('email_not_allowed', message)
  if (e.code === 'email_address_invalid' || /invalid.*email|email.*invalid/i.test(message)) {
    return new ServiceError('invalid_email', message)
  }
  if (e.code === 'otp_expired' || /token has expired|invalid/i.test(message)) return new ServiceError('invalid_code', message)
  return new ServiceError('unknown', message)
}

function toHousehold(r: HouseholdRow): Household {
  return { id: r.id, name: r.name, dietaryPreference: r.dietary_preference }
}

function toInvite(r: InviteRow): Invite {
  return { code: r.code, expiresAt: new Date(r.expires_at) }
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
      const { data } = await sb.auth.getSession()
      const s = data.session
      return s ? { userId: s.user.id, email: s.user.email ?? '' } : null
    },
    onSessionChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_event, s) => {
        cb(s ? { userId: s.user.id, email: s.user.email ?? '' } : null)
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
    async create(name: string) {
      const { data, error } = await sb.rpc('create_household', { p_name: name })
      if (error) throw toServiceError(error)
      return toHousehold(data as HouseholdRow)
    },
    async join(code: string) {
      const { data, error } = await sb.rpc('join_household', { p_code: code })
      if (error) throw toServiceError(error)
      return toHousehold(data as HouseholdRow)
    },
    async createInvite() {
      const { data, error } = await sb.rpc('create_invite')
      if (error) throw toServiceError(error)
      return toInvite(data as InviteRow)
    },
    async getActiveInvite() {
      const { data, error } = await sb
        .from('invite_codes')
        .select('code, expires_at')
        .eq('used', false)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw toServiceError(error)
      return data ? toInvite(data as InviteRow) : null
    },
  }

  const profiles: ProfileService = {
    async getMine() {
      const me = await uid()
      const { data, error } = await sb
        .from('profiles')
        .select('id, display_name, preferred_language')
        .eq('id', me)
        .single()
      if (error) throw toServiceError(error)
      return { id: data.id, displayName: data.display_name, preferredLanguage: data.preferred_language }
    },
    async updateDisplayName(name: string) {
      const me = await uid()
      const { error } = await sb.from('profiles').update({ display_name: name.trim() }).eq('id', me)
      if (error) throw toServiceError(error)
    },
  }

  return { auth, households, profiles }
}
