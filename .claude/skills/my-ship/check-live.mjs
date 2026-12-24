// Is it live? Reads every script the live app lists (screens load on demand, so the first page's
// script is not enough), looks for the texts given, then opens the app signed out in both languages.
//   node .claude/skills/my-ship/check-live.mjs "a new English text" "un nouveau texte français" ...
// Exit 1 when a text is missing or a page has an error.
import { createRequire } from 'node:module'
const LIVE = process.env.LIVE_URL ?? 'https://kitchen-inventory.simon-charbonneau.workers.dev'
const wanted = process.argv.slice(2)
const get = async (path) => {
  const r = await fetch(`${LIVE}/${path}`, { cache: 'no-store' })
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`)
  return r.text()
}

const files = [...new Set((await get('sw.js')).match(/assets\/[\w.-]+\.js/g))]
const code = (await Promise.all(files.map(get))).join('\n')
console.log(`${files.length} scripts read`)
let bad = 0
for (const text of wanted) {
  const found = code.includes(text)
  if (!found) bad++
  console.log(found ? 'live   ' : 'MISSING', text)
}

const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch()
for (const locale of ['en-CA', 'fr-CA']) {
  const page = await (await browser.newContext({ locale, viewport: { width: 412, height: 900 } })).newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const start = Date.now()
  await page.goto(LIVE)
  await page.getByRole('heading').first().waitFor()
  console.log(`${locale}: opened in ${Date.now() - start} ms, ${errors.length} errors`, ...errors)
  bad += errors.length
}
await browser.close()
process.exit(bad ? 1 : 0)
