// Scan and typed-change flows in a real phone-size browser (M3), against the local stack:
// real photo preparation on the phone (resize, rotation, metadata), real database and live
// sync, and the AI functions answered by the fake AI (or, with MOCK_AI=1, by a stand-in in
// the browser when the functions cannot run locally).
// Run: npm run db:start, npm run dev, then node e2e/ai.mjs [screenshot-folder]
//   APP_URL (default http://localhost:5173), SUPABASE_URL (default http://127.0.0.1:54321)

import { createRequire } from 'node:module'
import { fillName, startHousehold } from './invite.mjs'
import { readFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const APP = process.env.APP_URL ?? 'http://localhost:5173'
const SUPABASE = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const MAILPIT = 'http://127.0.0.1:54324'
const MOCK = process.env.MOCK_AI === '1'
const PHOTO = new URL('./fixtures/sideways-3200x2400.jpg', import.meta.url).pathname
const shots = process.argv[2]
const email = `scan-${Math.random().toString(36).slice(2, 8)}@test.local`

function check(ok, what) {
  if (!ok) throw new Error(`FAILED: ${what}`)
  console.log(`ok  ${what}`)
}

/** Width and height from a JPEG's frame header. */
function jpegSize(buf) {
  for (let i = 2; i < buf.length - 9; ) {
    if (buf[i] !== 0xff) return null
    const marker = buf[i + 1]
    const len = buf.readUInt16BE(i + 2)
    if (marker >= 0xc0 && marker <= 0xc2) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) }
    i += 2 + len
  }
  return null
}

