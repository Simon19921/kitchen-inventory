// Does everything fit? Every main screen in French, with very long food names, on a narrow phone
// (320x640), a common one (360x740) and that one with the text at 150%. It fails (exit 1) when:
//   - the page scrolls sideways;
//   - something visible goes past the left or right edge of the screen, outside a sideways scroller;
//   - two buttons, links or fields overlap;
//   - with the page scrolled to its end, a button, link or field is still covered by something;
//   - a text is squeezed into a column so narrow that its words break in the middle;
//   - the cooking timers take more than a third of the screen, or the page keeps the wrong room for their bar;
//   - a screen can't be reached (one of its steps fails).
// The AI functions are answered in the browser, and so are the removals (nothing is deleted).
// Run: npm run db:start, then build and preview the app (or npm run dev), then
//   node e2e/layout.mjs [picture-folder]      APP_URL (default http://localhost:5173)
// VERBOSE=1 also lists the texts cut with "…" or spilling out of their box (never a failure).

import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { appInviteCode } from './invite.mjs'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const APP = process.env.APP_URL ?? 'http://localhost:5173'
const SUPABASE = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const MAILPIT = 'http://127.0.0.1:54324'
const PHOTO = new URL('./fixtures/sideways-3200x2400.jpg', import.meta.url).pathname
const LANG = 'fr-CA'
const shots = process.argv[2]
const SIZES = [
  { name: '320x640', width: 320, height: 640, text: 100 },
  { name: '360x740', width: 360, height: 740, text: 100 },
  { name: '360x740 text 150%', width: 360, height: 740, text: 150 },
]

const dict = JSON.parse(readFileSync(new URL(`../apps/web/src/i18n/locales/${LANG}.json`, import.meta.url), 'utf8'))
/** The app's own text for a key, so the test follows wording changes. */
const t = (key, vars = {}) => key.split('.').reduce((o, k) => o[k], dict).replace(/\{\{(\w+)\}\}/g, (_, v) => String(vars[v]))

// ---------------------------------------------------------------------------------------------
// The household: long names, long amounts, long recipe titles.

const COTTAGE = 'Fromage cottage sans lactose 1 % biologique'
/** Its id in the household: the AI's answers change this food, so the reviews say where it is. */
const COTTAGE_ID = crypto.randomUUID()
const PIE = 'Restes : Pâté chinois aux lentilles et patates douces'
const ONE_WORD = 'Anticonstitutionnellement-Superlongmotsansespacedutout'
const CHICKEN = 'Poitrines de poulet désossées sans peau'
const PIE_TITLE = `${PIE} à la mijoteuse`
const MEMBER = 'alexandrine-frederique.tremblay-gagnon1984'

const card = {
  mealType: 'supper', minutes: 95, difficulty: 'medium', servings: 12,
  ingredients: [
    { name: CHICKEN, quantity: '1 1/2 kg (environ 12 morceaux)', status: 'have', itemId: null },
    { name: COTTAGE, quantity: '2 1/4 tasses', status: 'missing', itemId: null },
    { name: ONE_WORD, quantity: '12 paquets', status: 'missing', itemId: null },
    { name: 'Sel', quantity: null, status: 'staple', itemId: null },
  ],
  steps: [
    'Préchauffer le four à 350 °F. Faire revenir les oignons 10 minutes à feu moyen-doux en remuant régulièrement pour éviter qu’ils collent au fond.',
    'Laisser mijoter 1 h 30.',
    'Servir avec du persil.',
  ],
}

/** Asked once: `supabase status` is slow, and invite.mjs then reads it from the environment too. */
function secretKey() {
  if (process.env.SUPABASE_SECRET_KEY) return process.env.SUPABASE_SECRET_KEY
  const env = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  const m = env.match(/^SECRET_KEY="?([^"\n]+)"?$/m)
  if (!m) throw new Error('No SECRET_KEY in `supabase status`; is the local stack running?')
  return (process.env.SUPABASE_SECRET_KEY = m[1])
}

