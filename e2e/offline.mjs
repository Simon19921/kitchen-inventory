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
// The food's picture comes from the phone too, and every tab opens (docs/PHONE-TESTS.md H8, H12).
const picture = p.getByRole('group', { name: 'Items' }).locator('img').first()
await picture.waitFor()
await p.waitForFunction((img) => img.complete && img.naturalWidth > 0, await picture.elementHandle(), { timeout: 10000 })
for (const tab of ['Recipes', 'List', 'More', 'Home']) {
  await p.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: tab }).click()
  await p.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 10000 }).catch(async (e) => {
    // Failed once in GitHub's checks (2026-12-23) and never again in 24 runs here: say what was on screen.
    console.log(`offline: ${tab} did not open at ${p.url()}:`, (await p.locator('body').innerText()).slice(0, 500))
    throw e
  })
}
console.log('offline: the food picture shows and every tab opens')
await p.goto(APP + '/').catch(() => {})
await p.getByRole('region', { name: 'Update status' }).waitFor()
console.log('home sync status:', (await p.getByRole('region', { name: 'Update status' }).textContent()))

// Back online: token refreshes and editing returns.
await ctx.setOffline(false)
await p.goto(APP + '/inventory')
await p.getByRole('link', { name: 'Add item' }).waitFor({ timeout: 15000 })
console.log('back online: editing available')

// A first opening on a weak signal (no service worker yet): the app's first file doesn't come.
// Once: it reloads and opens. Every time: it says so, with a button, instead of a black screen.
for (const times of [1, Infinity]) {
  const weak = await browser.newContext({ ...devices['Pixel 7'], locale: 'fr-CA', serviceWorkers: 'block' })
  const w = await weak.newPage()
  let left = times
  await w.route(/\/assets\/index-.*\.js$/, (r) => (left-- > 0 ? r.abort('failed') : r.continue()))
  await w.goto(APP)
  if (times === 1) await w.getByText('Vous avez déjà un compte').waitFor({ timeout: 15000 })
  else {
    await w.getByRole('alert').filter({ hasText: 'n’a pas pu se charger' }).waitFor({ timeout: 15000 })
    await w.screenshot({ path: (process.argv[2] ?? os.tmpdir()) + '/start-failed.png' })
    left = 0
    await w.getByRole('button', { name: 'Réessayer' }).click()
    await w.getByText('Vous avez déjà un compte').waitFor({ timeout: 15000 })
  }
  await weak.close()
}
console.log('first file missing: reloads once, then says so with a button')
await browser.close()
