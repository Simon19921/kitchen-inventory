// Seed for manual testing against the LOCAL stack: two users sharing one household.
// Run: npm run db:seed   (prints the emails; sign in with the code from Mailpit, http://127.0.0.1:54324)
import { execSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const status = JSON.parse(execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
const admin = createClient(status.API_URL, status.SECRET_KEY, { auth: { persistSession: false } })

async function user(email: string, display_name: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { display_name } })
  if (error && !/already/i.test(error.message)) throw error
  if (data.user) return data.user.id
  const list = await admin.auth.admin.listUsers()
  return list.data.users.find((u) => u.email === email)!.id
}

const alice = await user('alice@test.local', 'Alice')
const bob = await user('bob@test.local', 'Bob')

const existing = await admin.from('household_members').select('household_id').eq('user_id', alice).maybeSingle()
let householdId = existing.data?.household_id as string | undefined
if (!householdId) {
  const h = await admin.from('households').insert({ name: 'Test household', created_by: alice }).select().single()
  if (h.error) throw h.error
  householdId = h.data.id as string
  const m = await admin.from('household_members').insert([
    { household_id: householdId, user_id: alice, role: 'owner' },
    { household_id: householdId, user_id: bob, role: 'member' },
  ])
  if (m.error) throw m.error
}
console.log(`Seeded household ${householdId} with alice@test.local and bob@test.local`)
