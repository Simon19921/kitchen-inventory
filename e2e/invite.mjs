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

/** On the setup screen: enter a "Share the app" code and create the household. */
export async function startHousehold(page) {
  await page.getByLabel('Invitation code').fill(await appInviteCode())
  await page.getByRole('button', { name: 'Create household' }).click()
}