async function codeFor(address) {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`).then((r) => r.json())
    if (r.messages?.length) {
      const m = await fetch(`${MAILPIT}/api/v1/message/${r.messages[0].ID}`).then((r) => r.json())
      return m.Text.match(/\b(\d{6})\b/)[1]
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('no email for ' + address)
}

// Stand-in answers shaped like the functions' answers with the fake AI (supabase/functions/_shared/ai/fake.ts).
function mockPhotos(photos) {
  const base = { quantity: null, unit: null, confidence: 0.9, couldFreeze: false, question: null, choices: [], matchId: null }
  const items = photos.flatMap((p, photo) =>
    p.location === 'fridge'
      ? [
          { ...base, name: 'Milk 2%', canonicalName: 'milk', category: 'dairy', quantity: 2, unit: 'L', location: 'fridge', couldFreeze: true, photo },
          { ...base, name: 'Leftovers container', canonicalName: 'leftovers', category: 'leftovers', location: 'fridge', confidence: 0.4,
            couldFreeze: true, question: 'What is in the blue container?', choices: ['Soup', 'Chili'], photo },
        ]
      : [{ ...base, name: 'Frozen peas', canonicalName: 'pea', category: 'frozen', quantity: 500, unit: 'g', location: p.location, photo }],
  )
  return { items, model: 'mock', used: 1, limit: 30 }
}

async function mockText(route) {
  const headers = { apikey: route.request().headers()['apikey'], authorization: route.request().headers()['authorization'] }
  const rows = await fetch(`${SUPABASE}/rest/v1/inventory_items?select=id,canonical_name&deleted_at=is.null`, { headers }).then((r) => r.json())
  // A dish cooked at home: no change, the dish for the app to find recipes for.
  if (/pea soup/.test(route.request().postDataJSON().text)) return { changes: [], recipe: null, cooked: ['pea soup'], model: 'mock', used: 2, limit: 60 }
  const milk = rows.find((r) => r.canonical_name === 'milk')
  const change = { action: 'remove', itemId: milk?.id ?? null, candidateIds: [], name: 'milk', canonicalName: 'milk', category: 'other',
    quantity: null, unit: null, location: null, confidence: 0.9, question: milk ? null : '“milk” is not in the inventory.', unmatched: !milk, removedAs: 'used' }
  return { changes: [change], recipe: null, cooked: [], model: 'mock', used: 1, limit: 60 }
}

/** Recipes for the cooked dish: one uses the frozen peas (as the fake AI would). */
async function mockRecipes(route) {
  const headers = { apikey: route.request().headers()['apikey'], authorization: route.request().headers()['authorization'] }
  const rows = await fetch(`${SUPABASE}/rest/v1/inventory_items?select=id,name&deleted_at=is.null`, { headers }).then((r) => r.json())
  const peas = rows.find((r) => r.name === 'Frozen peas')
  const recipe = { title: 'Pea soup', mealType: 'supper', minutes: 30, difficulty: 'easy', servings: 4, steps: ['Cook.'], source: null,
    ingredients: [{ name: 'Frozen peas', quantity: '500 g', status: 'have', itemId: peas?.id ?? null }, { name: 'Salt', quantity: null, status: 'staple', itemId: null }] }
  return { recipes: [recipe], cached: false, model: 'mock', used: 1, limit: 40 }
}

// With HEADERS_FILE the test rewrites page responses, and Chrome then treats the page as coming
// from the internet and blocks its calls to the local Supabase (local network protection).
// Hosted, Supabase is on the internet too, so that check is turned off for this test only.
const browser = await chromium.launch(
  process.env.HEADERS_FILE ? { args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] } : {},
)
// HEADERS_FILE=apps/web/dist/_headers applies the hosted app's security headers to every page,
// as Cloudflare does, and any Content-Security-Policy violation fails the test. The service
// worker is blocked then, so every page really comes through the headers.
const HEADERS = process.env.HEADERS_FILE
const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'en-CA', ...(HEADERS ? { serviceWorkers: 'block' } : {}) })
const cspViolations = []
if (HEADERS) {
  // Rules apply in file order to the paths they match ("*" matches anything): "! Name" removes
  // a header set by an earlier rule, "Name: value" sets one (Cloudflare's _headers behaviour).
  const rules = []
  for (const line of readFileSync(HEADERS, 'utf8').split('\n')) {
    if (/^\S/.test(line)) {
      const pattern = new RegExp('^' + line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
      rules.push({ pattern, set: {}, unset: [] })
    } else if (/^\s+!\s*[\w-]+/.test(line)) rules.at(-1).unset.push(line.trim().slice(1).trim().toLowerCase())
    else if (/^\s+[\w-]+:/.test(line)) rules.at(-1).set[line.slice(0, line.indexOf(':')).trim().toLowerCase()] = line.slice(line.indexOf(':') + 1).trim()
  }
  await ctx.route(`${APP}/**`, async (route) => {
    const response = await route.fetch()
    const headers = { ...response.headers() }
    const path = new URL(route.request().url()).pathname
    for (const r of rules.filter((x) => x.pattern.test(path))) {
      for (const name of r.unset) delete headers[name]
      Object.assign(headers, r.set)
    }
    await route.fulfill({ response, headers })
  })
}
const page = await ctx.newPage()
page.on('console', (m) => /Content Security Policy|Content-Security-Policy/i.test(m.text()) && cspViolations.push(m.text()))
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
// On any failure, keep a picture of the screen for the CI artifact.
process.on('uncaughtException', async (e) => {
  console.error(e)
  if (cspViolations.length) console.error('Security-policy violations:', cspViolations)
  // What the screen said (test data only), so a failure in CI can be read from the log.
  const text = await page.locator('body').innerText({ timeout: 2_000 }).catch(() => '(no page text)')
  console.error(`Page ${page.url()} showed:\n${text.slice(0, 1500)}`)
  if (shots) {
    await mkdir(shots, { recursive: true })
    await page.screenshot({ path: `${shots}/failure.png` }).catch(() => {})
  }
  process.exit(1)
})

/** Photos of each analyze-photo request, in the order they arrived. */
const photoRequests = []
await page.route('**/functions/v1/analyze-photo', async (route) => {
  const photos = route.request().postDataJSON().photos
  photoRequests.push(photos)
  if (MOCK) await route.fulfill({ json: mockPhotos(photos) })
  else await route.continue()
})
await page.route('**/functions/v1/parse-text-update', async (route) => {
  if (MOCK) await route.fulfill({ json: await mockText(route) })
  else await route.continue()
})
let streamed = 0
await page.route('**/functions/v1/suggest-recipes', async (route) => {
  if (!MOCK || route.request().method() !== 'POST') return route.continue()
  const answer = await mockRecipes(route)
  if (!route.request().postDataJSON().stream) return route.fulfill({ json: answer })
  // The Recipes tab asks for a stream: one event per recipe, then the end.
  streamed++
  const { recipes, ...done } = answer
  const events = [...recipes.map((recipe) => ({ recipe })), { done: true, complete: true, ...done }]
  await route.fulfill({ contentType: 'text/event-stream; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') })
})
const flyerRequests = []
await page.route('**/functions/v1/read-flyer', async (route) => {
  const body = route.request().postDataJSON()
  flyerRequests.push(body)
  if (!MOCK) return route.continue()
  const until = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10)
  await route.fulfill({ json: { deals: body.list.slice(0, 2).map((name, i) => ({ name, brand: null, price: i ? 4.99 : 3.49, per: 'item', size: null, until, listItem: name })), used: 1, limit: 30 } })
})
const listRequests = []
await page.route('**/functions/v1/read-list', async (route) => {
  listRequests.push(route.request().postDataJSON())
  if (!MOCK) return route.continue()
  // The fake AI's answer (supabase/functions/_shared/ai/fake.ts).
  await route.fulfill({ json: { lines: [['Oat milk', '2 L'], ['Paper towels', null], ['Leeks', '3', true], ['Mustard', null, false, true]].map(([name, quantity, unsure = false, crossedOut = false]) => ({ name, quantity, unsure, crossedOut })), used: 1, limit: 100 } })
})
await page.route('**/functions/v1/check-item', async (route) => {
  if (MOCK) await route.fulfill({ json: { suggestion: { category: 'eggs', why: 'This category fits the new name better.' }, used: 1, limit: 60 } })
  else await route.continue()
})

