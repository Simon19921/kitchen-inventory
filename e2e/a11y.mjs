// Accessibility check of every screen, in English and French, at phone size: axe-core with the
// WCAG 2.1/2.2 A and AA rules plus best practices. Any problem fails (exit 1) and is listed.
// The AI functions are answered in the browser (this test is about the screens, not the AI).
// Run: npm run db:start, then build and preview the app (or npm run dev), then
//   node e2e/a11y.mjs [screenshot-folder]      APP_URL (default http://localhost:5173); SHOTS_ALL=1 keeps every screen

import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { addFoods, addMember, appInviteCode } from './invite.mjs'
const require = createRequire(import.meta.url)
const { chromium, devices } = require('playwright')
const AXE = require.resolve('axe-core/axe.min.js')
const APP = process.env.APP_URL ?? 'http://localhost:5173'
const MAILPIT = 'http://127.0.0.1:54324'
const PHOTO = new URL('./fixtures/sideways-3200x2400.jpg', import.meta.url).pathname
const shots = process.argv[2]
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']

const strings = (lang) => JSON.parse(readFileSync(new URL(`../apps/web/src/i18n/locales/${lang}.json`, import.meta.url), 'utf8'))
/** The app's own text for a key, so the test follows wording changes. */
const translator = (dict) => (key, vars = {}) =>
  key.split('.').reduce((o, k) => o[k], dict).replace(/\{\{(\w+)\}\}/g, (_, v) => String(vars[v]))

