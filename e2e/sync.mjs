// Two phones (Pixel 7 size) on the LOCAL stack: sign-in by emailed code (Mailpit), shared
// household, then times each live change between them. M2 "Done when": under 2 s.
// Run: npm run db:start, npm run dev, then node e2e/sync.mjs [screenshot-folder]
// (Playwright must be installed: it is preinstalled in the cloud dev container.)

import { createRequire } from 'node:module'
import { fillName, startHousehold } from './invite.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const APP = process.env.APP_URL ?? 'http://localhost:5173'
const MAILPIT = 'http://127.0.0.1:54324'
const rand = Math.random().toString(36).slice(2, 8)
const shots = process.argv[2]

async function codeFor(email) {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`).then((r) => r.json())
    if (r.messages?.length) {
      const m = await fetch(`${MAILPIT}/api/v1/message/${r.messages[0].ID}`).then((r) => r.json())
      return m.Text.match(/\b(\d{6})\b/)[1]
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('no email for ' + email)
}

async function signIn(page, email) {
  await page.goto(APP)
  await page.getByText('Already have an account?').click()
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Send me a code' }).click()
  await page.getByLabel('6-digit code').fill(await codeFor(email))
  await page.getByRole('button', { name: 'Sign in' }).click()
}

const browser = await chromium.launch()
const ctxA = await browser.newContext({ ...devices['Pixel 7'], locale: 'en-CA' })
const ctxB = await browser.newContext({ ...devices['Pixel 7'], locale: 'en-CA' })
const a = await ctxA.newPage()
const b = await ctxB.newPage()
for (const p of [a, b]) p.on('pageerror', (e) => console.log('PAGE ERROR', e.message))

await signIn(a, `alice-${rand}@test.local`)
await fillName(a, 'Alice')
await startHousehold(a)
await a.getByRole('heading', { name: 'Welcome, Alice!' }).waitFor()
await a.getByRole('link', { name: 'More' }).click()
await a.getByRole('link', { name: /^Household/ }).click()
await a.getByRole('button', { name: 'Create an invite' }).click()
const code = (await a.locator('p.font-mono').textContent()).replace('-', '')

await signIn(b, `bob-${rand}@test.local`)
await fillName(b, 'Bob')
await b.getByLabel('Invitation code').fill(code)
await b.getByRole('button', { name: 'Join household' }).click()
await b.getByRole('heading', { name: 'Welcome, Bob!' }).waitFor()
await b.getByRole('region', { name: 'Update status' }).getByText('Up to date').waitFor()

await a.goto(`${APP}/inventory`)
await b.goto(`${APP}/inventory`)
await a.getByText(/Your inventory is empty/).waitFor()
await b.getByText(/Your inventory is empty/).waitFor()
await new Promise((r) => setTimeout(r, 1500)) // let both live feeds connect

const results = []
async function timed(label, action, check) {
  await action()
  const t0 = Date.now()
  await check()
  const ms = Date.now() - t0
  results.push([label, ms])
  console.log(`${label}: ${ms} ms`)
}

// 1. Alice adds milk; Bob sees it.
await a.getByRole('link', { name: 'Add item' }).click()
await a.getByLabel('Name').fill('Milk 2%')
await a.getByLabel('Category').selectOption('dairy')
await a.getByLabel('Quantity').fill('2')
await a.getByLabel('Unit').fill('L')
const d = new Date(Date.now() + 3 * 864e5)
await a.getByLabel('Expiry date').fill(d.toISOString().slice(0, 10))
await timed('add (Alice → Bob)', () => a.getByRole('button', { name: 'Add to inventory' }).click(), () =>
  b.getByRole('group', { name: 'Items' }).getByText('Milk 2%').waitFor({ timeout: 5000 }))

// 2. Bob moves it to the freezer; Alice sees it.
await b.getByRole('link', { name: /Milk 2%/ }).click()
await b.getByRole('radio', { name: 'Freezer' }).click()
await timed('move to freezer (Bob → Alice)', () => b.getByRole('button', { name: 'Save' }).click(), () =>
  a.getByRole('group', { name: 'Items' }).getByText(/Freezer/).waitFor({ timeout: 5000 }))
if (shots) await a.screenshot({ path: `${shots}/inventory-a.png` })

// 3. Bob goes offline; Alice adds bread; Bob catches up when back online.
await ctxB.setOffline(true)
await b.getByText(/You are offline/).waitFor()
if (shots) await b.screenshot({ path: `${shots}/inventory-offline.png` })
await a.getByRole('link', { name: 'Add item' }).click()
await a.getByLabel('Name').fill('Bread')
await a.getByLabel('Category').selectOption('bakery')
await a.getByRole('radio', { name: 'Pantry' }).click()
await a.getByRole('button', { name: 'Add to inventory' }).click()
await a.getByRole('group', { name: 'Items' }).getByText('Bread').waitFor()
await timed('catch-up after reconnect (Bob)', () => ctxB.setOffline(false), () =>
  b.getByRole('group', { name: 'Items' }).getByText('Bread').waitFor({ timeout: 15000 }))

// 4. Alice removes the milk; Bob sees it disappear.
await a.getByRole('link', { name: /Milk 2%/ }).click()
await a.getByRole('button', { name: 'Remove from inventory' }).click()
await timed('remove (Alice → Bob)', () => a.getByRole('group', { name: 'Remove from inventory' }).getByRole('button', { name: 'Used it all' }).click(), () =>
  b.getByRole('group', { name: 'Items' }).getByText('Milk 2%').waitFor({ state: 'detached', timeout: 5000 }))

if (shots) {
  await b.goto(APP)
  await b.getByRole('region', { name: 'Update status' }).getByText('Up to date').waitFor()
  await b.screenshot({ path: `${shots}/home-b.png`, fullPage: true })
  await b.goto(`${APP}/inventory/new`)
  await b.screenshot({ path: `${shots}/add-item.png` })
  await b.goto(`${APP}/more`)
  await b.screenshot({ path: `${shots}/settings.png`, fullPage: true })
}

await browser.close()
const worst = Math.max(...results.filter(([l]) => !l.startsWith('catch-up')).map(([, ms]) => ms))
console.log(worst < 2000 ? `PASS: every live change arrived in under 2 s (worst ${worst} ms)` : `FAIL: worst ${worst} ms`)
if (!(worst < 2000)) process.exit(1)