// Sign in and create a household.
await page.goto(APP)
await page.getByText('Already have an account?').click()
await page.getByLabel('Email').fill(email)
await page.getByRole('button', { name: 'Send me a code' }).click()
await page.getByLabel('6-digit code').fill(await codeFor(email))
await page.getByRole('button', { name: 'Sign in' }).click()
await fillName(page, 'Sam')
await startHousehold(page)
await page.getByRole('heading', { name: 'Welcome, Sam!' }).waitFor()

// Scan: one photo of the fridge, one of the freezer.
await page.goto(`${APP}/inventory`)
await page.getByRole('link', { name: 'Scan a photo' }).click()
await page.getByTestId('camera-input').setInputFiles(PHOTO)
await page.getByRole('radio', { name: 'Freezer' }).click()
await page.getByTestId('gallery-input').setInputFiles(PHOTO)
if (shots) await page.screenshot({ path: `${shots}/1-scan.png` })
await page.getByRole('button', { name: 'Analyze 2 photos' }).click()
await page.getByRole('heading', { name: 'Detected items' }).waitFor({ timeout: 30_000 })
if (shots) {
  await page.screenshot({ path: `${shots}/2-review.png`, fullPage: true })
  await page.mouse.wheel(0, 5000)
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${shots}/2b-review-bottom.png` })
}
// The buttons must not hide behind the bottom tabs once scrolled to the end.
await page.mouse.wheel(0, 5000)
await page.waitForTimeout(300)
const navTop = await page.getByRole('navigation').last().evaluate((n) => n.getBoundingClientRect().top)
const retakeBottom = await page.getByRole('button', { name: 'Retake photos' }).evaluate((b) => b.getBoundingClientRect().bottom)
check(retakeBottom <= navTop, `review buttons above the bottom tabs when scrolled (${Math.round(retakeBottom)} ≤ ${Math.round(navTop)})`)

// What the phone sent: shrunk, upright, no camera details, tagged with its place.
check(photoRequests.length === 2 && photoRequests.every((r) => r.length === 1), 'each photo sent in its own request')
const sentPhotos = photoRequests.flat()
check(sentPhotos.map((p) => p.location).sort().join() === 'freezer,fridge', 'each photo tagged with its place')
for (const p of sentPhotos) {
  const jpg = Buffer.from(p.data, 'base64')
  const size = jpegSize(jpg)
  check(jpg[0] === 0xff && jpg[1] === 0xd8, 'photo is a JPEG')
  check(size?.width === 960 && size?.height === 1280, `sideways 3200×2400 photo sent upright at 960×1280 (got ${size?.width}×${size?.height})`)
  check(!jpg.includes('Exif') && !jpg.includes('TestCam'), 'camera details removed')
  check(jpg.length < 400_000, `photo is small (${Math.round(jpg.length / 1024)} KB, original ${Math.round(readFileSync(PHOTO).length / 1024)} KB)`)
}

// Nothing is saved before Confirm: a second screen of the same account sees an empty inventory.
const other = await ctx.newPage()
await other.goto(`${APP}/inventory`)
await other.getByText(/Your inventory is empty/).waitFor()
check(true, 'nothing saved before Confirm')

const confirm = page.getByRole('button', { name: 'Confirm 3 items' })
check(await confirm.isDisabled(), 'Confirm waits for the question to be answered')
await page.getByRole('group', { name: 'What is in the blue container?' }).getByRole('button', { name: 'Chili' }).click()
await confirm.click()
await page.getByRole('group', { name: 'Items', exact: true }).waitFor()
const names = async (p) => (await p.getByRole('group', { name: 'Items', exact: true }).getByRole('link').allTextContents()).join(' | ')
await page.waitForURL('**/inventory')
const list = page.getByRole('group', { name: 'Items', exact: true })
for (const n of ['Milk 2%', 'Chili', 'Frozen peas']) await list.getByText(n, { exact: true }).waitFor({ timeout: 10_000 })
const saved = await names(page)
for (const n of ['Milk 2%', 'Chili', 'Frozen peas']) check(saved.includes(n), `${n} saved`)
await other.getByRole('group', { name: 'Items', exact: true }).getByText('Chili').waitFor({ timeout: 5_000 })
check(true, 'the other screen got the items by live sync')
if (shots) await page.screenshot({ path: `${shots}/3-inventory.png` })

// Typed change from Home's bar (2026-12-20): "We finished the milk" finds "Milk 2%" through its
// saved simple name, read at once, and counts it as eaten.
await page.getByRole('link', { name: 'Home' }).click()
await page.getByRole('textbox', { name: 'Tell the app what you ate, threw out or bought' }).fill('We finished the milk')
await page.getByRole('button', { name: 'Send' }).click()
await page.getByText('Milk 2%: eaten or used up').waitFor({ timeout: 30_000 })
check(true, '"We finished the milk" proposes removing Milk 2%, eaten')
if (shots) await page.screenshot({ path: `${shots}/4-typed.png` })
await page.getByRole('button', { name: 'Confirm 1 change' }).click()
await page.waitForURL('**/inventory')
await page.getByRole('group', { name: 'Items', exact: true }).getByText('Chili', { exact: true }).waitFor({ timeout: 10_000 })
await page.getByRole('group', { name: 'Items', exact: true }).getByText('Milk 2%', { exact: true }).waitFor({ state: 'detached', timeout: 10_000 })
check(!(await names(page)).includes('Milk 2%'), 'Milk 2% removed after Confirm')

// A dish cooked at home (2026-12-21): recipes for it are looked for at once; the closest is
// picked and what it used comes off (the peas here, all used).
await page.getByRole('link', { name: 'Home' }).click()
await page.getByRole('textbox', { name: 'Tell the app what you ate, threw out or bought' }).fill('We made a pea soup for supper')
await page.getByRole('button', { name: 'Send' }).click()
const dish = page.getByRole('region', { name: 'You cooked: pea soup' })
await dish.getByRole('radio').first().waitFor({ timeout: 30_000 })
check(true, '"We made a pea soup" looks for recipes for it')
const peaRecipe = dish.getByRole('radio', { name: /Frozen peas/ }).first()
await peaRecipe.check()
await dish.getByRole('button', { name: 'All used: Frozen peas' }).click()
if (shots) await page.screenshot({ path: `${shots}/4b-cooked.png`, fullPage: true })
await dish.getByRole('button', { name: 'Update the inventory' }).click()
await dish.getByText(/Inventory updated/).waitFor({ timeout: 10_000 })
await page.goto(`${APP}/inventory`)
await page.getByRole('group', { name: 'Items', exact: true }).getByText('Chili', { exact: true }).waitFor({ timeout: 10_000 })
check(!(await names(page)).includes('Frozen peas'), 'the cooked dish took the peas off')

// Rename check: renaming Chili to Eggs suggests the Eggs category (the check-item function).
await page.getByRole('group', { name: 'Items', exact: true }).getByText('Chili', { exact: true }).click()
const nameField = page.getByLabel('Name', { exact: true })
await nameField.fill('Eggs')
await nameField.blur()
await page.getByText('Category: Eggs').waitFor({ timeout: 30_000 })
check(true, 'renaming Chili to Eggs suggests the Eggs category')
await page.getByRole('button', { name: 'Keep as is' }).click()
check((await nameField.inputValue()) === 'Eggs', 'Keep as is leaves the typed name')

// Scan a flyer (A1): a page for Maxi, read by the read-flyer function, its deals for the list kept as sale prices.
await page.goto(`${APP}/list`)
for (const item of ['Butter', 'Coffee']) {
  await page.getByLabel('Add an item').fill(item)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('checkbox', { name: new RegExp(item) }).waitFor()
}
await page.goto(`${APP}/prices/flyer`)
await page.getByRole('radio', { name: 'Maxi' }).check()
await page.getByTestId('flyer-gallery').setInputFiles(PHOTO)
await page.getByRole('heading', { name: 'Flyer: Maxi' }).waitFor({ timeout: 30_000 })
const page1 = Buffer.from(flyerRequests[0].pages[0], 'base64')
const flyerSize = jpegSize(page1)
check(flyerSize && Math.max(flyerSize.width, flyerSize.height) === 2048, `flyer page resized to 2048 px on the long side (${flyerSize?.width}×${flyerSize?.height})`)
check(JSON.stringify(flyerRequests[0].list.sort()) === JSON.stringify(['Butter', 'Coffee']), 'the list still to buy goes with the page')
await page.getByRole('button', { name: 'Keep 2 prices' }).click()
await page.getByRole('heading', { name: 'Price Check' }).waitFor()
await page.getByRole('region', { name: 'Butter' }).getByRole('button', { name: /^Butter/ }).click()
await page.getByRole('region', { name: 'Butter' }).getByText(/Flyer price until/).waitFor({ timeout: 10_000 })
check(true, 'flyer deals become Maxi sale prices until the flyer ends')

// Scan a written list (2026-12-23): a photo, read by the read-list function, its lines checked then added.
await page.goto(`${APP}/list`)
await page.getByRole('link', { name: 'Scan a written list' }).click()
await page.getByTestId('list-gallery').setInputFiles(PHOTO)
await page.getByRole('heading', { name: 'Check the list' }).waitFor({ timeout: 30_000 })
const listSize = jpegSize(Buffer.from(listRequests[0].photos[0], 'base64'))
check(listSize && Math.max(listSize.width, listSize.height) === 2048, `list photo resized to 2048 px on the long side (${listSize?.width}×${listSize?.height})`)
check(!(await page.getByRole('checkbox', { name: 'Add Mustard' }).isChecked()), 'a line crossed out on paper is not ticked')
await page.getByRole('textbox', { name: 'Item 3', exact: true }).fill('Green leeks')
await page.getByRole('button', { name: 'Add 3 items' }).click()
await page.getByRole('checkbox', { name: /Green leeks · 3/ }).waitFor()
check((await page.getByRole('checkbox', { name: /Oat milk · 2 L|Paper towels/ }).count()) === 2 && (await page.getByRole('checkbox', { name: /Mustard/ }).count()) === 0, 'the checked lines of a written list go on the shopping list')

// The Recipes tab: recipes arrive as server-sent events and show as cards.
await page.goto(`${APP}/recipes`)
await page.getByRole('article').first().waitFor({ timeout: 30_000 })
await page.getByRole('button', { name: 'More suggestions' }).waitFor({ timeout: 30_000 })
check(!MOCK || streamed > 0, 'the Recipes tab shows the streamed recipes')

if (HEADERS) {
  // The policy is really applied: a request to another site is refused by the browser.
  const blocked = await page.evaluate(() => fetch('https://example.com/steal', { mode: 'no-cors' }).then(() => false, () => true))
  check(blocked, 'security policy refuses sending data to another site')
  const byApp = cspViolations.filter((v) => !v.includes('/steal'))
  check(byApp.length === 0, `no security-policy violations by the app${byApp.length ? `: ${byApp.join(' | ')}` : ''}`)
}

// A file still being served when the browser closes would fail the run after every check passed.
await ctx.unrouteAll({ behavior: 'ignoreErrors' })
await browser.close()
console.log(`\nAll checks passed (${MOCK ? 'stand-in AI in the browser' : 'AI functions with the fake AI'}).`)