/** A call to the local database or auth service with the secret key. */
async function admin(path, rows) {
  const key = secretKey()
  const r = await fetch(SUPABASE + path, {
    method: rows ? 'POST' : 'GET',
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'return=representation' },
    body: rows && JSON.stringify(rows),
  })
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`)
  return r.json()
}
const insert = (table, rows) => admin(`/rest/v1/${table}`, rows)

async function fill(email) {
  const { users } = await admin('/auth/v1/admin/users?per_page=1000')
  const user = users.find((u) => u.email === email)
  const [{ household_id }] = await admin(`/rest/v1/household_members?select=household_id&user_id=eq.${user.id}`)
  const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })

  const named = [
    [COTTAGE, 'dairy', 12, 'paquets', 'fridge'],
    [PIE, 'leftovers', 4, 'portions', 'fridge'],
    ['Lait 2 %', 'dairy', 2, 'L', 'fridge'],
    ['Chili', 'leftovers', 3, 'portions', 'fridge'],
    [CHICKEN, 'meat', 1200, 'g', 'fridge'],
    [ONE_WORD, 'other', 999999, 'paquets', 'fridge'],
    ['Pain', 'bakery', 1, null, 'pantry'],
    ['Petits pois surgelés extra-fins', 'frozen', 12, 'paquets', 'freezer'],
  ].map(([name, category, quantity, unit, location], i) => ({
    id: name === COTTAGE ? COTTAGE_ID : crypto.randomUUID(), name, category, quantity, unit, location, household_id,
    expires_on: day(i - 2), expiry_estimated: i % 2 === 0, opened_on: i === 0 || i === 2 ? day(-1) : null,
  }))
  // Enough more for long, scrolling lists.
  const filler = Array.from({ length: 60 }, (_, i) => ({
    id: crypto.randomUUID(),
    name: `Sauce tomate aux fines herbes numéro ${i + 1}`,
    category: ['canned', 'condiments', 'grains', 'snacks', 'produce', 'fruit'][i % 6],
    quantity: i % 5 ? 12 : null, unit: i % 5 ? 'paquets' : null,
    location: ['fridge', 'pantry', 'freezer'][i % 3], household_id,
    expires_on: i % 7 ? day(i) : null, expiry_estimated: false, opened_on: null,
  }))
  // More food past its date, that stays: "Clear them" is offered from two on. The dry one says "check it".
  const dry = {
    id: crypto.randomUUID(), name: 'Spaghettis de blé entier', category: 'grains', quantity: 450, unit: 'g', location: 'pantry', household_id,
    expires_on: day(-40), expiry_estimated: false, opened_on: null,
  }
  const past = {
    id: crypto.randomUUID(), name: 'Crème sure à l’ancienne 14 %', category: 'dairy', quantity: 500, unit: 'ml', location: 'fridge', household_id,
    expires_on: day(-3), expiry_estimated: false, opened_on: null,
  }
  await insert('inventory_items', [...named, dry, past, ...filler])

  const wanted = [
    [COTTAGE, '12 paquets'],
    [PIE, '1 1/2 tasse (375 mL), environ 12 paquets'],
    [ONE_WORD, '999999 paquets'],
    ['Lait', '2 L'],
    ['Bananes', '12'],
    [CHICKEN, '1,2 kg'],
  ]
  await insert('shopping_list_items', [
    ...wanted.map(([name, quantity], i) => ({ household_id, name, quantity, checked: false, recipe_title: i < 3 ? PIE_TITLE : null })),
    ...Array.from({ length: 55 }, (_, i) => ({ household_id, name: `Yogourt grec à la vanille ${i + 1}`, quantity: i % 3 ? '12 paquets' : null, checked: i > 48, recipe_title: null })),
  ])
  // Regulars not on the list: one at home (bread), the others to buy, so both buttons show.
  const regulars = [...wanted, ['Pain', null], ['Œufs', '12'], ['Beurre', '454 g'], ['Jus d’orange', '1,75 L']]
  await insert('regular_items', regulars.map(([name, quantity]) => ({ household_id, name, quantity })))

  const saved = await insert('saved_recipes', [PIE_TITLE, ONE_WORD, 'Chili'].map((title, i) => ({
    household_id, title, title_key: title.toLowerCase(), recipe: card, starred: i === 0,
    source_site: i === 0 ? 'ricardocuisine.com' : null,
    source_url: i === 0 ? 'https://www.ricardocuisine.com/recettes/5541' : null,
  })))
  await insert('meal_plan', [[0, 'supper'], [0, 'lunch'], [1, 'supper'], [2, 'breakfast']].map(([offset, meal], i) => ({
    household_id, day: day(offset), meal, saved_recipe_id: saved[i % 3].id, leftovers: i === 1,
  })))
}

// ---------------------------------------------------------------------------------------------
// What the AI functions would answer.

const found = { quantity: null, unit: null, confidence: 0.9, couldFreeze: false, question: null, choices: [], matchId: null, location: 'fridge', photo: 0 }
const photoAnswer = {
  items: [
    { ...found, name: COTTAGE, canonicalName: 'cottage', category: 'dairy', quantity: 12, unit: 'paquets', couldFreeze: true, matchId: COTTAGE_ID },
    { ...found, name: PIE, canonicalName: 'leftovers', category: 'leftovers', confidence: 0.4, couldFreeze: true, box: [550, 300, 750, 600],
      question: 'Qu’y a-t-il dans le contenant bleu au fond de la tablette du haut ?', choices: ['Restes de soupe aux lentilles corail', 'Chili végétarien aux haricots noirs'] },
    { ...found, name: ONE_WORD, canonicalName: 'x', category: 'other', quantity: 999999, unit: 'paquets' },
    ...Array.from({ length: 8 }, (_, i) => ({ ...found, name: `Lait 2 % numéro ${i + 1}`, canonicalName: `milk${i}`, category: 'dairy', quantity: 2, unit: 'L' })),
  ],
  unnamed: 3, model: 'stand-in', used: 1, limit: 30,
}
const change = { itemId: null, candidateIds: [], quantity: null, unit: null, location: null, confidence: 0.9, question: null, unmatched: false, removedAs: null }
const textAnswer = {
  changes: [
    { ...change, action: 'add', name: COTTAGE, canonicalName: 'cottage', category: 'dairy', quantity: 12, unit: 'paquets', location: 'fridge' },
    { ...change, action: 'update', itemId: COTTAGE_ID, name: COTTAGE, canonicalName: 'cottage', category: 'dairy', quantity: 6, unit: 'paquets', openedDaysAgo: 0 },
    { ...change, action: 'move', itemId: COTTAGE_ID, name: COTTAGE, canonicalName: 'cottage', category: 'dairy', location: 'freezer' },
    { ...change, action: 'add', name: PIE, canonicalName: 'leftovers', category: 'leftovers', quantity: 4, unit: 'portions', location: 'freezer' },
    { ...change, action: 'remove', name: 'caviar', canonicalName: 'caviar', category: 'other', question: '« caviar » n’est pas dans l’inventaire.', unmatched: true },
  ],
  recipe: null, model: 'stand-in', used: 1, limit: 60,
}
const recipes = [PIE_TITLE, 'Chili aux haricots', 'Poivrons farcis'].map((title) => ({
  ...card, title, source: { site: 'ricardocuisine.com', url: 'https://www.ricardocuisine.com/x' },
}))

async function standIns(page) {
  const post = (json) => (route) => (route.request().method() === 'POST' ? route.fulfill({ json }) : route.fallback())
  // Nothing leaves this machine.
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort())
  await page.route('**/functions/v1/analyze-photo', post(photoAnswer))
  await page.route('**/functions/v1/parse-text-update', post(textAnswer))
  await page.route('**/functions/v1/read-list', post({ lines: [{ name: COTTAGE, quantity: '2 paquets', crossedOut: true, unsure: true }, { name: 'Poireaux', quantity: '3', crossedOut: false, unsure: true }, { name: 'Lait', quantity: null, crossedOut: false, unsure: false }], used: 1, limit: 100 }))
  await page.route('**/functions/v1/suggest-recipes', post({ recipes, cached: false, model: 'stand-in', used: 1, limit: 40 }))
  await page.route('**/rest/v1/recipe_suggestions**', (route) => route.fulfill({ json: [{ recipes }] }))
  // Removals (the "Undo" bars) are only pretended: the three sizes share one household.
  await page.route(/\/rest\/v1\/(inventory_items|shopping_list_items)/, (route) =>
    route.request().method() === 'PATCH' || route.request().method() === 'DELETE' ? route.fulfill({ status: 204 }) : route.fallback())
}

// ---------------------------------------------------------------------------------------------
// The measures, run in the page.

async function measure(width) {
  // Rounded boxes and fractional rem sizes make 1px differences that nobody sees.
  const EDGE = 1
  // Rows pull their icon buttons together with small negative margins: 4px of padding may touch.
  const OVERLAP = 4
  const CONTROLS = 'a[href],button,input,select,textarea,summary,[role=button],[role=radio],[role=checkbox],[role=switch]'
  const out = { problems: [], cuts: [] }
  const say = (e) => {
    const text = (e.getAttribute('aria-label') || e.innerText || e.placeholder || e.type || '').trim().replace(/\s+/g, ' ')
    return `${e.tagName.toLowerCase()} "${text.slice(0, 60)}" [class="${String(e.getAttribute('class') ?? '').slice(0, 60)}"]`
  }
  const visible = (e) => {
    const r = e.getBoundingClientRect()
    return r.width >= 2 && r.height >= 2 && !e.closest('.sr-only') && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  }
  const style = (e) => getComputedStyle(e)
  /** The part of a box that its scrolling or clipping parents let through. */
  const shown = (e, box = e.getBoundingClientRect()) => {
    let { left, right, top, bottom } = box
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = style(p)
      const c = p.getBoundingClientRect()
      if (s.overflowX !== 'visible') [left, right] = [Math.max(left, c.left), Math.min(right, c.right)]
      if (s.overflowY !== 'visible') [top, bottom] = [Math.max(top, c.top), Math.min(bottom, c.bottom)]
      if (s.position === 'fixed') break
    }
    return { left, right, top, bottom, width: right - left, height: bottom - top }
  }
  const inSidewaysScroller = (e) => {
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (['auto', 'scroll'].includes(style(p).overflowX)) return true
    return false
  }
  /** The fixed or sticky bar an element belongs to, if any. */
  const layer = (e) => {
    for (let p = e; p && p !== document.body; p = p.parentElement) if (['fixed', 'sticky'].includes(style(p).position)) return p
    return null
  }

  const sideways = document.documentElement.scrollWidth - width
  if (sideways > EDGE) out.problems.push(`the page scrolls sideways by ${Math.round(sideways)}px`)

  const all = [...document.body.querySelectorAll('*')].filter(visible)

  // Past an edge: only the outermost element is named, not everything inside it.
  const past = new Map()
  for (const e of all) {
    if (inSidewaysScroller(e)) continue
    const r = shown(e)
    const by = Math.max(r.right - width, -r.left)
    if (r.width > 0 && by > EDGE) past.set(e, [by, r.right > width ? 'right' : 'left'])
  }
  for (const [e, [by, side]] of past) if (!past.has(e.parentElement)) out.problems.push(`${say(e)} goes ${Math.round(by)}px past the ${side} edge`)

  // Overlapping controls, inside the open dialog if there is one. A bar that stays on screen and
  // the page scrolling under it are two layers: that case is the "covered at the end" check.
  const dialog = [...document.querySelectorAll('[role=dialog]')].pop()
  const controls = [...(dialog ?? document.body).querySelectorAll(CONTROLS)].filter(visible).map((e) => {
    // A small checkbox or file input is touched through its label.
    const target = ['checkbox', 'radio', 'file'].includes(e.type) ? (e.closest('label') ?? e) : e
    // One box per line for a link that wraps.
    return { e, target, layer: layer(e), boxes: [...target.getClientRects()].map((b) => shown(target, b)).filter((b) => b.width > 0 && b.height > 0) }
  })
  for (const [i, a] of controls.entries()) {
    for (const b of controls.slice(i + 1)) {
      if (a.layer !== b.layer || a.target.contains(b.target) || b.target.contains(a.target)) continue
      for (const x of a.boxes) {
        for (const y of b.boxes) {
          const w = Math.min(x.right, y.right) - Math.max(x.left, y.left)
          const h = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top)
          if (w > OVERLAP && h > OVERLAP) out.problems.push(`${say(a.e)} overlaps ${say(b.e)} by ${Math.round(w)}x${Math.round(h)}px`)
        }
      }
    }
  }

  // Squeezed texts: narrower than about 5 of their own characters and breaking inside words. A
  // narrow column of whole short words, or a very long word on a wide line, is fine.
  const pen = document.createElement('canvas').getContext('2d')
  for (const e of all) {
    const texts = [...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim())
    const s = style(e)
    if (texts.length > 0) {
      pen.font = s.font
      const five = pen.measureText('abcde').width
      const { width: w } = e.getBoundingClientRect()
      const broken = (node) =>
        [...node.textContent.matchAll(/[^\s\-‐]{2,}/g)].some((word) => {
          const range = document.createRange()
          range.setStart(node, word.index)
          range.setEnd(node, word.index + word[0].length)
          return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1
        })
      if (w < five && texts.some(broken)) out.problems.push(`${say(e)} is squeezed to ${Math.round(w)}px (5 characters take ${Math.round(five)}px) and breaks its words`)
    }
    // For VERBOSE only: cut with "…", or text wider than its box.
    if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + EDGE && !['auto', 'scroll'].includes(s.overflowX) && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName)) {
      if (s.textOverflow === 'ellipsis') out.cuts.push(`cut with "…": ${say(e)} shows ${e.clientWidth}px of ${e.scrollWidth}px`)
      else if (texts.length > 0) out.cuts.push(`spills out of its box: ${say(e)} by ${e.scrollWidth - e.clientWidth}px`)
    }
  }

  // Covered with everything scrolled to its end.
  const here = window.scrollY
  const scrollers = [document.scrollingElement, ...[...(dialog ?? document.body).querySelectorAll('*')].filter((e) => ['auto', 'scroll'].includes(style(e).overflowY))]
  const toTheEnd = () => {
    let moved = false
    for (const e of scrollers) {
      const before = e.scrollTop
      e.scrollTop = e.scrollHeight
      moved ||= e.scrollTop !== before
    }
    return moved
  }
  // Let the app react: some buttons only float up once their place has scrolled away. Again when
  // the page grew meanwhile (a card that arrived late): it is no longer at its end.
  for (let i = 0; i < 5 && toTheEnd(); i++) await new Promise((r) => setTimeout(r, 250))
  for (const e of (dialog ?? document.body).querySelectorAll('a[href],button,input,select,textarea,summary')) {
    if (!visible(e) || (!dialog && e.closest('nav'))) continue
    const r = shown(e)
    // Mostly scrolled away (above a scroller's top, say): not at the end of the page.
    if (r.height < e.getBoundingClientRect().height / 2 || r.width <= 0) continue
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    const top = x >= 0 && x < width && y >= 0 && y < innerHeight ? document.elementFromPoint(x, y) : null
    if (!top || e.contains(top) || top.contains(e) || e.closest('label')?.contains(top)) continue
    const bar = layer(top)
    const b = bar?.getBoundingClientRect()
    // A bar at the top of the screen is fine when the page can be scrolled back to free the control.
    if (b && b.top + b.height / 2 < innerHeight / 2 && window.scrollY >= b.bottom - r.top) continue
    out.problems.push(`${say(e)} is covered at the end of the page by ${say(bar ?? top)} (${Math.round(Math.min(r.height, (b ?? top.getBoundingClientRect()).bottom - r.top))}px from its top)`)
  }
  window.scrollTo(0, here)
  return out
}

// ---------------------------------------------------------------------------------------------
// Visiting the screens.

const problems = new Set()
const cuts = new Set()
const browser = await chromium.launch()

async function phone(size, storageState) {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    isMobile: true, hasTouch: true, locale: LANG, serviceWorkers: 'block', storageState,
  })
  await context.addInitScript(({ lang, text }) => {
    try {
      localStorage.setItem('lang', lang)
    } catch {}
    // Headless Chromium answers "denied" to notifications: look like a phone not asked yet.
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'default' })
    if (text !== 100)
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style')
        style.textContent = `html { font-size: ${text}% !important }`
        document.head.append(style)
      })
  }, { lang: LANG, text: size.text })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  await standIns(page)

  const go = async (path) => {
    await page.goto(APP + path)
    await page.getByRole('main').waitFor()
    await page.waitForLoadState('networkidle')
  }

  /** Does the steps that lead to a screen, then measures it. */
  const screen = async (name, steps) => {
    const where = `${size.name} | ${name}`
    const file = shots && `${shots}/${where.replace(/[^\w]+/g, '-')}.png`
    try {
      await steps()
      await page.waitForTimeout(300) // transitions and late answers
      const result = await page.evaluate(measure, size.width)
      for (const p of result.problems) problems.add(`${where} | ${p}`)
      for (const c of result.cuts) cuts.add(`${where} | ${c}`)
      // An open dialog covers the screen: a full-page picture would show what is behind it.
      if (file) await page.screenshot({ path: file, fullPage: (await page.getByRole('dialog').count()) === 0 })
    } catch (e) {
      problems.add(`${where} | a step failed: ${e.message.split('\n').slice(0, 3).join(' ')}`)
      if (file) await page.screenshot({ path: file }).catch(() => {})
    }
  }

  return { page, context, go, screen }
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

/** A new account with its own household, signed in at the narrowest size; returns the session. */
async function signUp(who) {
  const { page, context, screen } = await phone(SIZES[0])
  const email = `layout-${who}-${Math.random().toString(36).slice(2, 8)}@test.local`
  await screen(`${who}: sign-in`, async () => {
    await page.goto(APP)
    await page.locator('summary', { hasText: t('signIn.title') }).click()
    await page.getByLabel(t('signIn.emailLabel')).fill(email)
  })
  await page.getByRole('button', { name: t('signIn.sendCode') }).click()
  await page.getByLabel(t('signIn.codeLabel')).fill(await codeFor(email))
  await page.getByRole('button', { name: t('signIn.verify'), exact: true }).click()
  await screen(`${who}: household setup`, async () => {
    await page.getByLabel(t('setup.yourName')).waitFor()
    // The name field is filled from the profile when that answer arrives.
    await page.waitForLoadState('networkidle')
    // It can still land in the middle of the typing (see invite.mjs): type until it holds just the name.
    const field = page.getByLabel(t('setup.yourName'))
    for (let i = 0; i < 5; i++) {
      await field.fill(MEMBER)
      await page.waitForTimeout(300)
      if ((await field.inputValue()) === MEMBER) break
    }
    await page.getByLabel(t('setup.inviteCode')).fill(await appInviteCode())
    await page.getByRole('button', { name: t('setup.create') }).waitFor()
  })
  await page.getByRole('button', { name: t('setup.create') }).click()
  await page.getByRole('navigation').waitFor()
  await page.waitForLoadState('networkidle')
  const state = await context.storageState()
  await context.close()
  return { email, state }
}

const MAIN = [['home', '/'], ['inventory', '/inventory'], ['shopping list', '/list'], ['recipes', '/recipes'], ['my recipes', '/recipes/saved'], ['week plan', '/recipes/week'], ['prices', '/prices'], ['saved and thrown out', '/money'], ['more', '/more']]

async function emptyHousehold(state) {
  const { context, go, screen } = await phone(SIZES[0], state)
  for (const [name, path] of MAIN) await screen(`empty ${name}`, () => go(path))
  await context.close()
}

async function fullHousehold(size, state) {
  const { page, context, go, screen } = await phone(size, state)
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const heading = (name) => page.getByRole('heading', { name }).waitFor()

  await screen('home', () => go('/'))
  await screen('home: telling the app', () => page.getByRole('textbox', { name: t('tell.label') }).fill('On a mangé du poulet au beurre au restaurant, trouve une recette semblable'))

  // Inventory
  await screen('inventory', () => go('/inventory'))
  await screen('inventory: finishing a food', () => button(t('inventory.finishLabel', { name: COTTAGE })).click())
  await screen('inventory: Undo bar', async () => {
    await button(t('item.usedUp')).click()
    await button(t('clear.undo')).waitFor()
  })
  await screen('inventory: search', async () => {
    await go('/inventory')
    await page.getByLabel(t('inventory.search')).fill('Fromage')
  })
  await screen('inventory: expiring soon', async () => {
    await go('/inventory')
    await page.getByRole('button', { name: new RegExp(`^${t('inventory.soon')}`) }).click()
  })
  await screen('inventory: clearing past food', async () => {
    await page.getByRole('button', { name: new RegExp(t('clearPast.start')) }).click()
    await button(t('clearPast.tickAll')).click()
  })
  await screen('new item', () => go('/inventory/new'))
  await screen('new item: long name typed', () => page.getByLabel(t('item.name'), { exact: true }).fill(COTTAGE))
  await screen('item form', async () => {
    await go('/inventory')
    await page.getByRole('group', { name: t('inventory.listLabel'), exact: true }).getByRole('link').first().click()
    await button(t('item.save')).waitFor()
  })
  await screen('item form: why it leaves', () => button(t('item.remove')).click())

  // Shopping list and prices
  await screen('shopping list', () => go('/list'))
  await screen('shopping list: typing', () => page.getByLabel(t('shopping.addLabel')).first().fill('Yog'))
  await screen('shopping list: typing a food at home', async () => {
    await page.getByLabel(t('shopping.addLabel')).first().fill('Pain')
    // Said once the typing pauses.
    await page.getByRole('status').filter({ hasText: t(`location.pantry`).toLowerCase() }).waitFor()
  })
  await screen('shopping list: editing a line', async () => {
    await go('/list')
    await button(t('shopping.edit', { name: COTTAGE })).click()
  })
  await screen('shopping list: Undo bar', async () => {
    await go('/list')
    await button(t('shopping.remove', { name: COTTAGE })).click()
    await button(t('shopping.undo')).waitFor()
  })
  await screen('shopping list: regulars', async () => {
    await go('/list')
    await page.getByText(t('regulars.titleCount_other', { count: 10 })).click()
    await button(t('regulars.edit', { name: `${COTTAGE}, 12 paquets` })).waitFor()
  })
  await screen('shopping list: editing a regular', () => button(t('regulars.edit', { name: `${COTTAGE}, 12 paquets` })).click())
  await screen('aisles', () => go('/list/aisles'))
  await screen('written list scan', () => go('/list/scan'))
  await screen('written list scan: lines to check', async () => {
    await page.getByTestId('list-gallery').setInputFiles(PHOTO)
    await page.getByRole('heading', { name: t('listScan.reviewTitle') }).waitFor()
  })
  await screen('prices', () => go('/prices'))

  // What makes the saved and thrown-out amounts, with stand-in removed food (removals are only
  // pretended here, so the database has none): long names beside amounts, one with no price.
  const removedFood = (url) => url.pathname.endsWith('/inventory_items') && url.searchParams.has('removed_as')
  const gone = (id, name, category, quantity, unit, removed_as) => {
    const now = new Date()
    return { id, name, canonical_name: null, category, quantity, unit, expires_on: new Date(+now + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }), deleted_at: now.toISOString(), removed_as }
  }
  await page.route(removedFood, (route) =>
    route.fulfill({ json: [gone('m1', CHICKEN, 'meat', 999999, 'g', 'used'), gone('m2', `Lait 2 % ${COTTAGE}`, 'dairy', 4, 'L', 'used'), gone('m3', `Laitue ${ONE_WORD}`, 'produce', 12, 'paquets', 'thrown'), gone('m4', ONE_WORD, 'other', 999999, 'paquets', 'thrown')], headers: { 'access-control-allow-origin': '*' } }),
  )
  await screen('saved and thrown out', async () => {
    await go('/money')
    await page.getByRole('region', { name: t('money.savedList') }).waitFor()
  })
  await screen('saved and thrown out: not counted', () => page.locator('details > summary').click())
  await screen('saved and thrown out: choosing dates', () => page.getByRole('radio', { name: t('money.preset.custom') }).click())
  await page.unroute(removedFood)

  // More
  await screen('more', () => go('/more'))
  for (const name of ['household', 'food', 'stores', 'look', 'alerts', 'help', 'privacy', 'account']) await screen(`more: ${name}`, () => go(`/more/${name}`))

  // Scan and typed changes
  await screen('scan', () => go('/scan'))
  await screen('scan: with a photo', async () => {
    await page.getByTestId('camera-input').setInputFiles(PHOTO)
    await button(t('scan.analyze_one', { count: 1 })).waitFor()
  })
  await screen('scan review', async () => {
    await button(t('scan.analyze_one', { count: 1 })).click()
    await heading(t('review.title'))
  })
  await screen('scan review: editing', () => button(t('review.editItem', { name: COTTAGE })).click())
  await screen('typed change', () => go('/inventory/update'))
  await screen('typed change: review', async () => {
    await page.getByLabel(t('textUpdate.label')).fill('ajoute du fromage')
    await button(t('textUpdate.read')).click()
    await page.getByText('caviar').first().waitFor()
  })

  // Recipes. The cooking timers started here stay on the screens that follow.
  const first = page.getByRole('article').first()
  await screen('recipes', async () => {
    await go('/recipes')
    await first.waitFor()
  })
  await screen('recipes: more actions', () => first.getByRole('button', { name: t('recipe.moreActions'), exact: true }).click())
  await screen('recipes: substitutes open', async () => {
    await go('/recipes')
    await first.waitFor()
    await first.getByRole('button', { name: new RegExp(`${t('substitute.open', { line: '' })}$`) }).first().click()
    await first.getByRole('region').waitFor()
  })
  await screen('cooking mode', async () => {
    await go('/recipes')
    await first.waitFor()
    const open = first.getByRole('button', { name: t('cooking.open') })
    if (!(await open.isVisible())) await first.getByRole('button', { name: t('recipe.more') }).click()
    await open.click()
    await page.getByRole('dialog').waitFor()
  })
  await screen('cooking mode: timers running', async () => {
    const cooking = page.getByRole('dialog')
    for (const label of ['10 min', '1 h 30']) await cooking.getByRole('button', { name: t('cooking.timerStart', { label }) }).click()
    await cooking.locator('#cook-step-0').getByRole('checkbox').check()
    // The next step scrolls into view: until it is there, the bubble that leads to it floats over the steps.
    await cooking.getByRole('button', { name: t('cooking.backToStep', { n: 2 }) }).waitFor({ state: 'hidden' })
    // Always in view, so they must leave room for the recipe, with large text too.
    const { height } = await cooking.getByRole('region', { name: t('cooking.timers') }).boundingBox()
    if (height > size.height / 3) throw new Error(`two timers take ${Math.round(height)}px of the ${size.height}px screen`)
  })
  await screen('shopping list with timers', async () => {
    await button(t('cooking.close')).click()
    await page.getByRole('navigation').getByRole('link', { name: t('nav.list') }).click()
    await page.waitForLoadState('networkidle')
    // What the app scrolls to stops under the timer bar, also after the text size changes.
    const [before, after, room] = await page.getByRole('region', { name: t('cooking.timers') }).evaluate(async (bar) => {
      const root = document.documentElement
      const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const before = bar.offsetHeight
      root.style.setProperty('font-size', '300%', 'important')
      await frames()
      const sizes = [before, bar.offsetHeight, parseFloat(root.style.scrollPaddingTop)]
      root.style.removeProperty('font-size')
      await frames()
      return sizes
    })
    if (after <= before || room !== after) throw new Error(`the timer bar went from ${before}px to ${after}px, but ${room}px is kept for it`)
  })
  await screen('recipes: filters', async () => {
    await go('/recipes')
    await page.getByRole('button', { name: new RegExp(`^${t('recipes.filtersTitle')}`) }).click()
    await button(t('recipes.moreFilters')).click()
    for (const label of ['cuisineLabel', 'mainLabel', 'dishLabel', 'methodLabel']) await page.getByText(t(`recipes.${label}`), { exact: true }).click()
  })
  await screen('recipes: quick ideas', async () => {
    await page.getByRole('button', { name: t('recipes.ideasTitle') }).click()
    await page.getByText(t('recipes.otherOccasions'), { exact: true }).click()
  })
  await screen('recipes: choosing ingredients', async () => {
    await go('/recipes')
    await button(t('choose.title')).click()
  })
  await screen('my recipes', () => go('/recipes/saved'))
  await screen('my recipes: one open', async () => {
    await page.getByRole('region', { name: t('favorites.title') }).getByRole('button', { expanded: false }).first().click()
    await page.getByRole('article').getByRole('button', { name: t('recipe.moreActions'), exact: true }).click()
  })
  await screen('recipe editor', async () => {
    await page.getByRole('link', { name: t('recipe.edit') }).click()
    await heading(t('editRecipe.title'))
  })
  await screen('week plan', () => go('/recipes/week'))
  await screen('week plan: a day open', () => page.getByRole('button', { expanded: false }).filter({ hasText: /\d/ }).first().click())
  await screen('week plan: adding a meal', async () => {
    await button(t('plan.addMeal')).click()
    await page.getByRole('radio', { name: t('plan.kindOut') }).click()
  })

  await context.close()
}

if (shots) await mkdir(shots, { recursive: true })
const started = Date.now()
try {
  const full = await signUp('full')
  const empty = await signUp('empty')
  await fill(full.email)
  await Promise.all([...SIZES.map((size) => fullHousehold(size, full.state)), emptyHousehold(empty.state)])
} finally {
  await browser.close()
}

if (process.env.VERBOSE) for (const line of cuts) console.log('note:', line)
for (const line of problems) console.log('FAIL', line)
console.log(`${problems.size ? `${problems.size} layout problem(s)` : 'Everything fits'} (${Math.round((Date.now() - started) / 1000)} s)`)
process.exit(problems.size ? 1 : 0)
