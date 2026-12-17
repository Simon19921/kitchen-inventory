import {
  ServiceError,
  type Household,
  type Invite,
  type Member,
  type MyHousehold,
  type Services,
  type Session,
} from '../services/types'

/** In-memory backend for UI tests. Mirrors the rules enforced by the database. */
export function createFakeServices(opts: { signedIn?: boolean; household?: boolean; failHouseholdLoad?: boolean } = {}) {
  const VALID_CODE = '123456'
  const listeners = new Set<(s: Session | null) => void>()
  const state = {
    session: (opts.signedIn ? { userId: 'u1', email: 'sasha@example.com' } : null) as Session | null,
    displayName: 'sasha',
    mine: null as MyHousehold | null,
    invite: null as Invite | null,
    joinableCode: 'ABCDEFGH',
    sentEmails: [] as string[],
    failHouseholdLoad: opts.failHouseholdLoad ?? false,
  }
  const emit = () => listeners.forEach((l) => l(state.session))
  const me = (): Member => ({ userId: 'u1', displayName: state.displayName, role: 'owner' })
  if (opts.household) state.mine = { household: { id: 'h1', name: 'Chez nous', dietaryPreference: null }, members: [me()] }

  const services: Services = {
    auth: {
      getSession: async () => state.session,
      onSessionChange: (cb) => {
        listeners.add(cb)
        return () => listeners.delete(cb)
      },
      sendSignInEmail: async (email) => {
        state.sentEmails.push(email)
      },
      verifyCode: async (email, code) => {
        if (code !== VALID_CODE) throw new ServiceError('invalid_code')
        state.session = { userId: 'u1', email }
        emit()
      },
      signOut: async () => {
        state.session = null
        emit()
      },
    },
    households: {
      getMine: async () => {
        if (state.failHouseholdLoad) throw new ServiceError('network')
        return state.mine
      },
      create: async (name) => {
        if (state.mine) throw new ServiceError('already_in_household')
        const household: Household = { id: 'h1', name, dietaryPreference: null }
        state.mine = { household, members: [me()] }
        return household
      },
      join: async (code) => {
        if (code.replace(/[^A-Z0-9]/gi, '').toUpperCase() !== state.joinableCode) throw new ServiceError('invalid_invite')
        const household: Household = { id: 'h2', name: 'Their home', dietaryPreference: null }
        state.mine = {
          household,
          members: [{ userId: 'u0', displayName: 'Alex', role: 'owner' }, { ...me(), role: 'member' }],
        }
        return household
      },
      createInvite: async () => {
        state.invite = { code: 'WXYZ2345', expiresAt: new Date(Date.now() + 72 * 3600e3) }
        return state.invite
      },
      getActiveInvite: async () => state.invite,
    },
    profiles: {
      getMine: async () => ({ id: 'u1', displayName: state.displayName, preferredLanguage: 'en' }),
      updateDisplayName: async (name) => {
        state.displayName = name.trim()
      },
    },
  }
  return { services, state, VALID_CODE }
}