/** Opens a folded leftovers list unless this phone already keeps it open. */
async function unfold(region) {
  const row = region.getByRole('button', { name: /./ }).first()
  if ((await row.getAttribute('aria-expanded')) === 'false') await row.click()
  await region.getByRole('listitem').first().waitFor()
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

const base = { quantity: null, unit: null, confidence: 0.9, couldFreeze: false, question: null, choices: [], matchId: null }
const photoAnswer = {
  items: [
    { ...base, name: 'Milk 2%', canonicalName: 'milk', category: 'dairy', quantity: 2, unit: 'L', location: 'fridge', couldFreeze: true, photo: 0 },
    { ...base, name: 'Leftovers', canonicalName: 'leftovers', category: 'leftovers', location: 'fridge', confidence: 0.4, couldFreeze: true,
      question: 'What is in the blue container?', choices: ['Soup', 'Chili'], photo: 0, box: [550, 300, 750, 600] },
    { ...base, name: 'Plate', canonicalName: 'plate', category: 'other', location: 'fridge', photo: 0 },
  ],
  unnamed: 3, model: 'stand-in', used: 1, limit: 30,
}
/** "Look again" at that photo (2026-12-23). */
const lookAnswer = {
  items: [{ ...base, name: 'Dijon mustard', canonicalName: 'mustard', category: 'condiments', location: 'fridge', confidence: 0.85, photo: 0 }],
  unnamed: 1, model: 'stand-in', used: 2, limit: 30,
}
/** The household's items, read as the signed-in user (the request's own headers), by name. */
async function householdItems(route) {
  const h = route.request().headers()
  const url = new URL('/rest/v1/inventory_items?select=id,name', route.request().url())
  const rows = await fetch(url, { headers: { apikey: h.apikey, authorization: h.authorization } }).then((r) => r.json())
  return Object.fromEntries(rows.map((r) => [r.name, r.id]))
}
// Groceries: milk tops up the milk the first scan saved; chicken asks fridge or freezer.
async function groceriesAnswer(route) {
  const ids = await householdItems(route)
  const bought = { ...base, bought: true, photo: 0 }
  return {
    items: [
      { ...bought, name: 'Milk 2%', canonicalName: 'milk', category: 'dairy', quantity: 2, unit: 'L', location: 'fridge', couldFreeze: true, matchId: ids['Milk 2%'] ?? null },
      { ...bought, name: 'Chicken breasts', canonicalName: 'chicken breast', category: 'meat', quantity: 600, unit: 'g', location: 'fridge', couldFreeze: true },
      { ...bought, name: 'Rice', canonicalName: 'rice', category: 'grains', quantity: 2, unit: 'kg', location: 'pantry' },
    ],
    model: 'stand-in', used: 2, limit: 30,
  }
}
// A receipt: bought food with the prices paid.
async function receiptAnswer(route) {
  const ids = await householdItems(route)
  const bought = { ...base, bought: true, photo: 0 }
  return {
    items: [
      { ...bought, name: 'Milk 2%', canonicalName: 'milk', category: 'dairy', quantity: 4, unit: 'L', location: 'fridge', couldFreeze: true, matchId: ids['Milk 2%'] ?? null, price: { amount: 6.49, per: 'item' } },
      { ...bought, name: 'Bananas', canonicalName: 'banana', category: 'fruit', quantity: 1200, unit: 'g', location: 'pantry', price: { amount: 1.74, per: 'kg' } },
    ],
    model: 'stand-in', used: 3, limit: 30,
  }
}
let chiliId = null
let milkId = null
const recipe = (title, minutes, difficulty, source = null) => ({
  title, mealType: 'supper', minutes, difficulty, servings: 4, source,
  ingredients: [
    { name: 'Chili', quantity: '500 g', status: 'have', itemId: chiliId },
    { name: 'Milk 2%', quantity: '1 cup', status: 'have', itemId: milkId },
    { name: 'Leeks', quantity: '2', status: 'missing', itemId: null },
    { name: 'Salt', quantity: null, status: 'staple', itemId: null },
  ],
  steps: ['Warm the chili.', 'Cook the rice 20 minutes.', 'Serve.'],
})
// What the function answers: suggestions, or one recipe found with Google Search (with Google's
// search suggestions, here a stand-in in the same shape) when a site is named.
function recipeAnswer(body) {
  if (/ricardo/i.test(body?.text ?? ''))
    return {
      recipes: [recipe('Chili con carne (Ricardo)', 45, 'medium', { site: 'ricardocuisine.com', url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/a11y' })],
      cached: false, model: 'stand-in',
      search: { html: '<style>.chip{display:inline-block;padding:8px 16px;border:1px solid #ccc;border-radius:16px;color:#1f1f1f;background:#fff;font:14px sans-serif;text-decoration:none}</style><a class="chip" href="https://www.google.com/search?q=chili+ricardo">chili ricardo</a>' },
    }
  return {
    recipes: [recipe('Chili bowls', 20, 'easy'), recipe('Chili mac', 30, 'medium'), recipe('Stuffed peppers', 50, 'hard')],
    cached: false, model: 'stand-in', used: 1, limit: 40,
  }
}
// A shared recipe page (M7): the recipe with the shared link as its source, or why there is none.
const LINK = 'https://www.ricardocuisine.com/recettes/5541-pate-chinois'
function linkAnswer(body) {
  // A recipe's pasted text or a photo of one (owner request, 2026-12-19).
  if (body?.text) return { recipe: recipe('Chicken and rice', 40, 'easy'), site: null, kind: 'recipe', used: 3, limit: 40 }
  if (body?.photo) return { recipe: recipe('Recipe from the photo', 40, 'easy'), site: null, kind: 'photo', used: 1, limit: 100 }
  const url = body?.url?.match(/https:\/\/\S+/)?.[0]
  const site = new URL(url).hostname.replace(/^www\./, '')
  if (/paywall/.test(url)) return { recipe: null, reason: 'paywall', site, used: 2, limit: 40 }
  return { recipe: { ...recipe('Pâté chinois', 60, 'easy', { site, url }), mealType: 'supper' }, site, used: 2, limit: 40 }
}
const change = { itemId: null, candidateIds: [], quantity: null, unit: null, location: null, confidence: 0.9, question: null, unmatched: false, removedAs: null }
const textAnswer = {
  changes: [
    { ...change, action: 'add', name: 'Bread', canonicalName: 'bread', category: 'bakery', quantity: 1, unit: 'loaf', location: 'pantry' },
    { ...change, action: 'remove', name: 'caviar', canonicalName: 'caviar', category: 'other', question: '“caviar” is not in the inventory.', unmatched: true },
  ],
  recipe: null,
  model: 'stand-in', used: 1, limit: 60,
}
/** Tell the app from Home (2026-12-20): bread thrown out, and a recipe like a dish eaten out. */
const tellAnswer = {
  changes: [{ ...change, action: 'remove', name: 'Bread', canonicalName: 'bread', category: 'bakery', question: '“Bread” is not in the inventory.', unmatched: true, removedAs: 'thrown' }],
  // Not saved: the later screens expect no saved recipe yet.
  recipe: { dish: 'butter chicken', save: false },
  model: 'stand-in', used: 2, limit: 60,
}
/** A dish cooked at home (2026-12-21): its recipes are looked for, one is picked and its amounts fixed. */
const cookedAnswer = { changes: [], recipe: null, cooked: ['carrot soup'], model: 'stand-in', used: 3, limit: 60 }

const problems = []
const browser = await chromium.launch()

async function audit(page, lang, screen) {
  await page.waitForTimeout(300) // let transitions settle (contrast is measured on what is drawn)
  await page.addScriptTag({ path: AXE })
  const r = await page.evaluate((rules) => window.axe.run(document, { runOnly: rules }), RULES)
  for (const v of r.violations)
    for (const n of v.nodes) problems.push({ lang, screen, id: v.id, impact: v.impact, help: v.help, target: n.target.join(' '), html: n.html.slice(0, 160) })
  console.log(`${r.violations.length ? 'FAIL' : 'ok  '} ${lang} ${screen}`)
  // SHOTS_ALL=1 keeps a picture of every screen (to look at new screens), else only failures.
  if (shots && (r.violations.length || process.env.SHOTS_ALL)) {
    await mkdir(shots, { recursive: true })
    await page.screenshot({ path: `${shots}/a11y-${lang}-${screen.replace(/\W+/g, '-')}.png`, fullPage: true })
  }
}

/** To the end of a review: the button that stays at the bottom covers a row only while there is more to scroll. */
const toEnd = (page) => page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))

// Week plan days always show the weekday and date (owner request 2026-12-20), like lib/week.ts dayLabel.
function planDay(offset, lang, short = false) {
  const [y, m, d] = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + offset, 12)).toLocaleDateString(lang, { weekday: short ? 'short' : 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

async function run(lang) {
  const t = translator(strings(lang))
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: lang })
  await ctx.addInitScript((l) => {
    // Also runs in the sandboxed Search Suggestions frame, which has no storage.
    try {
      localStorage.setItem('lang', l)
    } catch {}
  }, lang)
  // Headless Chromium answers "denied" to notifications: look like a phone not asked yet, so the
  // Inventory shows its alerts question.
  await ctx.addInitScript(() => Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'default' }))
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
  // A start-up file that didn't come leaves no other trace.
  page.on('requestfailed', (r) => /\/assets\//.test(r.url()) && console.log('FILE FAILED', r.url(), r.failure()?.errorText))
  await page.route('**/functions/v1/analyze-photo', async (route) =>
    route.fulfill({ json: route.request().postDataJSON().listed ? lookAnswer : (await { groceries: () => groceriesAnswer(route), receipt: () => receiptAnswer(route) }[route.request().postDataJSON().photos[0].location]?.()) ?? photoAnswer }),
  )
  await page.route('**/functions/v1/parse-text-update', (route) =>
    route.fulfill({ json: ((text) => (/restaurant/.test(text) ? tellAnswer : /carrot soup/.test(text) ? cookedAnswer : textAnswer))(route.request().postDataJSON().text) }),
  )
  await page.route('**/functions/v1/check-item', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const why = lang === 'en' ? 'Eggs are counted one by one.' : 'Les œufs se comptent à l’unité.'
    return route.fulfill({ json: { suggestion: { category: 'eggs', quantity: 12, unit: 'pcs', why }, used: 1, limit: 60 } })
  })
  await page.route('**/functions/v1/ask-recipe', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const answer = lang === 'en'
      ? 'Yes: use your Milk 2% with 1 tbsp of butter.\n- The sauce will be a little thinner.\n- Simmer 2 more minutes.'
      : 'Oui : utilisez votre Lait 2 % avec 1 c. à soupe de beurre.\n- La sauce sera un peu plus liquide.\n- Laissez mijoter 2 minutes de plus.'
    return route.fulfill({ json: { answer, used: 1, limit: 40, model: 'mock' } })
  })
  // Change a recipe by asking (2026-12-22): the recipe sent, for 6, with tofu.
  await page.route('**/functions/v1/edit-recipe', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const r = route.request().postDataJSON().recipe
    // "Which meat?" replaces the meat; any other request, the first ingredient.
    const meat = r.ingredients.findIndex((g) => /^(Meat|Viande)$/.test(g.name))
    const ingredients = r.ingredients.map((g, i) => (i !== Math.max(meat, 0) ? { ...g, status: 'missing', itemId: null } : { name: 'Tofu', quantity: '600 g', status: 'missing', itemId: null }))
    return route.fulfill({
      json: {
        recipe: { title: r.title, mealType: r.meal_type, minutes: r.minutes, difficulty: r.difficulty, servings: 6, ingredients, steps: r.steps, source: null },
        changes: lang === 'en' ? ['Chicken replaced by 600 g of tofu.', 'All amounts for 6 people instead of 4.'] : ['Poulet remplacé par 600 g de tofu.', 'Toutes les quantités pour 6 personnes au lieu de 4.'],
        reason: null, used: 2, limit: 40, model: 'mock',
      },
    })
  })
  await page.route('**/functions/v1/read-recipe-link', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    return route.fulfill({ json: linkAnswer(route.request().postDataJSON()) })
  })
  await page.route('**/functions/v1/suggest-recipes', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    // "Have" ingredients point at this household's items, so "I made it" has something to show.
    const ids = await householdItems(route)
    chiliId = ids.Chili ?? null
    milkId = ids['Milk 2%'] ?? null
    const json = recipeAnswer(route.request().postDataJSON())
    // The function keeps the default suggestions for the day; Chef Popote's pick reads them.
    if (route.request().postDataJSON().mode === 'suggest') keptToday = json.recipes
    return route.fulfill({ json })
  })
  let keptToday = null
  await page.route('**/rest/v1/recipe_suggestions**', (route) => (keptToday ? route.fulfill({ json: [{ recipes: keptToday }] }) : route.fallback()))
  const email = `a11y-${lang.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@test.local`

  await page.goto(APP)
  await page.getByRole('button', { name: t('signIn.codeContinue') }).waitFor()
  await audit(page, lang, 'sign-in')
  await page.locator('summary', { hasText: t('signIn.title') }).click()
  await audit(page, lang, 'sign-in: email row open')
  await page.getByLabel(t('signIn.emailLabel')).fill(email)
  await page.getByRole('button', { name: t('signIn.sendCode') }).click()
  await page.getByLabel(t('signIn.codeLabel')).waitFor()
  await audit(page, lang, 'sign-in code')
  await page.getByLabel(t('signIn.codeLabel')).fill(await codeFor(email))
  await page.getByRole('button', { name: t('signIn.verify'), exact: true }).click()

  await page.getByLabel(t('setup.yourName')).waitFor()
  await audit(page, lang, 'setup without a code')
  await page.getByLabel(t('setup.yourName')).fill('Sam')
  await page.getByLabel(t('setup.inviteCode')).fill(await appInviteCode())
  await page.getByRole('button', { name: t('setup.create') }).waitFor()
  await audit(page, lang, 'setup with a code')
  await page.getByRole('button', { name: t('setup.create') }).click()
  await page.getByRole('heading', { name: t('home.welcome', { name: 'Sam' }) }).waitFor()
  await audit(page, lang, 'home')
  // The install guide is one row on Home: opened into its steps.
  await page.getByRole('button', { name: t('install.title'), exact: true }).click()
  await audit(page, lang, 'home: the install steps')

  const settings = ['household', 'food', 'stores', 'look', 'alerts', 'help', 'privacy', 'account'].map((s) => `/more/${s}`)
  for (const path of ['/inventory', '/inventory/new', '/recipes', '/list', '/prices', '/more', ...settings]) {
    await page.goto(APP + path)
    await page.getByRole('main').waitFor()
    await page.waitForLoadState('networkidle')
    await audit(page, lang, path)
  }

  // Help and feedback (2026-12-21): the questions open, the form filled in, then the thank-you.
  await page.goto(APP + '/more/help')
  await page.getByRole('heading', { name: t('help.faqTitle') }).waitFor()
  for (const summary of await page.locator('details > summary').all()) await summary.click()
  await audit(page, lang, 'help: every question open')
  await page.getByLabel(t('help.messageLabel')).fill(lang === 'en' ? 'The scan missed my jar of pickles.' : 'La photo a manqué mon pot de cornichons.')
  await page.getByRole('radio', { name: t('help.kind.idea') }).click()
  await page.getByRole('checkbox', { name: new RegExp(t('help.replyLabel')) }).check()
  await audit(page, lang, 'help: feedback form filled in')
  await page.getByRole('button', { name: t('help.send') }).click()
  await page.getByRole('status').filter({ hasText: t('help.thanks') }).waitFor()
  await audit(page, lang, 'help: thank-you')

  // Closed sections opened: the privacy notice, then adding a recipe site and the hidden recipes.
  for (const path of ['/more/privacy', '/more/food']) {
    await page.goto(APP + path)
    await page.locator('details > summary').first().waitFor()
    for (const summary of await page.locator('details > summary').all()) await summary.click()
    await audit(page, lang, `${path}: every section open`)
  }

  // Member rights: a second person in the household, their panel and the levels explained.
  await addMember(email, 'Jordan')
  await page.goto(APP + '/more/household')
  await page.getByRole('button', { name: t('roles.manage', { name: 'Jordan' }) }).click()
  await page.getByLabel(t('roles.nameLabel')).waitFor()
  await page.getByText(t('roles.whatCan')).click()
  await audit(page, lang, 'more: member panel and levels')

  await page.goto(APP + '/scan')
  await page.getByTestId('camera-input').setInputFiles(PHOTO)
  await page.getByRole('button', { name: t('scan.analyze_one', { count: 1 }) }).waitFor()
  await audit(page, lang, 'scan with a photo')
  await page.getByRole('button', { name: t('scan.analyze_one', { count: 1 }) }).click()
  await page.getByRole('heading', { name: t('review.title') }).waitFor({ timeout: 20_000 })
  await toEnd(page)
  await audit(page, lang, 'review')
  // What was found in each photo: look again, then add a food by hand.
  await page.getByText(t('review.photosTitle')).click()
  await page.getByRole('button', { name: t('review.lookAgainLabel', { n: 1 }) }).click()
  await page.getByRole('checkbox', { name: 'Dijon mustard' }).waitFor()
  await page.getByRole('button', { name: t('review.addFoodLabel', { n: 1 }) }).click()
  await page.getByLabel(t('review.addFoodField')).fill(lang === 'en' ? 'Pickles' : 'Cornichons')
  await page.getByRole('button', { name: t('review.addFoodAdd'), exact: true }).click()
  await page.getByRole('checkbox', { name: lang === 'en' ? 'Pickles' : 'Cornichons' }).waitFor()
  await toEnd(page)
  await audit(page, lang, 'review: what was found in each photo')
  await page.getByRole('checkbox', { name: 'Dijon mustard' }).uncheck()
  await page.getByRole('checkbox', { name: lang === 'en' ? 'Pickles' : 'Cornichons' }).uncheck()
  await page.getByText(t('review.photosTitle')).click()
  // The photo behind the question, full screen, then closed.
  await page.getByRole('button', { name: t('review.photoOpen', { name: 'Leftovers' }) }).click()
  await page.getByRole('dialog', { name: t('review.photoTitle', { name: 'Leftovers' }) }).waitFor()
  await audit(page, lang, 'review: the photo behind a question, full screen')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: t('review.editItem', { name: 'Milk 2%' }) }).click()
  await page.getByRole('checkbox', { name: 'Plate' }).uncheck()
  await toEnd(page)
  await audit(page, lang, 'review: editing, one item left out')
  await page.getByRole('button', { name: 'Chili' }).click()
  await page.getByRole('button', { name: t('review.confirm_other', { count: 2 }) }).click()
  await page.waitForURL('**/inventory')
  await page.getByRole('group', { name: t('inventory.listLabel'), exact: true }).getByText('Chili').waitFor()
  // The search and filters show from 8 foods on: a few more, in the pantry and undated.
  await addFoods(email, Array.from({ length: 8 }, (_, i) => ({ name: `Extra ${i + 1}`, category: 'other', location: 'pantry' })))
  await page.getByRole('radiogroup', { name: t('inventory.filterLabel') }).waitFor()
  await page.getByRole('heading', { name: t('alerts.promptTitle') }).waitFor()
  await audit(page, lang, 'inventory with items (and the alerts question)')
  // The place filters fit on one row, no word cut off (docs/PHONE-TESTS.md I1).
  const cut = await page.getByRole('radiogroup', { name: t('inventory.filterLabel') }).evaluate((g) =>
    [g, ...g.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent))
  if (cut.length > 0) throw new Error(`${lang}: place filters cut off: ${cut.join(', ')}`)
  // Finishing a food from its row: the choices, in place.
  await page.getByRole('button', { name: t('inventory.finishLabel', { name: 'Milk 2%' }) }).click()
  await page.getByRole('button', { name: t('item.usedUp') }).waitFor()
  await audit(page, lang, 'inventory: finishing a food from its row')
  await page.getByRole('button', { name: t('inventory.finishCancelLabel', { name: 'Milk 2%' }) }).click()
  await page.getByRole('group', { name: t('inventory.listLabel'), exact: true }).getByRole('link').first().click()
  await page.getByRole('button', { name: t('item.save') }).waitFor()
  await audit(page, lang, 'item form')
  await page.getByRole('button', { name: t('item.openedToday') }).click()
  await audit(page, lang, 'item form: opened today')
  await page.getByRole('button', { name: t('item.notOpened') }).click()
  // Rename check: a new name, then the field left: the AI's suggestion for category and amount.
  await page.getByLabel(t('item.name'), { exact: true }).fill(lang === 'en' ? 'Eggs' : 'Œufs')
  await page.getByLabel(t('item.name'), { exact: true }).blur()
  await page.getByRole('button', { name: t('item.check.apply') }).waitFor()
  await audit(page, lang, 'item: rename check suggestion')
  await page.getByRole('button', { name: t('item.check.keep') }).click()
  await page.getByRole('button', { name: t('item.remove') }).click()
  await page.getByRole('button', { name: t('item.thrownOut') }).waitFor()
  await audit(page, lang, 'item: why it leaves (used, thrown out, mistake)')
  await page.getByRole('button', { name: t('common.cancel') }).click()

  // Groceries: the place choice, the review with a top-up and the fridge-or-freezer question.
  await page.goto(APP + '/scan?in=groceries')
  await page.getByTestId('camera-input').setInputFiles(PHOTO)
  await page.getByRole('button', { name: t('scan.analyze_one', { count: 1 }) }).waitFor()
  await audit(page, lang, 'scan: groceries with a photo')
  await page.getByRole('button', { name: t('scan.analyze_one', { count: 1 }) }).click()
  await page.getByRole('heading', { name: t('review.title') }).waitFor({ timeout: 20_000 })
  await page.getByRole('radiogroup', { name: t('review.whereKeepLabel', { name: 'Chicken breasts' }) }).getByRole('radio', { name: t('location.freezer') }).click()
  await toEnd(page)
  await audit(page, lang, 'groceries review (top-up, fridge or freezer)')
  await page.getByRole('button', { name: t('review.confirm_other', { count: 3 }) }).click()
  await page.waitForURL('**/inventory')

  // A receipt: the reminder to photograph only the items, then the review with prices and the store.
  await page.goto(APP + '/scan?in=receipt')
  await page.getByTestId('camera-input').setInputFiles(PHOTO)
  await page.getByRole('button', { name: t('scan.analyze_one', { count: 1 }) }).waitFor()
  await audit(page, lang, 'scan: receipt with the reminder')
  await page.getByRole('button', { name: t('scan.analyze_one', { count: 1 }) }).click()
  await page.getByRole('heading', { name: t('review.title') }).waitFor({ timeout: 20_000 })
  await toEnd(page)
  await audit(page, lang, 'receipt review (prices, store)')
  await page.getByRole('button', { name: t('review.retake') }).click()

  await page.goto(APP + '/inventory/update')
  await page.getByLabel(t('textUpdate.label')).fill('add bread, no more caviar')
  await page.getByRole('button', { name: t('textUpdate.read') }).click()
  await page.getByText('“caviar” is not in the inventory.').waitFor({ timeout: 20_000 })
  await audit(page, lang, 'typed change')

  await page.goto(APP)
  await page.getByRole('textbox', { name: t('tell.label') }).fill('We ate butter chicken at a restaurant, find a recipe like it and save it')
  await audit(page, lang, 'home with the tell bar')
  await page.getByRole('button', { name: t('tell.send') }).click()
  await page.getByRole('heading', { name: t('tell.recipesLike', { dish: 'butter chicken' }) }).waitFor({ timeout: 20_000 })
  await page.getByRole('article').first().waitFor({ timeout: 20_000 })
  await audit(page, lang, 'tell the app: a recipe like a dish eaten out')

  await page.goto(APP)
  await page.getByRole('textbox', { name: t('tell.label') }).fill('We made a carrot soup for supper')
  await page.getByRole('button', { name: t('tell.send') }).click()
  const dish = page.getByRole('region', { name: t('tell.cookedTitle', { dish: 'carrot soup' }) })
  await dish.getByRole('radio').first().check({ timeout: 20_000 })
  await dish.getByRole('textbox', { name: t('tell.cookedPortions') }).waitFor()
  await audit(page, lang, 'tell the app: a dish cooked at home')

  // Recipes (the inventory now has food), then the shopping list it fills.
  await page.goto(APP + '/recipes')
  await page.getByRole('article').first().waitFor()
  await audit(page, lang, 'recipes: suggestions')
  const swap = page.getByRole('article').first().getByRole('button', { name: new RegExp(`${t('substitute.open', { line: '' })}$`) }).first()
  await swap.click()
  await page.getByRole('article').first().getByRole('region').waitFor()
  await audit(page, lang, 'recipes: substitutes open')
  await swap.click()
  // Chef Popote's pick on Home, out of the suggestions just made (2026-12-22).
  await page.goto(APP + '/')
  await page.getByRole('heading', { name: t('chefPick.title') }).waitFor()
  await audit(page, lang, 'home: the chef’s pick')
  await page.goto(APP + '/recipes/pick')
  await page.getByRole('article').first().waitFor()
  await audit(page, lang, 'the chef’s pick')
  await page.goto(APP + '/recipes')
  await page.getByRole('article').first().waitFor()
  // Servings and cooking mode (owner ideas, 2026-12-18).
  await page.getByRole('article').first().getByRole('button', { name: t('recipe.more') }).click()
  await page.getByRole('article').first().getByRole('button', { name: t('cooking.open') }).click()
  await page.getByRole('dialog').waitFor()
  await audit(page, lang, 'cooking mode: ingredients')
  // Tick the first ingredient and step, start a step timer: the timer bar shows.
  const cook = page.getByRole('dialog')
  await cook.getByRole('checkbox').first().check()
  await cook.locator('#cook-step-0').getByRole('checkbox').check()
  await cook.getByRole('button', { name: t('cooking.timerStart', { label: '20 min' }) }).click()
  await cook.getByRole('region', { name: t('cooking.timers') }).waitFor()
  await audit(page, lang, 'cooking mode: steps and a timer')
  // Scrolled away from the current step, a bubble goes back to it (2026-12-22). A short screen, so there is something to scroll.
  const size = page.viewportSize()
  await page.setViewportSize({ width: size.width, height: 560 })
  await cook.getByRole('button', { name: new RegExp('^' + t('cooking.ingredientsJump', { done: 1, total: '' })) }).click()
  const back = cook.getByRole('button', { name: t('cooking.backToStep', { n: 2 }), exact: true })
  await back.waitFor()
  await audit(page, lang, 'cooking mode: back to the current step')
  await back.click()
  await back.waitFor({ state: 'detached' })
  await page.setViewportSize(size)
  await page.getByRole('button', { name: t('cooking.close') }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  // The timer goes on after leaving cooking mode, on every screen and after a reload (2026-12-22).
  await page.goto(APP + '/list')
  const timerBar = page.getByRole('region', { name: t('cooking.timers') })
  await timerBar.waitFor()
  await audit(page, lang, 'a timer outside cooking mode')
  // What is at home of the food typed, opened, then one food in it (2026-12-23).
  await page.getByLabel(t('shopping.addLabel'), { exact: true }).fill('Extra 1')
  await page.locator('[role=status] > button[aria-expanded]').click()
  await page.getByRole('button', { name: /^Extra 1/ }).first().click()
  await page.getByRole('link', { name: t('atHome.fullPage') }).waitFor()
  await audit(page, lang, 'list: a food at home opened')
  await page.goto(APP + '/recipes')
  await page.getByRole('article').first().waitFor()
  // A tap on the timer opens its recipe at that step; the X takes the timer off.
  await timerBar.getByRole('button', { name: t('cooking.timerOpen') }).click()
  await page.getByRole('dialog').waitFor()
  await page.getByRole('button', { name: t('cooking.close') }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await timerBar.getByRole('button').last().click()
  await timerBar.waitFor({ state: 'detached' })
  // "More" on the card: a question and Don't suggest again.
  const third = page.getByRole('article').nth(2)
  await third.getByRole('button', { name: t('recipe.moreActions'), exact: true }).click()
  await audit(page, lang, 'recipes: a card with More open')
  await third.getByRole('button', { name: t('recipe.hide') }).click()
  await page.getByRole('button', { name: t('recipe.undo') }).waitFor()
  await audit(page, lang, 'recipes: hidden, with undo')
  await page.getByRole('button', { name: t('choose.title') }).click()
  await page.getByRole('button', { name: t('choose.suggest') }).waitFor()
  await audit(page, lang, 'recipes: choose ingredients')
  await page.getByRole('button', { name: new RegExp('^' + t('recipes.filtersTitle')) }).click()
  await page.getByRole('radiogroup', { name: t('recipes.mealLabel') }).waitFor()
  await audit(page, lang, 'recipes: filters open')
  await page.getByRole('button', { name: t('recipes.moreFilters') }).click()
  await audit(page, lang, 'recipes: more filters open')
  await page.getByText(t('recipes.cuisineLabel'), { exact: true }).click()
  await audit(page, lang, 'recipes: a kind of filter open')
  await page.getByRole('button', { name: t('recipes.ideasTitle') }).click()
  await page.getByRole('region', { name: t('recipes.occasionsLabel') }).waitFor()
  await audit(page, lang, 'recipes: ideas open')
  await page.getByText(t('recipes.otherOccasions'), { exact: true }).click()
  await audit(page, lang, 'recipes: other occasions open')
  await page.getByText(t('recipes.otherOccasions'), { exact: true }).click()
  // Out of season it is folded under "Other occasions".
  const christmas = page.getByRole('button', { name: t('recipes.occasion.christmas') })
  if (!(await christmas.isVisible())) await page.getByText(t('recipes.otherOccasions'), { exact: true }).click()
  await christmas.click()
  await page.getByRole('heading', { name: t('recipes.occasion.christmas') }).waitFor()
  await page.getByRole('article').first().waitFor()
  await audit(page, lang, 'recipes: a holiday')
  // No cooking (2026-12-20): the leftovers to reheat come first; then off again.
  await page.getByRole('button', { name: new RegExp('^' + t('recipes.filtersTitle')) }).click()
  await page.getByRole('button', { name: t('recipes.noCook'), exact: true }).click()
  const reheat = page.getByRole('region', { name: t('leftovers.reheatTitle') })
  await reheat.waitFor()
  await page.getByRole('article').first().waitFor()
  await audit(page, lang, 'recipes: no cooking')
  // The leftovers lists are folded (2026-12-20): open this one (remembered on the phone).
  await unfold(reheat)
  await audit(page, lang, 'recipes: no cooking, leftovers to reheat open')
  await page.getByRole('button', { name: t('recipes.noCook'), exact: true }).click()
  await page.getByRole('region', { name: t('leftovers.reheatTitle') }).waitFor({ state: 'detached' })
  await page.getByLabel(t('recipes.askLabel')).fill('A supper recipe from Ricardo')
  await page.getByRole('button', { name: t('recipes.ask'), exact: true }).click()
  await page.getByTitle(t('recipe.searchSuggestions')).waitFor()
  await audit(page, lang, 'recipes: from a site, with search suggestions')
  await page.getByRole('button', { name: t('recipe.addMissing_one', { count: 1 }) }).click()
  await page.getByText(t('recipe.added')).waitFor()
  await page.getByRole('button', { name: t('cooked.button') }).first().click()
  await page.getByRole('button', { name: t('cooked.confirm') }).waitFor()
  await audit(page, lang, 'recipes: I made it, what is left')
  await page.getByRole('button', { name: t('cooked.confirm') }).click()
  await page.getByText(t('cooked.liked')).waitFor()
  await audit(page, lang, 'recipes: I made it, did you like it')
  // Leftovers (2026-12-20): two portions kept after cooking, then Home's Leftovers to eat.
  await page.getByRole('region', { name: t('leftovers.question') }).getByRole('radio', { name: '2' }).click()
  await page.getByRole('button', { name: t('leftovers.add_other', { count: 2 }) }).click()
  // On the card: another Undo can still be on screen for a moment.
  await page.getByRole('article').getByRole('button', { name: t('leftovers.undo') }).waitFor()
  await audit(page, lang, 'recipes: I made it, leftovers kept')
  await page.goto(APP + '/')
  await page.getByRole('region', { name: t('leftovers.homeTitle') }).waitFor()
  await audit(page, lang, 'home: leftovers to eat')
  await unfold(page.getByRole('region', { name: t('leftovers.homeTitle') }))
  await audit(page, lang, 'home: leftovers to eat, open')
  // Eat both portions of the new leftovers (not the seeded Chili), so the fridge holds what the
  // later steps expect.
  const kept = page.getByRole('region', { name: t('leftovers.homeTitle') }).getByRole('listitem').filter({ hasText: t('leftovers.name', { title: '' }).trim() })
  await kept.getByRole('button', { name: t('leftovers.ate'), exact: false }).click()
  await kept.filter({ hasText: '1 portion' }).waitFor()
  await kept.getByRole('button', { name: t('leftovers.ate'), exact: false }).click()
  await kept.waitFor({ state: 'detached' })

  // Money saved this month (2026-12-22), with stand-in food removed in its last days.
  const removedFood = (url) => url.pathname.endsWith('/inventory_items') && url.searchParams.has('removed_as')
  const gone = (id, name, category, quantity, unit, removed_as) => {
    const now = new Date()
    return { id, name, canonical_name: null, category, quantity, unit, expires_on: new Date(+now + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }), deleted_at: now.toISOString(), removed_as }
  }
  await page.route(removedFood, (route) =>
    route.fulfill({ json: [gone('m1', 'Milk', 'dairy', 4, 'L', 'used'), gone('m2', 'Chicken breasts', 'meat', 1, 'kg', 'used'), gone('m3', 'Lettuce', 'produce', 1, null, 'thrown')], headers: { 'access-control-allow-origin': '*' } }),
  )
  await page.goto(APP + '/')
  await page.getByRole('region', { name: t('home.thisMonth') }).locator('summary').click()
  await audit(page, lang, 'home: money saved this month')
  await page.unroute(removedFood)

  // The inventory's Expires soon filter (2026-12-22), with the real food's dates brought closer.
  const listed = (url) => url.pathname.endsWith('/inventory_items') && !url.searchParams.has('removed_as')
  await page.route(listed, async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    const rows = await response.json()
    if (!Array.isArray(rows)) return route.fulfill({ response })
    const inDays = (n) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA')
    return route.fulfill({ response, json: [...rows.filter((r) => !r.name.startsWith('Extra ')).map((r, i) => (i < 3 ? { ...r, expires_on: inDays(i - 1) } : r)), ...rows.filter((r) => r.name.startsWith('Extra '))] })
  })
  await page.goto(APP + '/inventory')
  await page.getByRole('button', { name: `${t('inventory.soon')} 3` }).waitFor()
  await audit(page, lang, 'inventory: beside the search, Expires soon')
  await page.getByRole('button', { name: `${t('inventory.soon')} 3` }).click()
  await page.getByRole('list', { name: t('inventory.listLabel'), exact: true }).waitFor()
  await audit(page, lang, 'inventory: only what expires soon')
  await page.unroute(listed)

  // Favorites and saved recipes (M7): star one suggestion, save another.
  await page.goto(APP + '/recipes')
  await page.getByRole('article').first().waitFor()
  await page.getByRole('article').nth(0).getByRole('button', { name: t('recipe.favorite') }).click()
  await page.getByRole('article').nth(1).getByRole('button', { name: t('recipe.save') }).click()
  await page.getByRole('link', { name: t('favorites.link_other', { count: 2 }) }).waitFor()
  await audit(page, lang, 'recipes: the link to saved recipes and favorites')
  await page.goto(APP + '/recipes/saved')
  await page.getByRole('heading', { name: t('favorites.others') }).waitFor()
  await audit(page, lang, 'saved recipes')
  await page.getByRole('region', { name: t('favorites.title') }).getByRole('button', { expanded: false }).first().click()
  await page.getByRole('article').getByRole('button', { name: t('recipe.moreActions'), exact: true }).click()
  await page.getByRole('button', { name: t('recipe.unsave') }).waitFor()
  await audit(page, lang, 'saved recipes: one open')
  // Edit a saved recipe (2026-12-19): the editor, then the card with its note.
  await page.getByRole('link', { name: t('recipe.edit') }).click()
  await page.getByRole('heading', { name: t('editRecipe.title') }).waitFor()
  await page.getByLabel(t('changeRecipe.label'), { exact: true }).fill(lang === 'en' ? 'Make it vegetarian, for 6 people' : 'Rends-la végétarienne, pour 6 personnes')
  await page.getByRole('button', { name: t('changeRecipe.send') }).click()
  await page.getByRole('group', { name: t('changeRecipe.done') }).waitFor()
  await audit(page, lang, 'saved recipe: changed by asking')
  await page.getByRole('button', { name: t('changeRecipe.undo') }).click()
  await page.getByLabel(t('editRecipe.note'), { exact: true }).fill(lang === 'en' ? 'Less salt.' : 'Moins de sel.')
  // An amount in cups: the card then offers Metric to show it as written (2026-12-19).
  await page.getByLabel(t('editRecipe.amountN', { n: 1 }), { exact: true }).fill('1 1/2 cups')
  await audit(page, lang, 'saved recipe: edit')
  await page.getByRole('button', { name: t('editRecipe.save') }).click()
  await page.getByRole('heading', { name: t('favorites.others') }).waitFor()
  await page.getByRole('region', { name: t('favorites.title') }).getByRole('button', { expanded: false }).first().click()
  await page.getByText(t('recipe.note')).waitFor()
  await page.getByRole('button', { name: t('recipe.showWritten') }).waitFor()
  await audit(page, lang, 'saved recipes: a note on the card')
  // Ask about the recipe (2026-12-19): the question box, then an answer.
  await page.getByRole('article').getByRole('button', { name: t('recipe.moreActions'), exact: true }).click()
  await page.getByRole('button', { name: t('ask.open') }).first().click()
  await page.getByLabel(t('ask.label'), { exact: true }).fill(lang === 'en' ? 'Can I replace the cream?' : 'Puis-je remplacer la crème ?')
  await audit(page, lang, 'recipe: ask a question')
  await page.getByRole('button', { name: t('ask.send'), exact: true }).click()
  await page.getByLabel(t('ask.another'), { exact: true }).waitFor()
  await audit(page, lang, 'recipe: the answer')
  await page.getByRole('button', { name: t('ask.close'), exact: true }).click()

  // Just "meat" in a recipe (2026-12-23): which one, then the recipe made for it, then back.
  await page.getByRole('article').getByRole('button', { name: t('recipe.moreActions'), exact: true }).click().catch(() => undefined)
  if (!(await page.getByRole('link', { name: t('recipe.edit') }).isVisible())) await page.getByRole('article').getByRole('button', { name: t('recipe.moreActions'), exact: true }).click()
  await page.getByRole('link', { name: t('recipe.edit') }).click()
  await page.getByLabel(t('editRecipe.ingredientN', { n: 3 }), { exact: true }).fill(lang === 'en' ? 'Meat' : 'Viande')
  // A step below Health Canada's temperature: the card says so.
  await page.getByLabel(t('editRecipe.stepN', { n: 1 }), { exact: true }).fill(lang === 'en' ? 'Cook the pork to an internal temperature of 145 °F.' : 'Cuire le porc jusqu’à une température interne de 145 °F.')
  await page.getByRole('button', { name: t('editRecipe.save') }).click()
  await page.getByRole('heading', { name: t('favorites.others') }).waitFor()
  await page.getByRole('region', { name: t('favorites.title') }).getByRole('button', { expanded: false }).first().click()
  const which = page.getByRole('region', { name: t('whichFood.which.meat') })
  await which.waitFor()
  await page.getByText(t('safeTemp.pork', { temp: '71\u00a0°C (160\u00a0°F)' })).first().waitFor()
  await audit(page, lang, 'recipe: which meat')
  await which.getByRole('textbox').fill('Tofu')
  await which.getByRole('button', { name: t('whichFood.use') }).click()
  await page.getByText(t('whichFood.done', { food: 'Tofu' })).waitFor()
  await audit(page, lang, 'recipe: made for the meat chosen')
  await page.getByRole('button', { name: t('whichFood.back') }).click()
  await which.waitFor()

  // Week plan: plan a saved recipe from its card, then the page.
  await page.getByRole('button', { name: t('plan.button') }).first().click()
  await page.getByRole('group', { name: t('plan.pickDay') }).waitFor()
  await audit(page, lang, 'week plan: which day')
  await page.getByRole('group', { name: t('plan.pickDay') }).getByRole('button', { name: planDay(1, lang, true) }).click()
  await page.getByText(t('plan.done', { day: planDay(1, lang).replace(/\.$/, '') })).waitFor()
  await page.goto(APP + '/recipes/week')
  await page.getByRole('region', { name: planDay(1, lang) }).getByRole('button', { expanded: false }).waitFor()
  await audit(page, lang, 'week plan')
  // The week plan generator (2026-12-19): suppers for the week, with leftovers.
  await page.getByRole('button', { name: t('plan.gen.title'), exact: true }).click()
  await page.getByRole('button', { name: t('plan.gen.make') }).click()
  await page.getByText(new RegExp(t('plan.gen.done_other', { count: 99 }).split('99')[1].split('.')[0])).waitFor()
  await audit(page, lang, 'week plan: made by the AI')
  // A meal out (2026-12-20): today's lunch, from the form; then We're back on Home.
  await page.getByRole('button', { name: t('plan.addMeal'), exact: true }).click()
  await page.getByRole('radio', { name: t('plan.kindOut') }).click()
  await page.getByLabel(t('plan.outName'), { exact: true }).fill('Sushi')
  await page.getByRole('combobox', { name: t('plan.meal') }).selectOption('lunch')
  await page.getByRole('button', { name: t('plan.addOut') }).click()
  await page.getByRole('region', { name: planDay(0, lang) }).getByText('Sushi', { exact: true }).waitFor()
  await audit(page, lang, 'week plan: a meal out')
  await page.goto(APP + '/')
  const todayMeals = page.getByRole('region', { name: t('home.today') })
  await todayMeals.waitFor()
  await audit(page, lang, 'home: on the menu today')
  await todayMeals.getByRole('button', { name: t('plan.back') }).click()
  await todayMeals.getByRole('region', { name: t('leftovers.broughtHome') }).waitFor()
  await audit(page, lang, 'home: back from a meal out')
  await todayMeals.getByRole('button', { name: t('leftovers.noneBrought') }).click()
  await todayMeals.getByRole('button', { name: t('plan.back') }).waitFor({ state: 'detached' })

  // A meal without a recipe (2026-12-19): the form, then its card.
  await page.goto(APP + '/recipes/saved')
  await page.getByRole('link', { name: t('meal.newLink') }).click()
  await page.getByRole('heading', { name: t('meal.newTitle') }).waitFor()
  await page.getByLabel(t('editRecipe.name'), { exact: true }).fill('Raclette')
  await page.getByLabel(t('meal.itemN', { n: 1 }), { exact: true }).fill(lang === 'en' ? 'Raclette cheese' : 'Fromage à raclette')
  await page.getByLabel(t('meal.amountN', { n: 1 }), { exact: true }).fill('800 g')
  await audit(page, lang, 'new meal without a recipe')
  await page.getByRole('button', { name: t('meal.save') }).click()
  await page.getByRole('button', { name: /^Raclette/ }).click()
  await page.getByRole('article', { name: 'Raclette' }).waitFor()
  await audit(page, lang, 'a meal without a recipe: its card')

  // A recipe page shared from the browser (Android share target), then pasted links.
  await page.goto(`${APP}/recipes/link?title=${encodeURIComponent('Pâté chinois | RICARDO')}&text=${encodeURIComponent(`Pâté chinois ${LINK}`)}`)
  await page.getByRole('article').waitFor()
  await audit(page, lang, 'recipe from a shared link')
  await page.getByLabel(t('link.label')).fill('https://www.coupdepouce.com/recettes/paywall')
  await page.getByRole('button', { name: t('link.read') }).click()
  await page.getByRole('link', { name: t('link.open', { site: 'coupdepouce.com' }) }).waitFor()
  await audit(page, lang, 'recipe from a link: the page could not be read')
  await page.getByLabel(t('link.label')).fill('pâté chinois')
  await page.getByRole('button', { name: t('link.read') }).click()
  await page.getByRole('alert').waitFor()
  await audit(page, lang, 'recipe from a link: not a link')
  await page.getByLabel(t('link.textLabel')).fill('Chicken and rice\nIngredients: 500 g chicken, 1 cup rice.\nBrown the chicken, add the rice, simmer 20 min.')
  await page.getByRole('button', { name: t('link.readText') }).click()
  await page.getByRole('article').waitFor()
  await audit(page, lang, 'add a recipe: pasted text')
  // Scan a written list (2026-12-23): the photo, then the lines to check.
  await page.route('**/functions/v1/read-list', (route) => route.fulfill({ json: {
    lines: [
      { name: 'Yogourt sans lactose', quantity: '750 g', crossedOut: false, unsure: false },
      { name: 'Poireaux', quantity: '3', crossedOut: false, unsure: true },
      { name: 'Papier de toilette', quantity: null, crossedOut: true, unsure: false },
    ],
    used: 3, limit: 100,
  } }))
  await page.goto(APP + '/list/scan')
  await page.getByRole('button', { name: t('flyer.takePhoto') }).waitFor()
  await audit(page, lang, 'written list scan')
  await page.getByTestId('list-gallery').setInputFiles(PHOTO)
  await page.getByRole('heading', { name: t('listScan.reviewTitle') }).waitFor()
  await audit(page, lang, 'written list scan: lines to check')
  await page.goto(APP + '/list')
  await page.getByRole('checkbox').first().waitFor()
  // The list loads, then refreshes from the database: tick once it has settled (a tick during the
  // refresh could be undone by it, which made this step flaky).
  await page.waitForLoadState('networkidle')
  await page.getByRole('checkbox').first().check()
  // With something left to buy, the ticked items wait in the closed cart.
  const cart = page.getByRole('button', { name: t('shopping.inCart_one', { count: 1 }) })
  await cart.waitFor()
  if ((await cart.getAttribute('aria-expanded')) === 'false') await cart.click()
  await page.getByRole('button', { name: t('shopping.clearChecked_one', { count: 1 }) }).waitFor()
  await audit(page, lang, 'shopping list with a checked item')
  // Taken off, then back with Undo, still checked (2026-12-22).
  await page.getByRole('button', { name: t('shopping.clearChecked_one', { count: 1 }) }).click()
  await page.getByRole('button', { name: t('shopping.undo') }).click()
  await cart.waitFor()
  await page.locator('summary', { hasText: t('regulars.title') }).click()
  await page.getByLabel(t('regulars.addLabel')).fill('Bread')
  await page.getByRole('button', { name: t('regulars.add') }).click()
  // Bread may be at home by now: then the button is the one that adds it all the same.
  await page.getByRole('button', { name: new RegExp(`^(${t('regulars.addOut_one', { count: 1 })}|${t('regulars.addEvery_one', { count: 1 })})$`) }).waitFor()
  await audit(page, lang, 'shopping list: regulars')
  await page.getByRole('button', { name: t('regulars.edit', { name: 'Bread' }) }).click()
  await page.locator('#regular-edit-amount').fill('2')
  await audit(page, lang, 'shopping list: changing a regular')
  await page.getByRole('button', { name: t('common.save'), exact: true }).click()
  await page.getByRole('button', { name: t('regulars.edit', { name: 'Bread, 2' }) }).waitFor()
  await page.getByRole('link', { name: t('aisles.link') }).click()
  await page.getByRole('list', { name: t('aisles.title') }).waitFor()
  await audit(page, lang, 'aisle order')
  // Dragged with a finger: Frozen to the top.
  const from = await page.getByTestId('grip-frozen').boundingBox()
  const to = await page.getByTestId('grip-produce').boundingBox()
  const x = from.x + 20
  const touch = await page.context().newCDPSession(page)
  const send = (type, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await send('touchStart', from.y + 20)
  for (let i = 1; i <= 10; i++) await send('touchMove', from.y + 20 + ((to.y - from.y) * i) / 10)
  await audit(page, lang, 'aisle order: a row being dragged')
  await send('touchEnd')
  await page.getByRole('button', { name: t('aisles.reset') }).waitFor()
  const top = await page.getByRole('list', { name: t('aisles.title') }).getByRole('listitem').first().textContent()
  if (top !== t('aisle.frozen')) throw new Error(`Dragging Frozen to the top left ${top} there`)
  await page.goBack()
  await page.getByRole('heading', { level: 1, name: t('pages.list') }).waitFor()

  // The household's food language changed: the offer to translate saved names, then the review
  // (the AI's answer stubbed), then the language set back.
  const other = lang === 'en' ? 'fr-CA' : 'en'
  await page.route('**/functions/v1/translate-names', (route) => {
    const { names } = route.request().postDataJSON()
    return route.fulfill({ json: { language: other, names: names.slice(0, 2).map((n, i) => ({ i, name: `${n} (2)` })), used: 2, limit: 60 } })
  })
  await page.goto(APP + '/more/food')
  // Foods we don't like (2026-12-22): two added at once, one with a long name.
  await page.getByLabel(t('disliked.addLabel')).fill('Olives, Champignons portobello marinés à l’huile et au vinaigre')
  await page.getByRole('button', { name: t('disliked.add'), exact: true }).first().click()
  await page.getByRole('button', { name: t('disliked.remove', { name: 'Olives' }) }).waitFor()
  await audit(page, lang, 'more: foods we don’t like')
  const foodLanguage = page.getByRole('radiogroup', { name: t('settings.foodLanguage') })
  await foodLanguage.getByRole('radio', { name: t(other === 'en' ? 'language.en' : 'language.fr') }).click()
  await page.getByRole('button', { name: t('translate.ask') }).waitFor()
  await audit(page, lang, 'more: translate saved names, offer')
  await page.getByRole('button', { name: t('translate.ask') }).click()
  await page.getByRole('heading', { name: t('translate.check') }).waitFor()
  await audit(page, lang, 'more: translate saved names, review')
  await page.getByRole('button', { name: t('common.cancel') }).click()
  await foodLanguage.getByRole('radio', { name: t(lang === 'en' ? 'language.en' : 'language.fr') }).click()
  await page.getByRole('button', { name: t('translate.notNow') }).click()
  await page.goto(APP + '/list')
  await page.getByLabel(t('shopping.addLabel')).waitFor()

  // Price Check (M8): a price typed for one item, then the form open for another store.
  await page.getByLabel(t('shopping.addLabel')).fill('Cheddar')
  await page.getByRole('button', { name: t('shopping.add'), exact: true }).click()
  // A line changed in place (2026-12-23).
  await page.getByRole('button', { name: t('shopping.edit', { name: 'Cheddar' }) }).click()
  await page.locator('#line-edit-amount').fill('400 g')
  await audit(page, lang, 'shopping list: changing a line')
  await page.getByRole('form', { name: 'Cheddar' }).getByRole('button', { name: t('common.save'), exact: true }).click()
  await page.getByRole('form', { name: 'Cheddar' }).waitFor({ state: 'detached' })
  await page.getByRole('checkbox', { name: /Cheddar/ }).waitFor()
  await page.goto(APP + '/prices')
  await page.getByRole('button', { name: /^Cheddar/ }).click()
  await page.getByRole('button', { name: new RegExp(`^${t('prices.addPrice')} Metro`) }).first().click()
  await page.getByLabel(t('prices.priceLabel')).fill(lang === 'fr-CA' ? '3,99' : '3.99')
  await page.getByLabel(t('prices.sizeLabel')).fill('500 g')
  await page.getByRole('button', { name: t('common.save') }).click()
  await page.getByText(t('prices.best'), { exact: true }).first().waitFor()
  await audit(page, lang, 'price check with a price')
  await page.getByRole('button', { name: new RegExp(`^${t('prices.addPrice')} Maxi`) }).first().click()
  await page.getByLabel(t('prices.priceLabel')).waitFor()
  await audit(page, lang, 'price check: typing a price')
  // Online prices for a chosen city, with GroceryPulse's answer stubbed (no request leaves the test).
  await page.route('https://grocerypulse.ca/api/shopper/compare**', (route) => {
    const id = Number(new URL(route.request().url()).searchParams.get('items'))
    const row = (key, price) => ({
      key, totalCad: price, pricedItemIds: [id], onSaleItemIds: [], storeLinks: [{ itemId: id, url: `https://www.${key}.ca/p/${id}` }],
      itemObservationDates: [{ itemId: id, observedAt: new Date().toISOString().slice(0, 10) }],
    })
    return route.fulfill({ json: { stores: [row('maxi', 6.49), row('superc', 6.99)] } })
  })
  await page.getByRole('button', { name: t('common.cancel') }).click()
  await page.getByLabel(t('prices.cityLabel')).selectOption('montreal')
  await page.getByText(new RegExp(`GroceryPulse\\)$`)).first().waitFor()
  await audit(page, lang, 'price check with online prices')
  // Every price at one store on one screen (from the flyer or a receipt).
  await page.getByRole('button', { name: t('prices.update') }).click()
  await page.getByRole('button', { name: t('prices.byStoreOpen', { store: 'Super C' }) }).click()
  await page.getByRole('form', { name: t('prices.storeFormTitle', { store: 'Super C' }) }).waitFor()
  await audit(page, lang, 'price check: prices at one store')
  await page.getByRole('button', { name: t('common.cancel') }).click()
  // Scan a flyer (A1): pick the chain and a page, then the deals found for the list.
  await page.route('**/functions/v1/read-flyer', (route) => {
    const until = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10)
    const list = route.request().postDataJSON().list
    return route.fulfill({
      json: {
        deals: [
          { name: 'Cheddar fort', brand: 'Black Diamond', price: 4.99, per: 'item', size: '400 g', until, listItem: list[0] ?? null },
          { name: 'Bananes', brand: null, price: 1.52, per: 'kg', size: null, until, listItem: null },
        ],
        used: 3, limit: 30,
      },
    })
  })
  await page.getByRole('link', { name: new RegExp(`^${t('flyer.open')}`) }).click()
  await page.getByRole('radio', { name: 'Maxi' }).check()
  await audit(page, lang, 'flyer scan: chain picked')
  await page.getByTestId('flyer-gallery').setInputFiles(PHOTO)
  await page.getByRole('heading', { name: t('flyer.reviewTitle', { store: 'Maxi' }) }).waitFor()
  await page.getByText(t('flyer.others_one', { count: 1 })).click()
  await audit(page, lang, 'flyer scan: deals on the list')
  await page.getByRole('button', { name: t('flyer.save_one', { count: 1 }) }).click()
  await page.getByText(t('prices.sourceTitle'), { exact: true }).waitFor()
  // With a city chosen the explanation is folded: open it to change the city.
  await page.getByText(t('prices.sourceTitle'), { exact: true }).click()
  await page.getByLabel(t('prices.cityLabel')).selectOption('')

  await page.goto(APP + '/inventory?in=fridge')
  await page.getByRole('button', { name: t('clear.button', { place: t('clear.place.fridge') }) }).click()
  await page.getByLabel(t('clear.typeLabel', { word: t('location.fridge') })).fill(t('location.fridge'))
  await audit(page, lang, 'clear a place: confirmation')
  await page.getByRole('button', { name: t('clear.confirm_other', { count: 2 }) }).click()
  await page.getByRole('button', { name: t('clear.undo') }).waitFor()
  await audit(page, lang, 'clear a place: done, with undo')

  // The alert screen a notification opens, with one item and with several.
  await page.getByRole('button', { name: t('clear.undo') }).click()
  await page.getByRole('group', { name: t('inventory.listLabel'), exact: true }).waitFor()
  const ids = await page
    .getByRole('group', { name: t('inventory.listLabel'), exact: true })
    .getByRole('link')
    .evaluateAll((links) => links.map((a) => a.getAttribute('href').split('/').pop()))
  await page.goto(`${APP}/alert?items=${ids[0]}`)
  await page.getByRole('link', { name: t('alerts.viewItem') }).waitFor()
  await audit(page, lang, 'alert: one item')
  await page.goto(`${APP}/alert?items=${ids.join(',')}`)
  await page.getByRole('link', { name: t('alerts.viewAll') }).waitFor()
  await audit(page, lang, 'alert: several items')

  // Settings with alerts on (a stand-in subscription: no push service in this browser).
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' })
    const fake = { endpoint: 'https://fcm.googleapis.com/fcm/send/a11y', options: {}, toJSON: () => ({ keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }), unsubscribe: async () => true }
    PushManager.prototype.getSubscription = async () => fake
  })
  await page.goto(APP + '/more/alerts')
  await page.getByLabel(t('alerts.time')).waitFor()
  await audit(page, lang, 'settings: alerts on')
  // The evening reminder (2026-12-20): its setting, then the screen it opens.
  const eatBox = page.getByRole('checkbox', { name: t('eaten.settingLabel') })
  await eatBox.check()
  await page.getByLabel(t('eaten.time')).waitFor()
  const thawBox = page.getByRole('checkbox', { name: t('eaten.thawLabel') })
  await thawBox.check()
  await audit(page, lang, 'settings: evening reminder on')
  await thawBox.uncheck()
  await eatBox.uncheck()
  await page.getByLabel(t('eaten.time')).waitFor({ state: 'detached' })
  await page.goto(APP + '/eaten')
  await page.getByRole('heading', { name: t('eaten.title') }).waitFor()
  await audit(page, lang, 'anything to update?')
  await page.getByRole('button', { name: new RegExp(`^${t('eaten.pick')}`) }).click()
  const pickList = page.getByRole('region', { name: t('eaten.pickTitle') })
  await pickList.getByRole('checkbox').first().check()
  await pickList.getByRole('radio', { name: t('eaten.some') }).first().click()
  await audit(page, lang, 'anything to update?: pick from the inventory')
  const removedForList = (url) => url.pathname.endsWith('/inventory_items') && url.searchParams.has('removed_as')
  const goneFood = (id, name, category, quantity, unit, removed_as) => {
    const now = new Date()
    return { id, name, canonical_name: null, category, quantity, unit, expires_on: new Date(+now + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }), deleted_at: now.toISOString(), removed_as }
  }
  await page.route(removedForList, (route) =>
    route.fulfill({ json: [goneFood('m1', 'Milk', 'dairy', 4, 'L', 'used'), goneFood('m3', 'Lettuce', 'produce', 1, null, 'thrown'), goneFood('m4', 'Chili', 'leftovers', 2, 'portions', 'used')], headers: { 'access-control-allow-origin': '*' } }),
  )
  await page.goto(APP + '/money')
  await page.getByRole('region', { name: t('money.savedList') }).waitFor()
  await page.locator('details > summary').click()
  await audit(page, lang, 'saved and thrown out')
  await page.getByRole('radio', { name: t('money.preset.custom') }).click()
  await audit(page, lang, 'saved and thrown out: choosing dates')
  await page.unroute(removedForList)
  await page.goto(APP + '/more/household')

  // M10: start a second household from More, then the switcher on Home and an alert for food
  // in the other household.
  await page.locator('summary', { hasText: t('households.startTitle') }).click()
  await page.getByRole('textbox', { name: t('households.newName') }).fill('Le chalet')
  await page.getByRole('button', { name: t('households.start') }).click()
  await page.getByText(t('households.openNow')).waitFor()
  await audit(page, lang, 'more: two households')
  await page.goto(APP + '/')
  await page.getByRole('list', { name: t('households.switcherLabel') }).waitFor()
  await audit(page, lang, 'home: household switcher')
  await page.goto(`${APP}/alert?items=${ids.join(',')}`)
  await page.getByText(t('alerts.otherHousehold')).waitFor()
  await audit(page, lang, 'alert: food in another household')
  await ctx.close()
}

