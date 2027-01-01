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
import { fetchWithReadLimit } from './readLimit'
import {
  ASK_QUESTION_MAX, EDIT_REQUEST_MAX,
  ServiceError,
  type AuthService,
  type Household,
  type Role,
  type HouseholdService,
  type HouseholdSummary,
  type RegularItem,
  type InventoryItem,
  type InventoryService,
  type AIService,
  type ProposedChange,
  type RecipeWish,
  type TranslatedName,
  type ItemSuggestion,
  type FlyerDeal,
  type WrittenLine,
  type ProposedItem,
  type ReceiptRead,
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
  type FeedStatus,
  type DislikedFood, type ExactFood, type HiddenRecipe,
  type LinkAnswer,
  type Recipe,
  type RecipeAnswer,
  type RecipeService,
  type RecipeSite,
  CHAIN_SITES,
  type Store,
  type StoreService,
  type PlannedMeal,
  RESTAURANT_NAME_MAX,
  type PlanMeal,
  type SavedRecipe,
  type ShoppingItem,
  type ShoppingService,
} from './types'
import { keptForDiet } from '../lib/chefPick'
import { MAX_DISLIKED } from '../lib/dislikes'
import { readEvents } from '../lib/sse'
import { titleKey } from '../lib/recipes'
import { reportRequestError } from '../lib/errorLog'
import { openFoodFacts } from '../lib/barcode'

/** Recipe titles as the database takes them: trimmed, at most 200 characters. */
const cleanTitle = (title: string) => title.trim().slice(0, 200) || '?'
/** The key that makes a title unique in a household; a title of only signs or emoji keeps its own. */
const keyOf = (title: string) => titleKey(title) || title.toLowerCase().slice(0, 200)

type HouseholdRow = { id: string; name: string; dietary_preference: string | null; language: string; default_servings: number | null }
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
  opened_on: string | null
  days_left: number | null
}

const ITEM_COLUMNS =
  'id, household_id, name, canonical_name, category, quantity, unit, location, added_at, expires_on, expiry_estimated, status, confirmed, updated_at, deleted_at, opened_on, days_left'

const KNOWN_DB_ERRORS = [
  'already_in_household', 'already_member', 'too_many_households', 'choose_household', 'invalid_invite', 'not_in_household', 'not_owner', 'not_allowed', 'too_many_invites', 'too_many_sites', 'list_full', 'saved_full', 'too_many_stores', 'wrong_name', 'regulars_full', 'plan_full', 'plan_day', 'invalid_endpoint', 'feedback_limit', 'too_many_rows',
] as const

/** The most rows the database gives one request (its `max_rows`). */
const PAGE_ROWS = 1000

/** Every row of a list that can be longer than that, page by page. A shorter list takes one request.
 *  Each page starts after the last row read, not at a position: a row removed meanwhile would move
 *  the others up, and one of them would be skipped. */
async function readAll<T, E>(
  page: (last: T | undefined) => PromiseLike<{ data: T[] | null; error: E | null }>,
): Promise<{ data: T[]; error: null } | { data: null; error: E }> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await page(rows.at(-1))
    if (error) return { data: null, error }
    rows.push(...(data ?? []))
    if ((data?.length ?? 0) < PAGE_ROWS) return { data: rows, error: null }
  }
}

/** The filter for the rows after this one, in a list ordered by a date that never changes, then by id. */
const rowsAfter = (column: string, way: 'gt' | 'lt', date: string, id: string) =>
  `${column}.${way}."${date}",and(${column}.eq."${date}",id.gt.${id})`

/** The first day of this month in Québec time, as the database counts months (food_outcomes). */
/** A recipe's text for the AI, cut to what the functions take. */
const recipeText = (recipe: Recipe, quantityMax: number) => ({
  title: recipe.title.trim().slice(0, 200),
  // Blank lines (possible in an edited recipe) would make the request invalid.
  ingredients: recipe.ingredients.filter((g) => g.name.trim()).slice(0, 40)
    .map((g) => ({ name: g.name.trim().slice(0, 120), quantity: g.quantity?.trim().slice(0, quantityMax) || null })),
  steps: recipe.steps.filter((x) => x.trim()).slice(0, 25).map((x) => x.trim().slice(0, 600)),
  note: recipe.note?.slice(0, 500) ?? null,
})

export function quebecMonth(now = new Date()): string {
  const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit' })
    .format(now)
    .split('-')
  return `${y}-${m}-01`
}

