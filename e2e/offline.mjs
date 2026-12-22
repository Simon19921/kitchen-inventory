// Installed-app offline start, on the LOCAL stack: production build with the service worker,
// access token expired, no network. The cached household and inventory must show, read-only.
// Run: cp apps/web/.env.local apps/web/.env.production.local && npm run build &&
//      rm apps/web/.env.production.local && npm run preview -w apps/web, then node e2e/offline.mjs <screenshot-folder>
// Rebuild afterwards (npm run build) so dist/ points at the hosted project again.
import os from 'node:os'
import { createRequire } from 'node:module'
import { fillName, startHousehold } from './invite.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const APP = process.env.APP_URL ?? 'http://localhost:4173'
const MAILPIT = 'http://127.0.0.1:54324'
const email = `carol-${Math.random().toString(36).slice(2, 8)}@test.local`
async function codeFor(email) {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`).then((r) => r.json())
    if (r.messages?.length) return (await fetch(`${MAILPIT}/api/v1/message/${r.messages[0].ID}`).then((r) => r.json())).Text.match(/\b(\d{6})\b/)[1]
    await new Promise((r) => setTimeout(r, 250))
  }
}
const browser = await chromium.launch()
const ctx = await browser.newContext({ ...devices['Pixel 7'] })
const p = await ctx.newPage()
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
await p.goto(APP)
await p.getByText('Already have an account?').click()
await p.getByLabel('Email').fill(email)
await p.getByRole('button', { name: 'Send me a code' }).click()
await p.getByLabel('6-digit code').fill(await codeFor(email))
await p.getByRole('button', { name: 'Sign in' }).click()
await fillName(p, 'Carol')
await startHousehold(p)
await p.getByRole('link', { name: 'Inventory' }).first().click()
await p.getByRole('link', { name: 'Add item' }).click()
await p.getByLabel('Name').fill('Cheddar')
await p.getByLabel('Category').selectOption('dairy')
await p.getByRole('button', { name: 'Add to inventory' }).click()
await p.getByRole('group', { name: 'Items' }).getByText('Cheddar').waitFor()
await p.evaluate(() => navigator.serviceWorker.ready)
await p.waitForTimeout(1000)

// Expire the access token, as after an hour away, then reload with no network.
await p.evaluate(() => {
  const k = Object.keys(localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))
  const s = JSON.parse(localStorage.getItem(k))
  s.expires_at = Math.floor(Date.now() / 1000) - 60
  localStorage.setItem(k, JSON.stringify(s))
})
await ctx.setOffline(true)
await p.reload()
const t0 = Date.now(); await p.getByRole('group', { name: 'Items' }).getByText('Cheddar').waitFor({ timeout: 10000 }); console.log('shown after', Date.now() - t0, 'ms')
console.log('offline reload with expired token: inventory shown =', await p.getByText(/You are offline/).isVisible())
await p.screenshot({ path: (process.argv[2] ?? os.tmpdir()) + '/offline-reload.png' })
await p.goto(APP + '/').catch(() => {})
await p.getByRole('region', { name: 'Update status' }).waitFor()
console.log('home sync status:', (await p.getByRole('region', { name: 'Update status' }).textContent()))

// Back online: token refreshes and editing returns.
await ctx.setOffline(false)
await p.goto(APP + '/inventory')
await p.getByRole('link', { name: 'Add item' }).waitFor({ timeout: 15000 })
console.log('back online: editing available')
await browser.close()
