// App-facing interfaces for the backend. The UI only talks to these, so Supabase can be
// swapped (or faked in tests) without touching screens.

export type Language = 'en' | 'fr-CA'

/** `anonymous`: a guest account, signed in with an invitation code and no email yet. */
export type Session = { userId: string; email: string; anonymous: boolean }

export type Household = { id: string; name: string; dietaryPreference: string | null }

export type Member = { userId: string; displayName: string; role: 'owner' | 'member' }

export type Units = 'metric' | 'imperial'

export type Profile = {
  id: string
  displayName: string
  preferredLanguage: Language
  units: Units
  /** IANA name, for example America/Toronto: the morning alert follows it. */
  timeZone: string
  /** Morning alert time, HH:MM, 05:00 to 21:00. */
  notifyTime: string
  /** Alert for food expiring from today to this many days ahead (0 to 14). */
  notifyDaysBefore: number
}

export type ProfilePatch = Partial<Pick<Profile, 'preferredLanguage' | 'units' | 'timeZone' | 'notifyTime' | 'notifyDaysBefore'>>

export type MyHousehold = { household: Household; members: Member[] }

export type HouseholdPatch = Partial<Pick<Household, 'name' | 'dietaryPreference'>>

export type Invite = { code: string; expiresAt: Date }

/** 'join': joins the inviter's household. 'new_household': starts a separate one ("Share the app"). */
export type InviteKind = 'join' | 'new_household'

export const LOCATIONS = ['fridge', 'freezer', 'pantry'] as const
export type ItemLocation = (typeof LOCATIONS)[number]

export const CATEGORIES = [
  'produce', 'fruit', 'dairy', 'eggs', 'meat', 'seafood', 'bakery', 'grains',
  'canned', 'condiments', 'snacks', 'beverages', 'frozen', 'leftovers', 'other',
] as const
export type Category = (typeof CATEGORIES)[number]

export type ItemStatus = 'ok' | 'maybe_spoiled' | 'used_up'

export type InventoryItem = {
  id: string
  householdId: string
  name: string
  /** Normalized English key for matching (filled by the AI from M3). */
  canonicalName: string | null
  category: Category
  /** Approximate by design. */
  quantity: number | null
  unit: string | null
  location: ItemLocation
  addedAt: string
  /** Local calendar date, YYYY-MM-DD. */
  expiresOn: string | null
  /** True when the date is the app's estimate (shelf-life table), false when a person set it. */
  expiryEstimated: boolean
  status: ItemStatus
  confirmed: boolean
  updatedAt: string
}

export type NewItem = Pick<InventoryItem, 'name' | 'category' | 'quantity' | 'unit' | 'location'> & {
  /** The AI's simple name for the food ("milk" for "Milk 2%"), used to match later scans and typed changes. */
  canonicalName?: string | null
  /** Left out: the app estimates it from the shelf-life table. null: no date. */
  expiresOn?: string | null
  /** Set by the app with the date (see lib/shelfLife.ts). */
  expiryEstimated?: boolean
}

export type ItemPatch = Partial<NewItem & Pick<InventoryItem, 'status'>>

/** A change pushed by the server. Removals arrive as 'remove'. */
export type InventoryChange = { type: 'upsert'; item: InventoryItem } | { type: 'remove'; id: string }

/**
 * 'live': the change feed is connected (fires again after every reconnect, so the caller
 * can reload and catch anything missed while disconnected). 'reconnecting': it dropped.
 */
export type FeedStatus = 'live' | 'reconnecting'

/** Error codes the UI knows how to explain. Anything else is 'unknown'. */
export type ServiceErrorCode =
  | 'network'
  | 'rate_limited'
  | 'email_not_allowed'
  | 'invalid_email'
  | 'invalid_code'
  | 'already_in_household'
  | 'invalid_invite'
  | 'too_many_invites'
  | 'not_in_household'
  | 'not_owner'
  | 'household_limit'
  | 'ai_busy'
  | 'ai_unavailable'
  | 'ai_bad_output'
  | 'no_subscription'
  | 'email_taken'
  | 'unknown'

export class ServiceError extends Error {
  readonly code: ServiceErrorCode
  constructor(code: ServiceErrorCode, detail?: string) {
    super(detail ?? code)
    this.code = code
  }
}

export interface AuthService {
  getSession(): Promise<Session | null>
  /** Calls back on sign-in, sign-out and session restore. Returns an unsubscribe function. */
  onSessionChange(cb: (session: Session | null) => void): () => void
  /** Emails a sign-in code and link. Creates the account on first use. */
  sendSignInEmail(email: string, language: Language): Promise<void>
  verifyCode(email: string, code: string): Promise<void>
  /** Signs in as a guest (no email), to use an invitation code. */
  signInAsGuest(language: Language): Promise<void>
  /** Guest accounts: emails a 6-digit code to add this email. ServiceError 'email_taken' if another account has it. */
  addEmail(email: string, language: Language): Promise<void>
  /** Confirms the emailed code; the account then signs in with this email anywhere. */
  confirmEmail(email: string, code: string): Promise<void>
  signOut(): Promise<void>
}