/** The first day of the month before `month` (a YYYY-MM-01 date). */
export function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`
}

/** Last signed-in identity, so the app can open offline after the access token expired. */
const LAST_SESSION_KEY = 'lastSession'

/** The database's code for a row whose number is taken. */
const ALREADY_THERE = '23505'

/** Turns Supabase, network and database errors into the app's error codes (exported for tests). */
export function toServiceError(err: AuthError | PostgrestError | Error | null | unknown): ServiceError {
  if (err instanceof ServiceError) return err
  const e = (err ?? {}) as { message?: string; code?: string; status?: number; name?: string }
  const message = e.message ?? ''
  if (e.name === 'AuthRetryableFetchError' || /Failed to fetch|NetworkError|Load failed|network connection was lost|Internet connection appears to be offline|^AbortError/i.test(message)) {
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
  // Only the database's error code goes to the error log, never the message (it can hold names).
  reportRequestError(`db:${e.code ?? e.status ?? 'none'}`)
  return new ServiceError('unknown', message)
}

function toHousehold(r: HouseholdRow): Household {
  return {
    id: r.id,
    name: r.name,
    dietaryPreference: r.dietary_preference,
    language: r.language === 'en' ? 'en' : 'fr-CA',
    defaultServings: r.default_servings ?? null,
  }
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
    openedOn: r.opened_on ?? null,
    daysLeft: r.days_left ?? null,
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
  if (i.openedOn !== undefined) row.opened_on = i.openedOn
  if (i.daysLeft !== undefined) row.days_left = i.daysLeft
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

/** The person a token is for, read from the token itself (the server checks it is genuine). */
function tokenUser(token: string | undefined): string | null {
  try {
    const part = (token ?? '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return (JSON.parse(atob(part)) as { sub?: string }).sub ?? null
  } catch {
    return null
  }
}

/**
 * Whether a sign-in found in the page's address (#access_token=…, from the link in the sign-in
 * email) may be used. Never over someone else's session: any web page could otherwise send this
 * phone to an account of its own, and a guest without an email would lose theirs for good.
 * The refused address is cleaned, so that it isn't kept in the history.
 */
export function mayOpenSession(params: Record<string, string>, storageKey: string): boolean {
  if (!params.access_token) return Boolean(params.error || params.error_description || params.error_code)
  let mine: string | null = null
  try {
    const stored = localStorage.getItem(storageKey)
    if (stored) mine = (JSON.parse(stored) as { user?: { id?: string } }).user?.id ?? 'unknown'
  } catch {
    mine = 'unknown'
  }
  if (mine === null || mine === tokenUser(params.access_token)) return true
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  return false
}

export function createSupabaseServices(url: string, publishableKey: string): Services {
  const storageKey = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`
  const sb: SupabaseClient = createClient(url, publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey, detectSessionInUrl: (_url, params) => mayOpenSession(params, storageKey) },
    global: { fetch: fetchWithReadLimit },
  })

  async function uid(): Promise<string> {
    const { data, error } = await sb.auth.getSession()
    // An expired sign-in that can't be renewed for lack of connection is a network error.
    if (error) throw toServiceError(error)
    if (!data.session) throw new ServiceError('unknown', 'not signed in')
    return data.session.user.id
  }

  const auth: AuthService = {
    remembered() {
      try {
        // Only while the library still keeps a sign-in (it drops one the server refused).
        return localStorage.getItem(storageKey) ? lastSession() : null
      } catch {
        return null
      }
    },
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
      // The server says there is no session: forget the identity kept for offline starts too.
      rememberSession(null)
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
      // This phone only: the person's other phones stay signed in, with their alerts.
      const { error } = await sb.auth.signOut({ scope: 'local' })
      if (error) throw toServiceError(error)
    },
  }

  const households: HouseholdService = {
    async getMine(preferredId) {
      const me = await uid()
      // One request: my memberships, with each household and its members (RLS as for each table).
      const mine = await sb
        .from('household_members')
        .select(
          'household_id, role, households(id, name, dietary_preference, language, default_servings, household_members(user_id, role, display_name, joined_at, profiles(display_name)))',
        )
        .eq('user_id', me)
        .order('joined_at')
        .order('joined_at', { referencedTable: 'households.household_members' })
      if (mine.error) throw toServiceError(mine.error)
      type MemberRow = { user_id: string; role: Role; display_name: string | null; profiles: { display_name: string } | null }
      const rows = mine.data as unknown as Array<{
        household_id: string
        role: Role
        households: (HouseholdRow & { household_members: MemberRow[] }) | null
      }>
      const all: HouseholdSummary[] = rows.map((r) => ({ id: r.household_id, role: r.role, name: r.households?.name ?? '' }))
      if (all.length === 0) return null
      const chosen = (rows.find((r) => r.household_id === preferredId) ?? rows[0]).households
      if (!chosen) throw new ServiceError('unknown', 'household not readable')
      const members: Member[] = chosen.household_members.map((r) => {
        const ownName = r.profiles?.display_name ?? ''
        return { userId: r.user_id, role: r.role, ownName, nickname: r.display_name, displayName: r.display_name || ownName }
      })
      return { household: toHousehold(chosen), members, all }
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
    async createInvite(householdId) {
      const { data, error } = await sb.rpc('create_invite', { p_household_id: householdId })
      if (error) throw toServiceError(error)
      return toInvite(data as InviteRow)
    },
    async createAppInvite(householdId) {
      const { data, error } = await sb.rpc('create_app_invite', { p_household_id: householdId })
      if (error) throw toServiceError(error)
      return toInvite(data as InviteRow)
    },
    async revokeInvite(code: string) {
      // Row-Level Security limits this to codes of the caller's own household.
      const { error } = await sb.from('invite_codes').delete().eq('code', code).eq('used', false)
      if (error) throw toServiceError(error)
    },
    async getActiveInvite(householdId) {
      const { data, error } = await sb
        .from('invite_codes')
        .select('code, expires_at')
        .eq('household_id', householdId)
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
      if (patch.language !== undefined) row.language = patch.language
      if (patch.defaultServings !== undefined) row.default_servings = patch.defaultServings
      const { data, error } = await sb.from('households').update(row).eq('id', id).select('id, name, dietary_preference, language, default_servings').single()
      if (error) throw toServiceError(error)
      return toHousehold(data as HouseholdRow)
    },
    async leave(householdId) {
      const { error } = await sb.rpc('leave_household', { p_household_id: householdId })
      if (error) throw toServiceError(error)
    },
    async deleteAll(householdId, confirmName) {
      const { error } = await sb.rpc('delete_household', { p_confirm_name: confirmName, p_household_id: householdId })
      if (error) throw toServiceError(error)
    },
    async removeMember(householdId, userId) {
      const { error } = await sb.rpc('remove_member', { p_user_id: userId, p_household_id: householdId })
      if (error) throw toServiceError(error)
    },
    async setMemberRole(householdId, userId, role) {
      const { error } = await sb.rpc('set_member_role', { p_household_id: householdId, p_user_id: userId, p_role: role })
      if (error) throw toServiceError(error)
    },
    async setMemberName(householdId, userId, name) {
      const { error } = await sb.rpc('set_member_name', { p_household_id: householdId, p_user_id: userId, p_name: name?.trim() || null })
      if (error) throw toServiceError(error)
    },
  }

  const profiles: ProfileService = {
    async getMine() {
      const me = await uid()
      const { data, error } = await sb
        .from('profiles')
        .select('id, display_name, preferred_language, units, time_zone, notify_time, notify_days_before, eat_reminder, eat_reminder_time, thaw_reminder')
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
        eatReminder: data.eat_reminder === true,
        thawReminder: data.thaw_reminder === true,
        eatReminderTime: String(data.eat_reminder_time ?? '19:30').slice(0, 5),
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
      if (patch.eatReminder !== undefined) row.eat_reminder = patch.eatReminder
      if (patch.eatReminderTime !== undefined) row.eat_reminder_time = patch.eatReminderTime
      if (patch.thawReminder !== undefined) row.thaw_reminder = patch.thawReminder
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
      const { data, error } = await readAll<ItemRow, PostgrestError>((last) => {
        const rows = sb.from('inventory_items').select(ITEM_COLUMNS).eq('household_id', householdId).is('deleted_at', null)
        return (last ? rows.or(rowsAfter('added_at', 'gt', last.added_at, last.id)) : rows)
          .order('added_at').order('id').limit(PAGE_ROWS)
      })
      if (error) throw toServiceError(error)
      return data.map(toItem)
    },
    async add(householdId, item: NewItem, id) {
      const insert = (own: { id?: string }) =>
        sb.from('inventory_items').insert({ ...own, household_id: householdId, ...toItemColumns(item), ...(item.addedAt ? { added_at: item.addedAt } : {}) }).select(ITEM_COLUMNS).single()
      let { data, error } = await insert({ id })
      if (error?.code === ALREADY_THERE) {
        const there = await sb.from('inventory_items').select(ITEM_COLUMNS).eq('id', id).is('deleted_at', null).maybeSingle()
        if (there.error) throw toServiceError(there.error)
        if (there.data) return toItem(there.data as ItemRow)
        // Saved, then removed by someone: this is a new one.
        ;({ data, error } = await insert({}))
      }
      if (error) throw toServiceError(error)
      return toItem(data as ItemRow)
    },
    async update(id, patch) {
      const { data, error } = await sb
        .from('inventory_items')
        .update(toItemColumns(patch))
        .eq('id', id)
        .is('deleted_at', null)
        .select(ITEM_COLUMNS)
        .maybeSingle()
      if (error) throw toServiceError(error)
      // Removed meanwhile (on another phone): saving must not bring it back.
      if (!data) throw new ServiceError('item_gone')
      return toItem(data as ItemRow)
    },
    async openOne(id, newId, rest, opened) {
      const { data, error } = await sb
        .rpc('open_one', { p_item_id: id, p_new_id: newId, p_rest: toItemColumns(rest), p_opened: { ...toItemColumns(opened), ...(opened.addedAt ? { added_at: opened.addedAt } : {}) } })
        .select(ITEM_COLUMNS)
      if (error?.message === 'item_gone') throw new ServiceError('item_gone')
      if (error) throw toServiceError(error)
      return (data as ItemRow[]).map(toItem)
    },
    async remove(id, as) {
      // Soft delete: Realtime applies RLS to updates, not to deletes (see the M2 migration). With a
      // reason, the database counts it for the month.
      const { error } = await sb
        .from('inventory_items')
        .update({ deleted_at: new Date().toISOString(), ...(as ? { removed_as: as } : {}) })
        .eq('id', id)
        // Already removed (a double tap, or the other phone): keep its first date and month.
        .is('deleted_at', null)
      if (error) throw toServiceError(error)
    },
    async removeSeen({ id, expiresOn, quantity }, as) {
      // Checked by the database in the same step: a purchase on another phone changes the same row.
      const row = sb.from('inventory_items').update({ deleted_at: new Date().toISOString(), removed_as: as }).eq('id', id).is('deleted_at', null)
      const dated = expiresOn === null ? row.is('expires_on', null) : row.eq('expires_on', expiresOn)
      const { data, error } = await (quantity === null ? dated.is('quantity', null) : dated.eq('quantity', quantity)).select('id')
      if (error) throw toServiceError(error)
      return data.length > 0
    },
    async outcomes(householdId) {
      const now = quebecMonth()
      const last = previousMonth(now)
      const { data, error } = await sb
        .from('food_outcomes')
        .select('month, used, thrown')
        .eq('household_id', householdId)
        .in('month', [now, last])
      if (error) throw toServiceError(error)
      const row = (m: string) => data?.find((r) => r.month === m)
      const was = row(last)
      return {
        used: row(now)?.used ?? 0,
        thrown: row(now)?.thrown ?? 0,
        ...(was && was.used + was.thrown > 0 ? { lastMonth: { used: was.used, thrown: was.thrown } } : {}),
      }
    },
    async monthlyOutcomes(householdId) {
      const { data, error } = await sb.from('food_outcomes').select('month, used, thrown').eq('household_id', householdId).order('month')
      if (error) throw toServiceError(error)
      return data
    },
    async removed(householdId) {
      const { data, error } = await sb
        .from('inventory_items')
        .select('id, name, canonical_name, category, quantity, unit, expires_on, deleted_at, removed_as')
        .eq('household_id', householdId)
        .not('deleted_at', 'is', null)
        .not('removed_as', 'is', null)
      if (error) throw toServiceError(error)
      return data.map((r) => ({
        id: r.id, name: r.name, canonicalName: r.canonical_name, category: r.category, quantity: r.quantity, unit: r.unit,
        expiresOn: r.expires_on, removedAt: r.deleted_at, removedAs: r.removed_as,
      }))
    },
    async changeOutcome(id, as) {
      // Only a food removed with a reason: the database moves the month's count from one to the other.
      const { data, error } = await sb
        .from('inventory_items')
        .update({ removed_as: as })
        .eq('id', id)
        .not('deleted_at', 'is', null)
        .not('removed_as', 'is', null)
        .select('id')
      if (error) throw toServiceError(error)
      return data.length > 0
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
      return liveTable<ItemRow>('inventory_items', householdId, {
        upsert: (row) => onChange({ type: 'upsert', item: toItem(row) }),
        remove: (id) => onChange({ type: 'remove', id }),
        status: onStatus,
      })
    },
  }

  /**
   * Live changes to a household table (Realtime, checked by RLS). Rows are soft-deleted
   * (deleted_at), so a removal arrives as an update. Calls status('live') each time the feed is
   * in place, including after a reconnect, so the caller can reload what it missed.
   */
  function liveTable<R extends { id: string; deleted_at: string | null }>(
    table: string,
    householdId: string,
    on: { upsert: (row: R) => void; remove: (id: string) => void; status: (s: FeedStatus) => void },
  ): () => void {
    let channel: RealtimeChannel | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    let failures = 0

    const start = () => {
      if (stopped) return
      const ch = sb.channel(`${table}:${householdId}:${crypto.randomUUID()}`)
      channel = ch
      ch.on<R>('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${householdId}` }, (p) => {
        if (p.eventType === 'DELETE') {
          if (p.old.id) on.remove(p.old.id)
        } else if (p.new.deleted_at) {
          on.remove(p.new.id)
        } else {
          on.upsert(p.new)
        }
      })
        // Fires once the database subscription is in place, including after a reconnect.
        .on('system', {}, (msg: { extension?: string; status?: string }) => {
          if (channel === ch && msg.extension === 'postgres_changes' && msg.status === 'ok') {
            failures = 0
            on.status('live')
          }
        })
        .subscribe((status) => {
          if (channel !== ch || stopped) return
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            // Rebuild the channel ourselves: after a dropped connection (phone asleep,
            // network change) the built-in rejoin can take a long time.
            on.status('reconnecting')
            channel = null
            void sb.removeChannel(ch)
            clearTimeout(retry)
            // A fresh sign-in token for the new channel (it may have expired while the phone
            // slept), and a longer wait after each failure: 3 s, 6 s, 12 s… up to a minute.
            const wait = Math.min(60_000, 3000 * 2 ** failures++)
            retry = setTimeout(() => void sb.realtime.setAuth().catch(() => undefined).finally(start), wait)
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
  }

  /** Calls an Edge Function; its error codes become ServiceErrors the screens can explain. */
  async function callFunction<T>(name: string, body: Record<string, unknown>, retried = false): Promise<T> {
    const { data, error } = await sb.functions.invoke<T>(name, { body })
    if (!error) return data as T
    // The sign-in token expired (a phone that slept): refresh it and try once more.
    if (!retried && error instanceof FunctionsHttpError && (error.context as Response).status === 401) {
      const refreshed = await sb.auth.refreshSession()
      if (!refreshed.error && refreshed.data.session) return callFunction<T>(name, body, true)
    }
    if (error instanceof FunctionsFetchError) throw new ServiceError('network', error.message)
    if (error instanceof FunctionsHttpError) {
      const payload = (await (error.context as Response).json().catch(() => ({}))) as { error?: string }
      const known: ServiceErrorCode[] = ['household_limit', 'ai_busy', 'ai_unavailable', 'ai_bad_output', 'not_in_household', 'choose_household', 'not_allowed', 'no_subscription', 'bad_link']
      const code = payload.error === 'server_error' ? undefined : known.find((k) => k === payload.error)
      if (!code || code === 'ai_unavailable' || code === 'ai_bad_output') {
        reportRequestError(`fn:${name}:${payload.error ?? `http${(error.context as Response).status}`}`)
      }
      throw new ServiceError(code ?? 'unknown', payload.error)
    }
    throw toServiceError(error)
  }

  const ai: AIService = {
    async analyzePhotos(householdId, photos, language, listed) {
      const r = await callFunction<{ items: ProposedItem[]; unnamed?: number; receipt?: ReceiptRead; used: number; limit: number }>('analyze-photo', {
        photos: photos.map((p) => ({ data: p.jpegBase64, location: p.location })),
        language,
        household_id: householdId,
        ...(listed?.length ? { listed } : {}),
      })
      return { items: r.items, unnamed: r.unnamed, ...(r.receipt ? { receipt: r.receipt } : {}), usage: { used: r.used, limit: r.limit } }
    },
    async parseText(householdId, text, language) {
      const r = await callFunction<{ changes: ProposedChange[]; recipe?: RecipeWish | null; cooked?: string[]; used: number; limit: number }>('parse-text-update', {
        text,
        language,
        household_id: householdId,
      })
      // removedAs and recipe are missing from a function deployed before 2026-12-20, cooked
      // before 2026-12-21.
      return {
        changes: r.changes.map((c) => ({ ...c, removedAs: c.removedAs ?? null })),
        recipe: r.recipe ?? null,
        cooked: r.cooked ?? [],
        usage: { used: r.used, limit: r.limit },
      }
    },
    async translateNames(householdId, names) {
      const r = await callFunction<{ language: Language; names: TranslatedName[]; used: number; limit: number }>('translate-names', {
        names,
        household_id: householdId,
      })
      return { language: r.language, names: r.names, usage: { used: r.used, limit: r.limit } }
    },
    async checkItem(householdId, item, language) {
      const r = await callFunction<{ suggestion: ItemSuggestion | null; used: number; limit: number }>('check-item', {
        name: item.name,
        previous_name: item.previousName,
        category: item.category,
        quantity: item.quantity,
        unit: item.unit,
        location: item.location,
        language,
        household_id: householdId,
      })
      return { suggestion: r.suggestion, usage: { used: r.used, limit: r.limit } }
    },
    async readFlyer(householdId, pages, list, language) {
      const r = await callFunction<{ deals: FlyerDeal[]; ended?: number; used: number; limit: number }>('read-flyer', { pages, list, language, household_id: householdId })
      return { deals: r.deals, ended: r.ended ?? 0, usage: { used: r.used, limit: r.limit } }
    },
    async readList(householdId, photos) {
      const r = await callFunction<{ lines: WrittenLine[]; used: number; limit: number }>('read-list', { photos, household_id: householdId })
      return { lines: r.lines, usage: { used: r.used, limit: r.limit } }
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

  type RecipeAnswerWire = {
    recipes: Recipe[]
    cached: boolean
    used?: number
    limit?: number
    search?: { html: string | null }
    fallback?: RecipeAnswer['fallback']
  }

  /** Recipes as they arrive, then the whole answer. With the connection lost after a recipe,
   *  what arrived is the answer (`partial`); before one, it is a network error. */
  async function readRecipeStream(res: Response, onRecipe: (r: Recipe) => void): Promise<RecipeAnswer> {
    const arrived: Recipe[] = []
    let done = null as { used?: number; limit?: number; complete?: boolean } | null
    let lost = 'no recipe'
    try {
      await readEvents(res.body!, (data) => {
        const event = data as { recipe?: Recipe; done?: boolean; used?: number; limit?: number; complete?: boolean }
        if (event.recipe) {
          arrived.push(event.recipe)
          onRecipe(event.recipe)
        } else if (event.done) done = event
        return done !== null
      })
    } catch (e) {
      lost = (e as Error).message
    }
    if (!done && arrived.length === 0) throw new ServiceError('network', lost)
    return {
      recipes: arrived,
      cached: false,
      usage: done?.used !== undefined && done.limit !== undefined ? { used: done.used, limit: done.limit } : null,
      searchSuggestionsHtml: null,
      fallback: null,
      ...(done?.complete ? {} : { partial: true }),
    }
  }

  const recipes: RecipeService = {
    async suggest(householdId, r, language, onRecipe) {
      const a = await callFunction<RecipeAnswerWire | Response>('suggest-recipes', {
        stream: onRecipe ? true : undefined,
        language,
        household_id: householdId,
        mode: r.mode,
        meal_type: r.mealType,
        prompt_key: r.promptKey,
        occasion: r.occasion,
        count: r.count,
        leftovers: r.leftovers,
        text: r.text,
        item_ids: r.itemIds,
        site: r.site,
        max_minutes: r.maxMinutes,
        difficulties: r.difficulties,
        no_cook: r.noCook || undefined,
        cuisines: r.cuisines?.length ? r.cuisines : undefined,
        mains: r.mains?.length ? r.mains : undefined,
        dishes: r.dishes?.length ? r.dishes : undefined,
        methods: r.methods?.length ? r.methods : undefined,
        meatless: r.meatless || undefined,
        refresh: r.refresh,
        shown_titles: r.shownTitles?.length ? r.shownTitles.slice(-30) : undefined,
      })
      // An event stream comes back unread; a server without streaming answers JSON.
      if (a instanceof Response) return readRecipeStream(a, onRecipe ?? (() => undefined))
      return {
        recipes: a.recipes,
        cached: a.cached,
        usage: a.used !== undefined && a.limit !== undefined ? { used: a.used, limit: a.limit } : null,
        searchSuggestionsHtml: a.search?.html ?? null,
        fallback: a.fallback ?? null,
      }
    },
    async keptToday(householdId, day, language, diet) {
      // "suggest:…" keys are the default suggestions (supabase/functions/_shared/recipes/handler.ts, keptKey).
      const [kept, hidden, disliked] = await Promise.all([
        sb.from('recipe_suggestions').select('cache_key, recipes').eq('household_id', householdId).eq('day', day)
          .eq('language', language).like('cache_key', 'suggest:%').order('cache_key'),
        recipes.hidden(householdId),
        recipes.disliked(householdId),
      ])
      if (kept.error) throw toServiceError(kept.error)
      const out = new Set(hidden.map((h) => titleKey(h.title)))
      const no = disliked.map((d) => d.name)
      return (kept.data ?? []).filter((row) => keptForDiet(row.cache_key as string, diet, no)).flatMap((row) => row.recipes as Recipe[]).filter((r) => !out.has(titleKey(r.title)))
    },
    async readLink(householdId, text, language) {
      const a = await callFunction<{ recipe: Recipe | null; reason?: LinkAnswer['reason']; site: string; used?: number; limit?: number }>(
        'read-recipe-link', { url: text, language, household_id: householdId },
      )
      return {
        recipe: a.recipe,
        reason: a.reason ?? null,
        site: a.site,
        kind: 'recipe',
        usage: a.used !== undefined && a.limit !== undefined ? { used: a.used, limit: a.limit } : null,
      }
    },
    async readCopied(householdId, from, language) {
      const a = await callFunction<{ recipe: Recipe | null; reason?: LinkAnswer['reason']; kind?: LinkAnswer['kind']; used?: number; limit?: number }>(
        'read-recipe-link', { ...from, language, household_id: householdId },
      )
      return {
        recipe: a.recipe,
        reason: a.reason ?? null,
        site: null,
        kind: a.kind ?? ('photos' in from ? 'photo' : 'recipe'),
        usage: a.used !== undefined && a.limit !== undefined ? { used: a.used, limit: a.limit } : null,
      }
    },
    async ask(householdId, recipe, question, language) {
      // The recipe as the card shows it, cut to what the function takes.
      const a = await callFunction<{ answer: string; used?: number; limit?: number }>('ask-recipe', {
        language,
        household_id: householdId,
        question: question.trim().slice(0, ASK_QUESTION_MAX),
        recipe: { ...recipeText(recipe, 40), servings: Math.min(Math.max(Math.round(recipe.servings), 0), 50) },
      })
      return { answer: a.answer, usage: a.used !== undefined && a.limit !== undefined ? { used: a.used, limit: a.limit } : null }
    },
    async changeWithAi(householdId, recipe, request, language) {
      const a = await callFunction<{ recipe: Recipe | null; changes?: string[]; reason?: string | null; used?: number; limit?: number }>('edit-recipe', {
        language,
        household_id: householdId,
        request: request.trim().slice(0, EDIT_REQUEST_MAX),
        recipe: {
          ...recipeText(recipe, 50),
          ...(recipe.kind ? { kind: recipe.kind } : {}),
          meal_type: recipe.mealType,
          minutes: Math.min(Math.max(Math.round(recipe.minutes), 0), 24 * 60),
          difficulty: recipe.difficulty,
          servings: Math.min(Math.max(Math.round(recipe.servings), 0), 50),
          tip: recipe.tip?.slice(0, 240) ?? null,
        },
      })
      return {
        recipe: a.recipe,
        changes: a.changes ?? [],
        reason: a.reason ?? null,
        usage: a.used !== undefined && a.limit !== undefined ? { used: a.used, limit: a.limit } : null,
      }
    },
    async hidden(householdId) {
      const { data, error } = await readAll<{ id: string; title: string; created_at: string }, PostgrestError>((last) => {
        const rows = sb.from('hidden_recipes').select('id, title, created_at').eq('household_id', householdId)
        return (last ? rows.or(rowsAfter('created_at', 'lt', last.created_at, last.id)) : rows)
          .order('created_at', { ascending: false }).order('id').limit(PAGE_ROWS)
      })
      if (error) throw toServiceError(error)
      return data.map((r): HiddenRecipe => ({ id: r.id, title: r.title, createdAt: r.created_at }))
    },
    async hide(householdId, rawTitle) {
      const title = cleanTitle(rawTitle)
      const { data, error } = await sb.from('hidden_recipes')
        .upsert({ household_id: householdId, title, title_key: keyOf(title) }, { onConflict: 'household_id,title_key', ignoreDuplicates: true })
        .select('id, title, created_at')
      if (error) throw toServiceError(error)
      const row = data?.[0]
      if (row) return { id: row.id, title: row.title, createdAt: row.created_at }
      // Already hidden (by the other member): return that one.
      const existing = await sb.from('hidden_recipes').select('id, title, created_at')
        .eq('household_id', householdId).eq('title_key', keyOf(title)).maybeSingle()
      if (existing.error) throw toServiceError(existing.error)
      // Un-hidden on the other phone in between: hide it again.
      if (!existing.data) return recipes.hide(householdId, title)
      return { id: existing.data.id, title: existing.data.title, createdAt: existing.data.created_at }
    },
    async unhide(id) {
      const { error } = await sb.from('hidden_recipes').delete().eq('id', id)
      if (error) throw toServiceError(error)
    },
    async disliked(householdId) {
      const { data, error } = await sb.from('disliked_foods').select('id, name').eq('household_id', householdId)
        .order('created_at').order('name_key').limit(MAX_DISLIKED)
      if (error) throw toServiceError(error)
      return (data ?? []) as DislikedFood[]
    },
    async addDisliked(householdId, names) {
      const rows = names.map((name) => ({ household_id: householdId, name, name_key: titleKey(name) || name.toLowerCase() }))
      const { error } = await sb.from('disliked_foods').upsert(rows, { onConflict: 'household_id,name_key', ignoreDuplicates: true })
      if (error) throw toServiceError(error)
      return recipes.disliked(householdId)
    },
    async removeDisliked(id) {
      const { error } = await sb.from('disliked_foods').delete().eq('id', id)
      if (error) throw toServiceError(error)
    },
    async sites(householdId) {
      const { data, error } = await sb.from('recipe_sites').select('id, name, domain').eq('household_id', householdId).order('name')
      if (error) throw toServiceError(error)
      return (data ?? []) as RecipeSite[]
    },
    async addSite(householdId, name, domain) {
      const { data, error } = await sb.from('recipe_sites').insert({ household_id: householdId, name, domain }).select('id, name, domain').single()
      if (error?.code === '23505') throw new ServiceError('site_exists', error.message)
      if (error) throw toServiceError(error)
      return data as RecipeSite
    },
    async removeSite(id) {
      const { error } = await sb.from('recipe_sites').delete().eq('id', id)
      if (error) throw toServiceError(error)
    },
    async saved(householdId) {
      const { data, error } = await sb.from('saved_recipes').select(SAVED_COLUMNS).eq('household_id', householdId)
        .order('starred', { ascending: false }).order('created_at', { ascending: false })
      if (error) throw toServiceError(error)
      return ((data ?? []) as SavedRow[]).map(toSaved)
    },
    async save(householdId, recipe, starred, plannedUntil) {
      const { title: rawTitle, source, ...card } = recipe
      const title = cleanTitle(rawTitle)
      const ins = await sb.from('saved_recipes')
        .upsert(
          { household_id: householdId, title, title_key: keyOf(title), recipe: card, source_site: source?.site ?? null, source_url: source?.url ?? null, starred,
            ...(plannedUntil && !starred ? { planned_until: plannedUntil } : {}) },
          { onConflict: 'household_id,title_key', ignoreDuplicates: true },
        )
        .select(SAVED_COLUMNS)
      if (ins.error) throw toServiceError(ins.error)
      if (ins.data?.[0]) return toSaved(ins.data[0] as SavedRow)
      // Already saved (by the other member): keep that one, adding the star if asked.
      const q = sb.from('saved_recipes').select(SAVED_COLUMNS).eq('household_id', householdId).eq('title_key', keyOf(title))
      const existing = starred
        ? await sb.from('saved_recipes').update({ starred: true, planned_until: null }).eq('household_id', householdId).eq('title_key', keyOf(title)).select(SAVED_COLUMNS).maybeSingle()
        : await q.maybeSingle()
      if (existing.error) throw toServiceError(existing.error)
      // Unsaved on the other phone in between: save it again.
      if (!existing.data) return recipes.save(householdId, recipe, starred, plannedUntil)
      return toSaved(existing.data as SavedRow)
    },
    async setStarred(id, starred) {
      const { data, error } = await sb.from('saved_recipes').update(starred ? { starred, planned_until: null } : { starred }).eq('id', id).select('id')
      if (error) throw toServiceError(error)
      // Removed by someone else in the household: say so instead of pretending it worked.
      if (!data?.length) throw new ServiceError('saved_gone')
    },
    async markCooked(id) {
      // The database stamps its own time whatever is sent.
      const { data, error } = await sb.from('saved_recipes').update({ last_cooked_at: new Date().toISOString() }).eq('id', id).select('last_cooked_at')
      if (error) throw toServiceError(error)
      if (!data?.length) throw new ServiceError('saved_gone')
      return data[0].last_cooked_at as string
    },
    async setPlannedUntil(id, day) {
      // Only later, and only while the recipe is still the generator's: this phone's copy may be old, and the
      // other phone may have edited or kept it since (then the clean-up would take it, edits and all).
      const { data, error } = await sb.from('saved_recipes').update({ planned_until: day }).eq('id', id).not('planned_until', 'is', null).lt('planned_until', day).select('planned_until')
      if (error) throw toServiceError(error)
      if (data?.length) return day
      const now = await sb.from('saved_recipes').select('planned_until').eq('id', id).maybeSingle()
      if (now.error) throw toServiceError(now.error)
      if (!now.data) throw new ServiceError('saved_gone')
      return (now.data as { planned_until: string | null }).planned_until
    },
    async updateSaved(id, recipe) {
      // The source never changes (the database refuses it): only the title and the card.
      // A person's edit keeps the recipe: the daily clean-up of planned ones must not take it.
      const card: Partial<Recipe> = { ...recipe }
      delete card.title
      delete card.source
      const title = cleanTitle(recipe.title)
      const { data, error } = await sb.from('saved_recipes').update({ title, title_key: keyOf(title), recipe: card, planned_until: null }).eq('id', id).select(SAVED_COLUMNS)
      if (error) throw error.code === '23505' ? new ServiceError('saved_exists', error.message) : toServiceError(error)
      if (!data?.length) throw new ServiceError('saved_gone')
      return toSaved(data[0] as SavedRow)
    },
    async unsave(id) {
      // Already removed elsewhere counts as done.
      const { error } = await sb.from('saved_recipes').delete().eq('id', id)
      if (error) throw toServiceError(error)
    },
    async plan(householdId) {
      const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
      const { data, error } = await sb.from('meal_plan').select(PLAN_COLUMNS)
        .eq('household_id', householdId).gte('day', yesterday).order('day').order('created_at')
      if (error) throw toServiceError(error)
      return ((data ?? []) as PlanRow[]).map(toPlanned)
    },
    async planMeal(householdId, savedId, day, meal = 'supper', leftovers = false) {
      const { data, error } = await sb.from('meal_plan')
        .upsert({ household_id: householdId, saved_recipe_id: savedId, day, meal, leftovers }, { onConflict: 'household_id,day,meal,saved_recipe_id', ignoreDuplicates: true })
        .select(PLAN_COLUMNS)
      // The recipe was unsaved meanwhile (on the other phone): the key to it fails.
      if (error?.code === '23503') throw new ServiceError('saved_gone')
      if (error) throw toServiceError(error)
      // Already planned that day (maybe by the other member): return that line.
      const row = (data?.[0] ?? (await sb.from('meal_plan').select(PLAN_COLUMNS)
        .eq('household_id', householdId).eq('day', day).eq('meal', meal).eq('saved_recipe_id', savedId).maybeSingle()).data) as PlanRow | null
      if (!row) throw new ServiceError('saved_gone')
      return toPlanned(row)
    },
    async planRestaurant(householdId, day, meal, name, rename) {
      const clean = name?.trim().slice(0, RESTAURANT_NAME_MAX) || null
      const insert = (called = clean) => sb.from('meal_plan').insert({ household_id: householdId, day, meal, restaurant: true, name: called }).select(PLAN_COLUMNS)
      // The line already planned out for that meal (maybe by the other member).
      const there = async () => {
        const { data: row, error: failed } = await sb.from('meal_plan').select(PLAN_COLUMNS)
          .eq('household_id', householdId).eq('day', day).eq('meal', meal).eq('restaurant', true).maybeSingle()
        if (failed) throw toServiceError(failed)
        return row as PlanRow | null
      }
      let { data, error } = await insert()
      if (error?.code === '23505') {
        const row = await there()
        if (row) {
          if (!rename || !clean || clean === row.name) return toPlanned(row)
          // A new name: members can't update a line, so it is removed and planned again.
          const { error: kept } = await sb.from('meal_plan').delete().eq('id', row.id)
          if (kept) throw toServiceError(kept)
          ;({ data, error } = await insert())
          if (error?.code === '23505') {
            const theirs = await there()
            if (theirs) return toPlanned(theirs)
          }
          // Not planned again: the meal out that was there comes back, if it can.
          if (error) await insert(row.name)
        }
      }
      if (error) throw toServiceError(error)
      return toPlanned((data as PlanRow[])[0])
    },
    async unplanMeal(id) {
      const { error } = await sb.from('meal_plan').delete().eq('id', id)
      if (error) throw toServiceError(error)
    },
  }

  type PlanRow = { id: string; day: string; saved_recipe_id: string | null; meal: PlanMeal; leftovers: boolean; restaurant: boolean; name: string | null }
  const PLAN_COLUMNS = 'id, day, saved_recipe_id, meal, leftovers, restaurant, name'
  const toPlanned = (r: PlanRow): PlannedMeal => ({
    id: r.id, day: r.day, savedId: r.saved_recipe_id, meal: r.meal, leftovers: r.leftovers,
    ...(r.restaurant ? { restaurant: true, name: r.name } : {}),
  })

  type SavedRow = {
    id: string
    title: string
    recipe: Omit<Recipe, 'title' | 'source'>
    source_site: string | null
    source_url: string | null
    starred: boolean
    created_at: string
    planned_until: string | null
    last_cooked_at: string | null
  }
  const SAVED_COLUMNS = 'id, title, recipe, source_site, source_url, starred, created_at, planned_until, last_cooked_at'
  const toSaved = (r: SavedRow): SavedRecipe => ({
    id: r.id,
    recipe: { ...r.recipe, title: r.title, source: r.source_site && r.source_url ? { site: r.source_site, url: r.source_url } : null },
    starred: r.starred,
    createdAt: r.created_at,
    plannedUntil: r.planned_until,
    lastCookedAt: r.last_cooked_at,
  })

  type ShoppingRow = {
    id: string
    household_id: string
    name: string
    quantity: string | null
    recipe_title: string | null
    checked: boolean
    created_at: string
    deleted_at: string | null
  }
  const SHOPPING_COLUMNS = 'id, household_id, name, quantity, recipe_title, checked, created_at, deleted_at'
  const toShoppingItem = (r: ShoppingRow): ShoppingItem => ({
    id: r.id, name: r.name, quantity: r.quantity, recipeTitle: r.recipe_title, checked: r.checked, createdAt: r.created_at,
  })

  const REGULAR_COLUMNS = 'id, name, quantity, aisle'
  const shopping: ShoppingService = {
    async list(householdId) {
      const { data, error } = await sb.from('shopping_list_items').select(SHOPPING_COLUMNS)
        .eq('household_id', householdId).is('deleted_at', null).order('created_at')
      if (error) throw toServiceError(error)
      return (data as ShoppingRow[]).map(toShoppingItem)
    },
    async add(householdId, items, ids) {
      const rows = items.map((i) => ({ household_id: householdId, name: i.name, quantity: i.quantity ?? null, recipe_title: i.recipeTitle ?? null }))
      let { data, error } = await sb.from('shopping_list_items').insert(rows.map((r, n) => ({ id: ids[n], ...r }))).select(SHOPPING_COLUMNS)
      // A full list says so before it looks at the numbers.
      if (error?.code === ALREADY_THERE || error?.message === 'list_full') {
        // One request saves all the lines or none: they are all there, less those removed since.
        const there = await sb.from('shopping_list_items').select(SHOPPING_COLUMNS).in('id', ids).is('deleted_at', null).order('created_at')
        if (there.error) throw toServiceError(there.error)
        if (there.data.length > 0) return (there.data as ShoppingRow[]).map(toShoppingItem)
        if (error.code === ALREADY_THERE) ({ data, error } = await sb.from('shopping_list_items').insert(rows).select(SHOPPING_COLUMNS))
      }
      if (error) throw toServiceError(error)
      return (data as ShoppingRow[]).map(toShoppingItem)
    },
    async update(id, patch) {
      // A removed item stays removed: ticking it on another phone meanwhile doesn't bring it back.
      const { data, error } = await sb.from('shopping_list_items').update(patch).eq('id', id).is('deleted_at', null)
        .select(SHOPPING_COLUMNS).maybeSingle()
      if (error) throw toServiceError(error)
      return data ? toShoppingItem(data as ShoppingRow) : null
    },
    async remove(ids) {
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await sb.from('shopping_list_items').update({ deleted_at: new Date().toISOString() }).in('id', ids.slice(i, i + 100))
        if (error) throw toServiceError(error)
      }
    },
    async regulars(householdId) {
      const { data, error } = await sb.from('regular_items').select(REGULAR_COLUMNS).eq('household_id', householdId).order('created_at')
      if (error) throw toServiceError(error)
      return data as RegularItem[]
    },
    async addRegular(householdId, item) {
      const { data, error } = await sb
        .from('regular_items')
        .insert({ household_id: householdId, name: item.name, quantity: item.quantity ?? null })
        .select(REGULAR_COLUMNS)
        .single()
      if (error) throw error.code === '23505' ? new ServiceError('regular_exists', error.message) : toServiceError(error)
      return data as RegularItem
    },
    async updateRegular(id, patch) {
      const { data, error } = await sb.from('regular_items').update(patch).eq('id', id).select(REGULAR_COLUMNS).single()
      if (error) throw error.code === '23505' ? new ServiceError('regular_exists', error.message) : toServiceError(error)
      return data as RegularItem
    },
    async aisleOrder(householdId) {
      const { data, error } = await sb.from('shopping_settings').select('aisle_order').eq('household_id', householdId).maybeSingle()
      if (error) throw toServiceError(error)
      return (data?.aisle_order as string[] | undefined) ?? []
    },
    async setAisleOrder(householdId, order) {
      const change = async () => {
        const { data, error } = await sb.from('shopping_settings').update({ aisle_order: order }).eq('household_id', householdId).select('household_id')
        if (error) throw toServiceError(error)
        return data.length > 0
      }
      if (await change()) return
      const { error } = await sb.from('shopping_settings').insert({ household_id: householdId, aisle_order: order })
      // Another phone made the row meanwhile: it is changed instead.
      if (error?.code === '23505') await change()
      else if (error) throw toServiceError(error)
    },
    async exactFoods(householdId) {
      const { data, error } = await sb.from('exact_foods').select('id, name').eq('household_id', householdId).order('created_at')
      if (error) throw toServiceError(error)
      return data as ExactFood[]
    },
    async addExactFood(householdId, name) {
      const row = { household_id: householdId, name: name.trim().slice(0, 120).trim(), name_key: titleKey(name).slice(0, 200).trim() }
      const { data, error } = await sb.from('exact_foods').insert(row).select('id, name').single()
      if (!error) return data as ExactFood
      // There already (another phone, or a second try after a lost answer).
      const there = await sb.from('exact_foods').select('id, name').eq('household_id', householdId).eq('name_key', row.name_key).maybeSingle()
      if (there.data) return there.data as ExactFood
      throw toServiceError(error)
    },
    async removeExactFood(id) {
      const { error } = await sb.from('exact_foods').delete().eq('id', id)
      if (error) throw toServiceError(error)
    },
    async removeRegular(id) {
      const { error } = await sb.from('regular_items').delete().eq('id', id)
      if (error) throw toServiceError(error)
    },
    subscribe(householdId, onChange, onStatus) {
      return liveTable<ShoppingRow>('shopping_list_items', householdId, {
        upsert: (row) => onChange({ type: 'upsert', item: toShoppingItem(row) }),
        remove: (id) => onChange({ type: 'remove', id }),
        status: onStatus,
      })
    },
  }

  const STORE_COLUMNS = 'id, banner, name, website'
  const storeError = (error: PostgrestError) => (error.code === '23505' ? new ServiceError('store_exists', error.message) : toServiceError(error))
  const stores: StoreService = {
    async list(householdId) {
      const { data, error } = await sb.from('stores').select(STORE_COLUMNS).eq('household_id', householdId).order('created_at').order('name')
      if (error) throw toServiceError(error)
      return data as Store[]
    },
    async add(householdId, banner, name) {
      const { data, error } = await sb.from('stores').insert({ household_id: householdId, banner, name, website: CHAIN_SITES[banner] }).select(STORE_COLUMNS).single()
      if (error) throw storeError(error)
      return data as Store
    },
    async remove(id) {
      const { error } = await sb.from('stores').delete().eq('id', id)
      if (error) throw toServiceError(error)
    },
  }

  const diagnostics: Services['diagnostics'] = {
    async logError(line) {
      const { data } = await sb.auth.getSession()
      if (!data.session) return false
      const { error } = await sb.rpc('log_app_error', {
        p_kind: line.kind, p_code: line.code, p_screen: line.screen, p_version: line.version, p_detail: line.detail ?? null, p_platform: line.platform ?? null,
      })
      return !error
    },
  }

  const feedback: Services['feedback'] = {
    async send(f) {
      const { error } = await sb.rpc('send_feedback', {
        p_kind: f.kind, p_message: f.message, p_language: f.language === 'fr-CA' ? 'fr' : 'en', p_reply: f.reply, p_details: f.details,
      })
      if (error) throw toServiceError(error)
    },
  }

  return { diagnostics, feedback, products: openFoodFacts(), auth, households, profiles, inventory, ai, push, recipes, shopping, stores }
}

