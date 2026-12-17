import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = () => process.env.SUPABASE_URL!
const options = { auth: { persistSession: false, autoRefreshToken: false } }

/** Service-role client: bypasses RLS. Test setup only. */
export function adminClient(): SupabaseClient {
  return createClient(url(), process.env.SUPABASE_SECRET_KEY!, options)
}

/** Signed-out client (the `anon` role). */
export function anonClient(): SupabaseClient {
  return createClient(url(), process.env.SUPABASE_PUBLISHABLE_KEY!, options)
}

export type TestUser = { id: string; email: string; client: SupabaseClient }

/** Creates a confirmed user and returns a client signed in as that user. */
export async function createTestUser(label: string, displayName = label): Promise<TestUser> {
  const email = `${label.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@test.local`
  const password = `pw-${crypto.randomUUID()}`
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  })
  if (error) throw error
  const client = anonClient()
  const signIn = await client.auth.signInWithPassword({ email, password })
  if (signIn.error) throw signIn.error
  return { id: data.user.id, email, client }
}

export async function deleteTestUsers(users: TestUser[]) {
  const admin = adminClient()
  for (const u of users) await admin.auth.admin.deleteUser(u.id)
}

/** A one-time code to start a household (sign-up is by invitation only). */
export async function appInvite(): Promise<string> {
  const { data, error } = await adminClient().rpc('admin_app_invite')
  if (error) throw error
  return (data as { code: string }).code
}

/** Creates a household for `user` with a fresh start-a-household code. */
export async function createHousehold(user: TestUser, name: string) {
  return user.client.rpc('create_household', { p_name: name, p_code: await appInvite() })
}
