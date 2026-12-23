// Moving around as on the phone, in a real browser on the LOCAL stack: what was typed is still there
// after Back, a new screen opens at its top, Back returns to the same place in a long list, and a
// food removed by mistake comes back.
// Run: like e2e/offline.mjs (the app built against the local stack, on port 4173), then
//      node e2e/back.mjs <screenshot-folder>
import assert from 'node:assert/strict'
import os from 'node:os'
import { createRequire } from 'node:module'
import { fillName, startHousehold } from './invite.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const APP = process.env.APP_URL ?? 'http://localhost:4173'
const MAILPIT = 'http://127.0.0.1:54324'
const shots = process.argv[2] ?? os.tmpdir()
const email = `dave-${Math.random().toString(36).slice(2, 8)}@test.local`
async function codeFor(email) {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`).then((r) => r.json())
    if (r.messages?.length) return (await fetch(`${MAILPIT}/api/v1/message/${r.messages[0].ID}`).then((r) => r.json())).Text.match(/\b(\d{6})\b/)[1]
    await new Promise((r) => setTimeout(r, 250))
  }
}
const browser = await chromium.launch()
const p = await (await browser.newContext({ ...devices['Pixel 7'] })).newPage()
p.setDefaultTimeout(10_000)
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
const y = () => p.evaluate(() => Math.round(window.scrollY))
try {
  await p.goto(APP)
  await p.getByText('Already have an account?').click()
  await p.getByLabel('Email').fill(email)
  await p.getByRole('button', { name: 'Send me a code' }).click()
  await p.getByLabel('6-digit code').fill(await codeFor(email))
  await p.getByRole('button', { name: 'Sign in' }).click()
  await fillName(p, 'Dave')
  await startHousehold(p)

  const name = p.getByRole('textbox', { name: 'Name', exact: true })
  const foods = ['Apples', 'Bread', 'Carrots', 'Cheddar', 'Eggs', 'Ham', 'Milk', 'Rice', 'Salsa', 'Yogurt']
  await p.getByRole('link', { name: 'Inventory' }).first().click()
  for (const food of foods) {
    await p.getByRole('link', { name: 'Add item' }).last().click()
    await name.fill(food)
    await p.getByRole('button', { name: 'Add to inventory' }).click()
    await p.getByRole('group', { name: 'Items' }).getByText(food, { exact: true }).waitFor()
  }

  await p.getByRole('link', { name: 'Add item' }).last().click()
  await name.fill('Half typed')
  await p.getByRole('navigation').getByRole('link', { name: 'List' }).click()
  await p.getByLabel('Add an item').waitFor()
  await p.goBack()
  assert.equal(await name.inputValue(), 'Half typed')
  console.log('ok   what was typed is there after Back')

  await p.goBack()
  const rows = p.getByRole('group', { name: 'Items' }).locator('a[href^="/inventory/"]')
  await rows.nth(foods.length - 1).waitFor()
  await p.evaluate(() => window.scrollTo(0, 99_999))
  const was = await y()
  assert.ok(was > 200, `the list is long enough to scroll (${was})`)
  await rows.last().click()
  await name.waitFor()
  assert.equal(await y(), 0)
  console.log('ok   an item opened from the bottom of the list shows from its top')
  await p.goBack()
  await rows.last().waitFor()
  await p.waitForFunction((at) => Math.abs(window.scrollY - at) < 5, was)
  console.log('ok   Back returns to the same place in the list')

  await rows.last().click()
  await p.getByRole('button', { name: 'Remove from inventory' }).click()
  await p.getByRole('button', { name: 'Used it all' }).click()
  await p.getByText(/: used it all\./).waitFor()
  await p.screenshot({ path: `${shots}/finished-bar.png` })
  assert.equal(await rows.count(), foods.length - 1)
  await p.getByRole('button', { name: 'Undo' }).click()
  await rows.nth(foods.length - 1).waitFor()
  console.log('ok   a food removed from its page comes back with Undo')
} catch (e) {
  await p.screenshot({ path: `${shots}/back-failed.png` })
  throw e
} finally {
  await browser.close()
}