/** The invitation-code way in: invite link → guest → name and household → add an email later. */
async function runGuest(lang) {
  const t = translator(strings(lang))
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: lang })
  await ctx.addInitScript((l) => {
    // Also runs in the sandboxed Search Suggestions frame, which has no storage.
    try {
      localStorage.setItem('lang', l)
    } catch {}
  }, lang)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
  const email = `a11y-guest-${lang.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@test.local`

  // A typed code in the wrong format, on the plain sign-in screen.
  await page.goto(APP)
  await page.getByLabel(t('setup.inviteCode')).fill('abc')
  await page.getByRole('button', { name: t('signIn.codeContinue') }).click()
  await page.getByText(t('signIn.codeFormat')).waitFor()
  await audit(page, lang, 'sign-in: code in the wrong format')

  await page.goto(`${APP}/join/${await appInviteCode()}`)
  await page.getByRole('heading', { name: t('inviteLink.title') }).waitFor()
  await audit(page, lang, 'invite link, in a browser tab')
  await page.getByRole('button', { name: t('inviteLink.continueHere') }).click()
  await page.getByLabel(t('setup.householdName')).waitFor()
  await audit(page, lang, 'setup as a guest (no name yet)')
  await page.getByLabel(t('setup.yourName')).fill('Alex')
  await page.getByLabel(t('setup.householdName')).fill('Alex & co')
  await page.getByRole('button', { name: t('setup.create') }).click()
  await page.getByRole('heading', { name: t('home.welcome', { name: 'Alex' }) }).waitFor()

  await page.goto(APP + '/more/account')
  await page.getByText(t('account.guest')).waitFor()
  await audit(page, lang, 'more: guest account')
  await page.getByRole('button', { name: t('account.signOut') }).click()
  await page.getByRole('button', { name: t('account.signOutAnyway') }).waitFor()
  await audit(page, lang, 'more: guest sign-out warning')
  await page.getByRole('button', { name: t('common.cancel') }).click()
  await page.getByLabel(t('signIn.emailLabel')).fill(email)
  await page.getByRole('button', { name: t('signIn.sendCode') }).click()
  await page.getByLabel(t('signIn.codeLabel')).waitFor()
  await audit(page, lang, 'more: add email, code')
  await page.getByLabel(t('signIn.codeLabel')).fill(await codeFor(email))
  await page.getByRole('button', { name: t('account.addEmailConfirm') }).click()
  await page.getByText(t('account.signedInAs', { email })).waitFor()
  await audit(page, lang, 'more: email added')
  await ctx.close()
}

try {
  // A11Y_LANG=en or fr-CA: only that language (two runs side by side take half the time).
  for (const lang of process.env.A11Y_LANG ? [process.env.A11Y_LANG] : ['en', 'fr-CA']) {
    await run(lang)
    await runGuest(lang)
  }
} catch (e) {
  // What was on the screen when a step gave up: a failure on GitHub leaves nothing else to look at.
  for (const p of browser.contexts().flatMap((c) => c.pages())) {
    console.error(`\nSTUCK ON ${p.url()}\n${await p.locator('body').innerText({ timeout: 5000 }).catch(() => '(nothing to read)')}`)
  }
  throw e
} finally {
  await browser.close()
}

if (problems.length) {
  console.error(`\n${problems.length} accessibility problem(s):`)
  for (const p of problems) console.error(`- [${p.impact}] ${p.id} (${p.lang}, ${p.screen}): ${p.help}\n    ${p.target}\n    ${p.html}`)
  process.exit(1)
}
console.log(`\nNo accessibility problems on any screen, in ${process.env.A11Y_LANG ?? 'English and French'}.`)