export interface HouseholdService {
  /** The signed-in user's household, or null if they have none yet. */
  getMine(): Promise<MyHousehold | null>
  /** Starts a household. Sign-up is by invitation only: needs a 'new_household' code. */
  create(name: string, code: string): Promise<Household>
  join(code: string): Promise<Household>
  /** What a code is for, or null if it is unknown, used or expired. */
  inviteKind(code: string): Promise<InviteKind | null>
  /** Creates a new invite code to join this household (replacing any unused one). */
  createInvite(): Promise<Invite>
  /** "Share the app": a one-time code (7 days) to start a new, separate household. */
  createAppInvite(): Promise<Invite>
  /** Deletes an unused code of this household (a share that was cancelled). */
  revokeInvite(code: string): Promise<void>
  /** The household's current unused, unexpired join code, if any. */
  getActiveInvite(): Promise<Invite | null>
  update(id: string, patch: HouseholdPatch): Promise<Household>
  /** Leaves the household. The oldest remaining member becomes owner; the last one out deletes it. */
  leave(): Promise<void>
  /** Owner only. */
  removeMember(userId: string): Promise<void>
}

export interface ProfileService {
  getMine(): Promise<Profile>
  updateDisplayName(name: string): Promise<void>
  update(patch: ProfilePatch): Promise<void>
}

export interface InventoryService {
  /** Current (not removed) items of the household. */
  list(householdId: string): Promise<InventoryItem[]>
  add(householdId: string, item: NewItem): Promise<InventoryItem>
  update(id: string, patch: ItemPatch): Promise<InventoryItem>
  remove(id: string): Promise<void>
  /** Removes every current item in one place of the household (a big cleanup). Returns the ids removed, for undo. */
  clearLocation(householdId: string, location: ItemLocation): Promise<string[]>
  /** Puts removed items back (undo of clearLocation). Returns the items restored. */
  restore(ids: string[]): Promise<InventoryItem[]>
  /** Live changes made by anyone in the household. Returns a function that stops the feed. */
  subscribe(householdId: string, onChange: (c: InventoryChange) => void, onStatus: (s: FeedStatus) => void): () => void
}

// ---- AI (M3) --------------------------------------------------------------

/** One food item the AI saw in the photos, proposed for the inventory. */
export type ProposedItem = {
  name: string
  canonicalName: string
  category: Category
  quantity: number | null
  unit: string | null
  location: ItemLocation
  confidence: number
  couldFreeze: boolean
  /** The user must answer before saving. */
  question: string | null
  choices: string[]
  /** Existing item this updates instead of adding a duplicate. */
  matchId: string | null
  photo: number
}

/** One change the AI read in a typed sentence. */
export type ProposedChange = {
  action: 'add' | 'remove' | 'move' | 'update'
  itemId: string | null
  /** Several items could match: the user picks one. */
  candidateIds: string[]
  name: string
  canonicalName: string
  category: Category
  quantity: number | null
  unit: string | null
  location: ItemLocation | null
  confidence: number
  question: string | null
  /** remove/move/update that matches nothing in the inventory. */
  unmatched: boolean
}

export type AIUsage = { used: number; limit: number }

/** A photo ready to send: JPEG, base64, about 1280 px on the long side. */
export type PreparedPhoto = { jpegBase64: string; location: ItemLocation }

export interface AIService {
  /** Up to 4 photos per call. */
  analyzePhotos(photos: PreparedPhoto[], language: Language): Promise<{ items: ProposedItem[]; usage: AIUsage }>
  parseText(text: string, language: Language): Promise<{ changes: ProposedChange[]; usage: AIUsage }>
}

export const MAX_PHOTOS_PER_REQUEST = 4

// ---- Expiry alerts (M4) ---------------------------------------------------

/** A phone's Web Push address and keys, as the browser gives them. */
export type PushAddress = { endpoint: string; p256dh: string; auth: string }

export type PushTestResult = { sent: number; gone: number; failed: number }

export interface PushService {
  /** The server's public push key (made on first use). */
  publicKey(): Promise<string>
  /** Saves this phone for the signed-in person's alerts. */
  save(address: PushAddress): Promise<void>
  remove(endpoint: string): Promise<void>
  /** Sends the person's alert now to their phones. ServiceError 'no_subscription' when none. */
  sendTest(): Promise<PushTestResult>
}

export type Services = {
  auth: AuthService
  households: HouseholdService
  profiles: ProfileService
  inventory: InventoryService
  ai: AIService
  push: PushService
}
