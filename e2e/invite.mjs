// Sign-up is by invitation only: browser tests start their household with a code made by the
// project owner's function (admin_app_invite), using the local stack's secret key.
import { execSync } from 'node:child_process'

const SUPABASE = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'

function secretKey() {
  if (process.env.SUPABASE_SECRET_KEY) return process.env.SUPABASE_SECRET_KEY
  const env = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  const m = env.match(/^SECRET_KEY="?([^"\n]+)"?$/m)
  if (!m) throw new Error('No SECRET_KEY in `supabase status`; is the local stack running?')
  return m[1]
}

/** A fresh one-time code that starts a household. */
export async function appInviteCode() {
  const key = secretKey()
  const r = await fetch(`${SUPABASE}/rest/v1/rpc/admin_app_invite`, {
    method: 'POST',
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: '{}',
  })
  if (!r.ok) throw new Error(`admin_app_invite: ${r.status} ${await r.text()}`)
  return (await r.json()).code
}

/**
 * On the setup screen: type the person's name. The screen fills the field from the profile when
 * that answer arrives, and it can land in the middle of the typing ("scan-m3gj5pSam"), so type
 * again until the field holds just the name.
 */
export async function fillName(page, name) {
  const field = page.getByLabel('Your name')
  for (let i = 0; i < 5; i++) {
    await field.fill(name)
    await page.waitForTimeout(300)
    if ((await field.inputValue()) === name) return
  }
  throw new Error(`the name field kept "${await field.inputValue()}"`)
}

/** On the setup screen: enter a "Share the app" code and create the household. */
export async function startHousehold(page) {
  await page.getByLabel('Invitation code').fill(await appInviteCode())
  await page.getByRole('button', { name: 'Create household' }).click()
}

/** Puts foods straight into the household of the account with this email. */
export async function addFoods(ownerEmail, rows) {
  const key = secretKey()
  const h = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }
  const users = await fetch(`${SUPABASE}/auth/v1/admin/users?per_page=1000`, { headers: h }).then((r) => r.json())
  const owner = users.users.find((u) => u.email === ownerEmail)
  if (!owner) throw new Error('no user ' + ownerEmail)
  const [{ household_id }] = await fetch(`${SUPABASE}/rest/v1/household_members?select=household_id&user_id=eq.${owner.id}`, { headers: h }).then((r) => r.json())
  const r = await fetch(`${SUPABASE}/rest/v1/inventory_items`, { method: 'POST', headers: { ...h, prefer: 'return=minimal' }, body: JSON.stringify(rows.map((row) => ({ ...row, household_id }))) })
  if (!r.ok) throw new Error(`inventory_items: ${r.status} ${await r.text()}`)
}

/** Adds a second person (a new test account) to the household of the account with this email. */
export async function addMember(ownerEmail, name) {
  const key = secretKey()
  const h = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }
  const users = await fetch(`${SUPABASE}/auth/v1/admin/users?per_page=1000`, { headers: h }).then((r) => r.json())
  const owner = users.users.find((u) => u.email === ownerEmail)
  if (!owner) throw new Error('no user ' + ownerEmail)
  const rows = await fetch(`${SUPABASE}/rest/v1/household_members?select=household_id&user_id=eq.${owner.id}`, { headers: h }).then((r) => r.json())
  const email = `member-${Math.random().toString(36).slice(2, 10)}@test.local`
  const made = await fetch(`${SUPABASE}/auth/v1/admin/users`, { method: 'POST', headers: h, body: JSON.stringify({ email, email_confirm: true }) })
  if (!made.ok) throw new Error(`create user: ${made.status} ${await made.text()}`)
  const id = (await made.json()).id
  // A new account already has a profile (made by the database): set its name.
  for (const [table, row] of [['profiles', { id, display_name: name }], ['household_members', { household_id: rows[0].household_id, user_id: id, role: 'member' }]]) {
    const r = await fetch(`${SUPABASE}/rest/v1/${table}`, { method: 'POST', headers: { ...h, prefer: 'return=minimal,resolution=merge-duplicates' }, body: JSON.stringify(row) })
    if (!r.ok) throw new Error(`${table}: ${r.status} ${await r.text()}`)
  }
}
