// App-facing interfaces for the backend. The UI only talks to these, so Supabase can be
// swapped (or faked in tests) without touching screens.

export type Language = 'en' | 'fr-CA'

export type Session = { userId: string; email: string }

export type Household = { id: string; name: string; dietaryPreference: string | null }

export type Member = { userId: string; displayName: string; role: 'owner' | 'member' }

export type Profile = { id: string; displayName: string; preferredLanguage: Language }

export type MyHousehold = { household: Household; members: Member[] }

export type Invite = { code: string; expiresAt: Date }

/** Error codes the UI knows how to explain. Anything else is 'unknown'. */
export type ServiceErrorCode =
  | 'network'
  | 'rate_limited'
  | 'email_not_allowed'
  | 'invalid_email'
  | 'invalid_code'
  | 'already_in_household'
  | 'invalid_invite'
  | 'not_in_household'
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
  signOut(): Promise<void>
}

export interface HouseholdService {
  /** The signed-in user's household, or null if they have none yet. */
  getMine(): Promise<MyHousehold | null>
  create(name: string): Promise<Household>
  join(code: string): Promise<Household>
  /** Creates a new invite code (replacing any unused one). */
  createInvite(): Promise<Invite>
  /** The household's current unused, unexpired invite code, if any. */
  getActiveInvite(): Promise<Invite | null>
}

export interface ProfileService {
  getMine(): Promise<Profile>
  updateDisplayName(name: string): Promise<void>
}

export type Services = {
  auth: AuthService
  households: HouseholdService
  profiles: ProfileService
}
