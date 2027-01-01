// AI eval (M3 "Done when"): runs the typed sentences and the golden photos through each
// Gemini model, using the same prompts and clean-up as the Edge Functions, and writes a
// Markdown report. Run by the "AI eval" GitHub workflow with the GEMINI_API_KEY secret.
//
//   GEMINI_API_KEY=… node ai/eval.ts [--only text,photos,receipts,recipes,check,ask,edit,flyer,list] [--text-models a,b] [--vision-models a,b]
//                                    [--recipe-models a,b] [--search-models a,b] [--no-search]
//
// Photos are read from ai/golden/ and sent to the API only; nothing is stored or logged.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { AIError, type AIProvider, type InventoryContextItem } from '../supabase/functions/_shared/ai/provider.ts'
import { DEFAULT_WORKERS_VISION_MODELS, WorkersAIProvider } from '../supabase/functions/_shared/ai/workers.ts'
import { DEFAULT_SEARCH_MODELS, DEFAULT_TEXT_MODELS, DEFAULT_VISION_MODELS, GeminiProvider, modelList, type GeminiConfig } from '../supabase/functions/_shared/ai/gemini.ts'
import { normalizeChanges, normalizeCheck, normalizeDetected } from '../supabase/functions/_shared/ai/normalize.ts'
import { MAX_PHOTOS_PER_REQUEST, type Category, type ItemToCheck, type Language, type OtherLine } from '../supabase/functions/_shared/ai/schemas.ts'
import { cutLinesHeldElsewhere } from '../supabase/functions/_shared/ai/receiptLines.ts'
import { cookedMismatch, recipeMismatch, scoreAnswer, scorePhotos, scoreText, type AskCase, type PhotoCase, type TextCase } from './score.ts'
import type { AskedRecipe } from '../supabase/functions/_shared/ai/recipes/ask.ts'
import type { RecipeToEdit } from '../supabase/functions/_shared/ai/recipes/edit.ts'
import { scoreEdit, type EditCase } from './edit.ts'
import type { RecipeInventoryItem } from '../supabase/functions/_shared/ai/recipes/prompts.ts'
import { quebecToday } from '../supabase/functions/_shared/recipes/handler.ts'
import { scoreFlyer, scoreOver, type FlyerCase } from './flyer.ts'
import { scoreList, type ListCase } from './list.ts'
import { normalizeList } from '../supabase/functions/_shared/ai/list.ts'
import { normalizeFlyer } from '../supabase/functions/_shared/ai/flyer.ts'
import { droppedRecipes, recording, runRecipeCase, scoreRecipes, type CaseItem, type RecipeCase } from './recipes.ts'
import type { RecipeSite } from '../supabase/functions/_shared/ai/recipes/sites.ts'

const TEXT_TARGET = 0.9
const CHECK_TARGET = 0.8
const ASK_TARGET = 0.8
const EDIT_TARGET = 0.8
const RECIPE_TARGET = 0.9
const FLYER_TARGET = 0.9
const LIST_TARGET = 0.9
const PHOTO_TARGET = 0.8
const dir = new URL('.', import.meta.url)

const { values: args } = parseArgs({
  options: {
    only: { type: 'string' },
    'text-models': { type: 'string' },
    'vision-models': { type: 'string' },
    'recipe-models': { type: 'string' },
    'search-models': { type: 'string' },
    // Skip the cases that use Google Search (about 20 a day on the free tier).
    'no-search': { type: 'boolean', default: false },
    // Only the recipe cases whose id matches this pattern (e.g. "^site-" for the search cases).
    cases: { type: 'string' },
    out: { type: 'string', default: 'ai-eval-report.md' },
    // The app sends each photo on its own at high resolution. These compare the alternatives:
    // all photos of a case in one request, and medium resolution.
    together: { type: 'boolean', default: false },
    'medium-resolution': { type: 'boolean', default: false },
    // Several photo settings in one run, separated by ";", each a comma list of: base,
    // ultra-high, medium-resolution, thinking=low|medium|high, look-again (as the app's button, once per photo).
    // Example: "base;ultra-high;look-again".
    'photo-variants': { type: 'string' },
  },
})

type PhotoVariant = { label: string; options: Pick<GeminiConfig, 'mediaResolution' | 'photoThinking'>; again?: boolean }

function photoVariants(value: string | undefined): PhotoVariant[] {
  const base: PhotoVariant['options'] = args['medium-resolution'] ? { mediaResolution: 'MEDIA_RESOLUTION_MEDIUM' } : {}
  if (!value?.trim()) return [{ label: args['medium-resolution'] ? 'medium resolution' : '', options: base }]
  return value.split(';').map((v) => v.trim()).filter(Boolean).map((v) => {
    const options: PhotoVariant['options'] = {}
    let again = false
    for (const word of v.split(',').map((w) => w.trim())) {
      if (word === 'base') continue
      else if (word === 'ultra-high') options.mediaResolution = 'MEDIA_RESOLUTION_ULTRA_HIGH'
      else if (word === 'medium-resolution') options.mediaResolution = 'MEDIA_RESOLUTION_MEDIUM'
      else if (word === 'look-again') again = true
      else if (/^thinking=(low|medium|high)$/.test(word)) options.photoThinking = word.split('=')[1].toUpperCase() as 'LOW' | 'MEDIUM' | 'HIGH'
      else throw new Error(`Unknown photo setting: ${word}`)
    }
    return { label: v, options, again }
  })
}

const apiKey = process.env.GEMINI_API_KEY
if (!apiKey) {
  console.error('GEMINI_API_KEY is not set.')
  process.exit(1)
}

const lines: string[] = []
const say = (l = '') => {
  lines.push(l)
  console.log(l)
}

/** Free-tier requests per minute (docs/SERVICES.md), as a pause between calls to one model. */
function pauseMs(model: string): number {
  if (model.startsWith('@cf/')) return 1_000 // Workers AI: hundreds of requests a minute; the limit is the daily neurons
  if (model.startsWith('gemma')) return 2_500
  if (model.includes('flash-lite')) return 4_500
  return 13_000
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Google sometimes times out or answers busy (the app then moves to the second AI). Ask once
 *  more after a pause, so a score is about the answers and not about that minute's load. */
const BUSY_PAUSE_MS = 20_000
let busyRetries = 0
async function retryBusy<T>(fn: () => Promise<T>, busy: (r: T) => boolean = () => false): Promise<T> {
  let first: T
  try {
    first = await fn()
  } catch (e) {
    if (!(e instanceof AIError && e.code === 'ai_unavailable')) throw e
    busyRetries++
    await sleep(BUSY_PAUSE_MS)
    return fn()
  }
  if (!busy(first)) return first
  busyRetries++
  await sleep(BUSY_PAUSE_MS)
  return fn()
}

async function listModels(): Promise<string[]> {
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {
    headers: { 'x-goog-api-key': apiKey! },
  })
  if (!res.ok) throw new Error(`models.list failed: HTTP ${res.status}`)
  const body = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }
  return (body.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
}

/** What to run: "both" (the default) is typed updates and photos; recipes are asked for by name. */
const only = new Set((args.only ?? 'both').split(',').flatMap((x) => (x.trim() === 'both' ? ['text', 'photos'] : [x.trim()])))

const errorText = (e: unknown) => (e instanceof AIError ? `${e.code} (${e.message})` : String(e))
const pct = (x: number) => `${Math.round(x * 100)}%`

type EvalAI = Pick<AIProvider, 'detectItems' | 'parseInventoryText'>

async function evalText(model: string, inventory: InventoryContextItem[], cases: TextCase[], ai?: EvalAI) {
  const provider = ai ?? new GeminiProvider({ apiKey: apiKey!, visionModels: [model], textModels: [model] })
  let passed = 0
  const rows: string[] = []
  for (const c of cases) {
    try {
      const raw = await retryBusy(() => provider.parseInventoryText(c.text, { language: c.language, foodLanguage: c.foodLanguage, inventory }))
      const result = scoreText(c.expect, normalizeChanges(raw.value.changes, inventory, c.language))
      const wish = recipeMismatch(c.recipe, raw.value.recipe)
      if (wish) result.problems.push(wish)
      const cooked = cookedMismatch(c.cooked, raw.value.cooked)
      if (cooked) result.problems.push(cooked)
      if (result.pass && !wish && !cooked) passed++
      rows.push(`| ${c.id} | ${result.pass ? '✓' : '✗'} | ${result.problems.join('; ').replace(/\|/g, '/')} |`)
    } catch (e) {
      rows.push(`| ${c.id} | error | ${errorText(e)} |`)
    }
    await sleep(pauseMs(model))
  }
  const score = passed / cases.length
  say(`### Typed updates: ${model} — ${passed}/${cases.length} (${pct(score)}) ${score >= TEXT_TARGET ? '✅' : '❌'}`)
  say()
  say('| Case | Result | Problems |')
  say('|---|---|---|')
  rows.forEach((r) => say(r))
  say()
  return score
}

async function evalPhotos(model: string, cases: PhotoCase[], variant: PhotoVariant, ai?: EvalAI) {
  const provider = ai ?? new GeminiProvider({ apiKey: apiKey!, visionModels: [model], textModels: [model], ...variant.options })
  const total = { correct: 0, flagged: 0, wrong: 0, missed: 0, expected: 0, misplaced: 0 }
  let asked = 0
  let located = 0
  /** Receipt cases whose count came to the receipt's own, of those with a count. */
  const counts = { right: 0, cases: 0 }
  const rows: string[] = []
  for (const c of cases) {
    const photos = c.photos.map((p) => ({
      base64Jpeg: readFileSync(new URL(`golden/${p.file}`, dir)).toString('base64'),
      location: p.location,
    }))
    const started = Date.now()
    try {
      const ctx = { language: 'en' as const, inventory: [] }
      const groups = args.together ? [photos] : photos.map((p) => [p])
      const raw = []
      /** Per photo: packages the AI saw but couldn't name (and what a second look added). */
      const unnamed: string[] = []
      /** Receipts: each photo's answer on its own, as the app gets it, with its lines that aren't food
       *  and the count a photo printed; added up below as the app does (receiptCount in the app). */
      const receiptItems: (ReturnType<typeof normalizeDetected>[number])[] = []
      const otherLines: (OtherLine & { photo: number })[] = []
      let printed: number | undefined
      for (const [i, group] of groups.entries()) {
        if (i > 0) await sleep(pauseMs(model))
        // One photo per request: point each item at its photo in the case, as the app does.
        const offset = args.together ? 0 : i
        const first = await retryBusy(() => provider.detectItems(group, ctx))
        const found = [...first.value]
        if (variant.again) {
          await sleep(pauseMs(model))
          found.push(...(await retryBusy(() => provider.detectItems(group, { ...ctx, listed: first.value.map((it) => it.name) }))).value)
        }
        unnamed.push(`${first.unnamed ?? '?'}${variant.again ? ` (+${found.length - first.value.length})` : ''}`)
        // With --together, the lines that aren't food can't be placed on a photo.
        otherLines.push(...(first.otherLines ?? []).map((l) => ({ ...l, photo: args.together ? -1 : i })))
        printed = first.receiptCount ?? printed
        receiptItems.push(...normalizeDetected(found, [], 'en', group.map((p) => p.location)).map((it) => ({ ...it, photo: it.photo + offset })))
        raw.push(...found.map((it) => ({ ...it, photo: it.photo + offset })))
      }
      const proposed = normalizeDetected(raw, [], 'en', photos.map((p) => p.location))
      const countLine = c.count === undefined ? '' : (() => {
        const r = receiptCount(receiptItems, otherLines, new Set(photos.flatMap((p, k) => (p.location === 'receipt' ? [k] : []))))
        counts.cases++
        if (r.total === c.count) counts.right++
        const shown = (l: { name: string; photo: number; edge?: 'top' | 'bottom' }, units: number) =>
          `${l.name} ×${units} (photo ${l.photo + 1}${l.edge ? `, cut at the ${l.edge}${r.left.has(l) ? ', held by the other part' : ''}` : ''})`
        const named = otherLines.length ? `: ${otherLines.map((l) => shown(l, l.units)).join(', ').replace(/\|/g, '/')}` : ''
        const food = receiptItems.filter((p) => p.bought).map((p) => shown(p, p.units ?? 1)).join(', ').replace(/\|/g, '/')
        return `${r.total === c.count ? '✓' : '✗'} items counted ${r.total} (food ${r.food}, other ${r.total - r.food}${named}), receipt says ${printed ?? 'nothing read'}, expected ${c.count}<br>${food}<br>`
      })()
      if (c.items.length === 0) {
        rows.push(`| ${c.id} | | | | ${((Date.now() - started) / 1000).toFixed(1)} s | ${countLine} |`)
        await sleep(pauseMs(model))
        continue
      }
      const s = scorePhotos(c.items, proposed)
      for (const p of proposed) if (p.question) { asked++; if (p.box) located++ }
      total.correct += s.correct
      total.misplaced += s.misplaced
      total.flagged += s.flagged
      total.wrong += s.wrong
      total.missed += s.missed
      total.expected += c.items.length
      rows.push(`| ${c.id} | ${pct(s.score)} | ${pct(s.precision)} | ${pct(s.found)} | ${((Date.now() - started) / 1000).toFixed(1)} s | ${countLine}missed ${s.missed}, unnamed per photo: ${unnamed.join(', ')}<br>${s.details.join('<br>').replace(/\|/g, '/')} |`)
    } catch (e) {
      total.missed += c.items.length
      total.expected += c.items.length
      rows.push(`| ${c.id} | error | | | | ${errorText(e)} |`)
    }
    await sleep(pauseMs(model))
  }
  const counted = total.correct + total.flagged + total.wrong + total.missed
  const score = counted === 0 ? 0 : (total.correct + total.flagged) / counted
  const proposed = total.correct + total.flagged + total.wrong
  const right = proposed === 0 ? 0 : (total.correct + total.flagged) / proposed
  const found = total.expected === 0 ? 0 : (total.expected - total.missed) / total.expected
  const mode = (args.together ? ', photos together' : '') + (variant.label ? `, ${variant.label}` : '')
  // The M3 pass mark is on Right (owner decision 2026-12-18); Found is tracked to improve.
  if (total.expected === 0) say(`### Receipt counts: ${model}${mode} — ${counts.right}/${counts.cases} ${counts.right === counts.cases ? '✅' : '❌'}`)
  else say(`### Photos: ${model}${mode} — ${pct(right)} right ${right >= PHOTO_TARGET ? '✅' : '❌'}, ${pct(found)} found`)
  say()
  if (total.expected > 0) say(`${total.correct} correct, ${total.flagged} flagged with a question, ${total.wrong} wrong, ${total.missed} missed.`)
  if (asked > 0) say(`${located} of ${asked} questions said where the item is in the photo (the zoom on the review screen).`)
  if (total.misplaced > 0) say(`${total.misplaced} correct but proposed for another place than expected (groceries).`)
  if (counts.cases > 0) say(`Receipts: ${counts.right} of ${counts.cases} counted the same number of items as the receipt prints.`)
  if (total.expected > 0) say(`Of what it proposed, ${pct(right)} was correct or flagged. It found ${pct(found)} of the expected food.`)
  say()
  say('| Case | Score | Right | Found | Time | Items |')
  say('|---|---|---|---|---|---|')
  rows.forEach((r) => say(r))
  say()
  return { score, right, found, counts }
}

async function evalRecipes(model: string, searchModels: string[], items: CaseItem[], sites: RecipeSite[], cases: RecipeCase[]) {
  const gemini = new GeminiProvider({
    apiKey: apiKey!,
    visionModels: [model],
    textModels: [model],
    recipeModels: [model],
    searchModels,
    log: (l) => (l.startsWith('ai search') || l.startsWith('ai link')) && console.log(`  (${l})`),
  })
  const today = quebecToday()
  let passed = 0
  const rows: string[] = []
  for (const c of cases) {
    const { provider, seen } = recording(gemini)
    const started = Date.now()
    try {
      // Without a search model, a "from <site>" case must open the browser search instead.
      const asked = searchModels.length === 0 && c.expect.source ? { ...c, expect: { browserSearch: c.expect.source } } : c
      const answer = await retryBusy(() => runRecipeCase(provider, asked, items, sites, today), (a) => a.error === 'ai_unavailable')
      const problems = scoreRecipes(asked, answer, seen.grounding)
      const dropped = problems.length ? droppedRecipes(asked, seen.raw, answer.recipes ?? []) : []
      if (dropped.length) problems.push(`not shown: ${dropped.join('; ')}`)
      if (problems.length === 0) passed++
      const shown = (answer.recipes ?? []).map((r) => `${r.title} (${r.minutes} min, ${r.difficulty}${r.source ? `, ${r.source.site}` : ''})`).join('; ')
      rows.push(`| ${c.id} | ${problems.length ? '✗' : '✓'} | ${((Date.now() - started) / 1000).toFixed(1)} s | ${shown.replace(/\|/g, '/')} | ${problems.join('; ').replace(/\|/g, '/')} |`)
    } catch (e) {
      rows.push(`| ${c.id} | error | | | ${errorText(e)} |`)
    }
    // A search case with no search model makes no AI request: no pause needed.
    if (!c.search) await sleep(pauseMs(model))
    else if (searchModels.length) await sleep(pauseMs(searchModels[0]))
  }
  const score = cases.length ? passed / cases.length : 0
  say(`### Recipes: ${model} (search: ${searchModels.join(', ') || 'none'}) — ${passed}/${cases.length} (${pct(score)}) ${score >= RECIPE_TARGET ? '✅' : '❌'}`)
  say()
  say('| Case | Result | Time | Recipes | Problems |')
  say('|---|---|---|---|---|')
  rows.forEach((r) => say(r))
  say()
  return score
}

const available = await listModels()
say('# AI eval')
say()
say('## Models this key can use')
say()
say(available.filter((m) => /gemini|gemma/.test(m)).map((m) => `\`${m}\``).join(', ') || '(none)')
say()
const missing = [...new Set([...DEFAULT_VISION_MODELS, ...DEFAULT_TEXT_MODELS])].filter((m) => !available.includes(m))
if (missing.length) say(`Default models **not available**: ${missing.map((m) => `\`${m}\``).join(', ')}. Update the defaults in \`supabase/functions/_shared/ai/gemini.ts\`.`)
else say('All default models are available.')
say()

const pick = (value: string | undefined, fallback: string[]) =>
  modelList(value, fallback).filter((m) => available.includes(m) || (console.warn(`skipping ${m}: not available`), false))

const summary: string[] = []
if (only.has('text')) {
  const { inventory, cases } = JSON.parse(readFileSync(new URL('text-cases.json', dir), 'utf8')) as { inventory: InventoryContextItem[]; cases: TextCase[] }
  say(`## Typed updates (${cases.length} sentences, target ${pct(TEXT_TARGET)})`)
  say()
  // Full Flash models allow only 20 requests a day: by default they are kept for photos.
  const cheap = DEFAULT_TEXT_MODELS.filter((m) => m.includes('flash-lite') || m.startsWith('gemma'))
  for (const model of pick(args['text-models'], cheap)) {
    summary.push(`| typed | ${model} | ${pct(await evalText(model, inventory, cases))} |`)
  }
}
/**
 * A receipt's items as the app adds them up (apps/web/src/lib/receiptCount.ts): a line cut where two
 * parts meet and held by the other part once (the same shared rule), a whole line read in two photos
 * once (same name, amount and price), and the lines that aren't food likewise.
 */
function receiptCount(items: (ReturnType<typeof normalizeDetected>[number])[], others: (OtherLine & { photo: number })[], receiptAt: Set<number>) {
  const onReceipt = items.filter((p) => p.bought && receiptAt.has(p.photo))
  const left = cutLinesHeldElsewhere<{ photo: number; name: string; canonicalName?: string; edge?: 'top' | 'bottom' }>([...onReceipt, ...others], receiptAt)
  const key = (l: { name: string }) => l.name.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').trim()
  const once = <T extends { photo: number; name: string }>(lines: T[], same: (a: T, b: T) => boolean) => {
    const kept: { line: T; matched: Set<number> }[] = []
    for (const line of lines) {
      if (left.has(line)) continue
      const twin = kept.find((k) => k.line.photo !== line.photo && !k.matched.has(line.photo) && key(k.line) === key(line) && same(k.line, line))
      if (twin) twin.matched.add(line.photo)
      else kept.push({ line, matched: new Set() })
    }
    return kept.map((k) => k.line)
  }
  const food = once(onReceipt, (a, b) => a.location === b.location && a.quantity === b.quantity && a.unit === b.unit && a.price?.amount === b.price?.amount).reduce((n, p) => n + (p.units ?? 1), 0)
  const other = once([...others].sort((a, b) => a.photo - b.photo), (a, b) => a.units === b.units).reduce((n, l) => n + l.units, 0)
  return { total: food + other, food, left }
}

// The golden photos are the owner's fridge and pantry: they are kept in a private repo, whose
// AI eval workflow copies them to ai/golden/ before running this file (README "AI eval").
function goldenCases(): PhotoCase[] {
  const file = new URL('golden/cases.json', dir)
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as PhotoCase[]) : []
}

// "receipts" runs only the golden receipts that have a count (one request per photo).
if (only.has('photos') || only.has('receipts')) {
  const cases = goldenCases().filter((c) => only.has('photos') || c.count !== undefined)
  const tooMany = cases.find((c) => c.photos.length > MAX_PHOTOS_PER_REQUEST)
  if (tooMany) throw new Error(`${tooMany.id}: at most ${MAX_PHOTOS_PER_REQUEST} photos per case`)
  say(`## Photos (${cases.length} cases, target ${pct(PHOTO_TARGET)} right)`)
  say()
  // Full Flash models allow only 20 requests a day and a run uses one per photo: named only.
  const cheapVision = DEFAULT_VISION_MODELS.filter((m) => m.includes('flash-lite'))
  if (cases.length === 0) say('No golden photos here: they are kept in the owner\'s private repo, whose AI eval copies them to `ai/golden/` (see `ai/README.md`).')
  else for (const model of pick(args['vision-models'], cheapVision)) {
      for (const variant of photoVariants(args['photo-variants'])) {
        const r = await evalPhotos(model, cases, variant)
        const receipts = r.counts.cases ? `, receipt counts ${r.counts.right}/${r.counts.cases}` : ''
        summary.push(`| photos${args.together ? ' (together)' : ''}${variant.label ? ` (${variant.label})` : ''} | ${model} | right ${pct(r.right)}, found ${pct(r.found)} (score ${pct(r.score)})${receipts} |`)
      }
    }
  say()
}
if (only.has('recipes')) {
  const file = JSON.parse(readFileSync(new URL('recipe-cases.json', dir), 'utf8')) as { inventory: CaseItem[]; sites: RecipeSite[]; cases: RecipeCase[] }
  const cases = file.cases.filter((c) => !(args['no-search'] && c.search) && (!args.cases || new RegExp(args.cases).test(c.id)))
  say(`## Recipes (${cases.length} cases, target ${pct(RECIPE_TARGET)})`)
  say()
  say('Each case goes through the suggest-recipes (or read-recipe-link) function code with the real model. A source must be a page Google returned for that request, from the named site; a shared link\'s source must be that link.')
  say()
  const cheap = DEFAULT_TEXT_MODELS.filter((m) => m.includes('flash-lite'))
  const searchModels = pick(args['search-models'], DEFAULT_SEARCH_MODELS)
  if (searchModels.length === 0) say('No search model set (the free tier has none): the "from <site>" cases check that the app opens the browser search instead.')

  for (const model of pick(args['recipe-models'], cheap.slice(0, 1))) {
    summary.push(`| recipes | ${model} | ${pct(await evalRecipes(model, searchModels, file.inventory, file.sites, cases))} |`)
  }
}
if (only.has('workers')) {
  // The second AI (Cloudflare Workers AI), on the same typed sentences and golden photos. Its free
  // 10,000 neurons a day are shared with the app: one model per run.
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
  const apiToken = process.env.CLOUDFLARE_API_TOKEN
  say('## Second AI: Cloudflare Workers AI')
  say()
  if (!accountId || !apiToken) say('No CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN secret: skipped.')
  else {
    const { inventory, cases: textCases } = JSON.parse(readFileSync(new URL('text-cases.json', dir), 'utf8')) as { inventory: InventoryContextItem[]; cases: TextCase[] }
    const photoCases = goldenCases()
    for (const model of modelList(args['vision-models'], DEFAULT_WORKERS_VISION_MODELS.slice(0, 1))) {
      const workers = new WorkersAIProvider({ accountId, apiToken, visionModels: [model], textModels: [model], log: (l) => console.log(l) })
      summary.push(`| typed (Workers AI) | ${model} | ${pct(await evalText(model, inventory, textCases, workers))} |`)
      if (photoCases.length === 0) continue
      const r = await evalPhotos(model, photoCases, { label: 'Workers AI', options: {} }, workers)
      summary.push(`| photos (Workers AI) | ${model} | right ${pct(r.right)}, found ${pct(r.found)} (score ${pct(r.score)}) |`)
    }
  }
  say()
}
if (only.has('check')) {
  // Rename check (owner request 2026-12-19): after a rename, the category and the amount.
  type CheckCase = { id: string; language: Language; item: ItemToCheck; expect: { category: Category | null; amount: 'changes' | 'same' | 'any'; units?: string[]; why?: boolean } }
  const { cases } = JSON.parse(readFileSync(new URL('check-cases.json', dir), 'utf8')) as { cases: CheckCase[] }
  say(`## Rename check (${cases.length} cases, target ${pct(CHECK_TARGET)})`)
  say()
  const cheap = DEFAULT_TEXT_MODELS.filter((m) => m.includes('flash-lite'))
  for (const model of pick(args['text-models'], cheap.slice(0, 1))) {
    const provider = new GeminiProvider({ apiKey: apiKey!, visionModels: [model], textModels: [model] })
    let passed = 0
    const rows: string[] = []
    for (const c of cases) {
      try {
        const s = normalizeCheck((await retryBusy(() => provider.checkItem(c.item, c.language))).value, c.item)
        const problems: string[] = []
        if ((s?.category ?? null) !== c.expect.category) problems.push(`category ${s?.category ?? 'unchanged'}, expected ${c.expect.category ?? 'unchanged'}`)
        const changed = s?.quantity !== undefined
        if (c.expect.amount === 'changes' && !changed) problems.push('amount not changed')
        if (c.expect.amount === 'same' && changed) problems.push(`amount changed to ${s!.quantity} ${s!.unit ?? ''}`)
        if (changed && c.expect.units && !c.expect.units.includes((s!.unit ?? '').toLowerCase())) problems.push(`unit ${s!.unit}`)
        if (c.expect.why && !s?.why) problems.push('no reason')
        if (problems.length === 0) passed++
        rows.push(`| ${c.id} | ${problems.length ? '✗' : '✓'} | ${s ? JSON.stringify(s).replace(/\|/g, '/') : '—'} | ${problems.join('; ')} |`)
      } catch (e) {
        rows.push(`| ${c.id} | error | | ${errorText(e)} |`)
      }
      await sleep(pauseMs(model))
    }
    const score = passed / cases.length
    say(`### ${model} — ${passed}/${cases.length} (${pct(score)}) ${score >= CHECK_TARGET ? '✅' : '❌'}`)
    say()
    say('| Case | Result | Suggestion | Problems |')
    say('|---|---|---|---|')
    rows.forEach((r) => say(r))
    say()
    summary.push(`| rename check | ${model} | ${pct(score)} |`)
  }
}
if (only.has('ask')) {
  // Ask about the recipe (2026-12-19): one question on a card, answered with the household's food.
  const { inventory, recipes, cases } = JSON.parse(readFileSync(new URL('ask-cases.json', dir), 'utf8')) as { inventory: RecipeInventoryItem[]; recipes: Record<string, AskedRecipe>; cases: AskCase[] }
  say(`## Ask about the recipe (${cases.length} cases, target ${pct(ASK_TARGET)})`)
  say()
  const cheap = DEFAULT_TEXT_MODELS.filter((m) => m.includes('flash-lite'))
  for (const model of pick(args['recipe-models'] || args['text-models'], cheap.slice(0, 1))) {
    const provider = new GeminiProvider({ apiKey: apiKey!, visionModels: [model], textModels: [model], recipeModels: [model] })
    let passed = 0
    const rows: string[] = []
    for (const c of cases) {
      try {
        const answer = (await retryBusy(() => provider.askRecipe({ question: c.question, recipe: recipes[c.recipe], language: c.language, dietaryPreference: c.diet ?? null, inventory, today: '2026-12-19' }))).value
        const problems = scoreAnswer(c.expect, c.language, answer)
        if (problems.length === 0) passed++
        rows.push(`| ${c.id} | ${problems.length ? '✗' : '✓'} | ${answer.replace(/\|/g, '/').replace(/\n/g, ' ⏎ ')} | ${problems.join('; ')} |`)
      } catch (e) {
        rows.push(`| ${c.id} | error | | ${errorText(e)} |`)
      }
      await sleep(pauseMs(model))
    }
    const score = passed / cases.length
    say(`### ${model} — ${passed}/${cases.length} (${pct(score)}) ${score >= ASK_TARGET ? '✅' : '❌'}`)
    say()
    say('| Case | Result | Answer | Problems |')
    say('|---|---|---|---|')
    rows.forEach((r) => say(r))
    say()
    summary.push(`| ask about the recipe | ${model} | ${pct(score)} |`)
  }
}
if (only.has('edit')) {
  // Change a recipe by asking (2026-12-22): the whole recipe comes back with all that follows.
  const { inventory, recipes, cases: all } = JSON.parse(readFileSync(new URL('edit-cases.json', dir), 'utf8')) as { inventory: RecipeInventoryItem[]; recipes: Record<string, RecipeToEdit>; cases: EditCase[] }
  const cases = args.cases ? all.filter((c) => new RegExp(args.cases!).test(c.id)) : all
  say(`## Change a recipe (${cases.length} cases, target ${pct(EDIT_TARGET)})`)
  say()
  const cheap = DEFAULT_TEXT_MODELS.filter((m) => m.includes('flash-lite'))
  for (const model of pick(args['recipe-models'] || args['text-models'], cheap.slice(0, 1))) {
    const provider = new GeminiProvider({ apiKey: apiKey!, visionModels: [model], textModels: [model], recipeModels: [model] })
    let passed = 0
    const rows: string[] = []
    for (const c of cases) {
      const started = Date.now()
      try {
        const recipe = recipes[c.recipe]
        const a = (await retryBusy(() => provider.editRecipe({ request: c.request, recipe, language: c.language, dietaryPreference: c.diet ?? null, inventory, today: '2026-12-19' }))).value
        const problems = scoreEdit(c, recipe, a)
        if (problems.length === 0) passed++
        const r = a.recipe
        const shown = r ? `**${r.title}** (${r.servings}, ${r.total_minutes} min): ${r.ingredients.map((g) => `${g.name} ${g.quantity ?? ''}`.trim()).join(', ')} ⏎ ${r.steps.join(' ⏎ ')} ⏎ Changes: ${a.changes.join('; ')}` : `Refused: ${a.reason}`
        rows.push(`| ${c.id} | ${problems.length ? '✗' : '✓'} | ${((Date.now() - started) / 1000).toFixed(1)} s | ${shown.replace(/\|/g, '/')} | ${problems.join('; ')} |`)
      } catch (e) {
        rows.push(`| ${c.id} | error | | | ${errorText(e)} |`)
      }
      await sleep(pauseMs(model))
    }
    const score = passed / cases.length
    say(`### ${model} — ${passed}/${cases.length} (${pct(score)}) ${score >= EDIT_TARGET ? '✅' : '❌'}`)
    say()
    say('| Case | Result | Time | Recipe | Problems |')
    say('|---|---|---|---|---|')
    rows.forEach((r) => say(r))
    say()
    summary.push(`| change a recipe | ${model} | ${pct(score)} |`)
  }
}
if (only.has('flyer')) {
  // Scan a flyer (2026-12-20): made-up flyer pages (ai/make_flyers.mjs), read like the read-flyer function.
  const { cases } = JSON.parse(readFileSync(new URL('flyer-cases.json', dir), 'utf8')) as { cases: FlyerCase[] }
  say(`## Flyers (${cases.length} cases, target ${pct(FLYER_TARGET)})`)
  say()
  const cheap = DEFAULT_VISION_MODELS.filter((m) => m.includes('flash-lite'))
  for (const model of pick(args['vision-models'], cheap.slice(0, 1))) {
    const provider = new GeminiProvider({ apiKey: apiKey!, visionModels: [model], textModels: [model] })
    let passed = 0
    let total = 0
    const rows: string[] = []
    for (const c of cases) {
      const pages = c.pages.map((f) => readFileSync(new URL(`flyers/${f}`, dir)).toString('base64'))
      const started = Date.now()
      try {
        const raw = await retryBusy(() => provider.readFlyer(pages, { language: c.language, list: c.list, today: c.today }))
        const deals = normalizeFlyer(raw.value, c.list, c.today)
        const r = c.over ? scoreOver(raw.value.length, deals) : scoreFlyer(c.expect, deals)
        passed += r.passed
        total += r.total
        const shown = deals.filter((d) => d.listItem).map((d) => `${d.listItem} ← ${d.name} ${d.price}/${d.per}`).join('; ')
        rows.push(`| ${c.id} | ${r.passed}/${r.total} | ${((Date.now() - started) / 1000).toFixed(1)} s | ${shown.replace(/\|/g, '/')} | ${r.problems.join('; ').replace(/\|/g, '/')} |`)
      } catch (e) {
        total += c.over ? 2 : c.expect.deals.length + c.expect.noDeal.length + 2
        rows.push(`| ${c.id} | error | | | ${errorText(e)} |`)
      }
      await sleep(pauseMs(model))
    }
    const score = total ? passed / total : 0
    say(`### ${model} — ${passed}/${total} checks (${pct(score)}) ${score >= FLYER_TARGET ? '✅' : '❌'}`)
    say()
    say('| Case | Checks | Time | Deals on the list | Problems |')
    say('|---|---|---|---|---|')
    rows.forEach((r) => say(r))
    say()
    summary.push(`| flyers | ${model} | ${pct(score)} |`)
  }
}
if (only.has('list')) {
  // Scan a written list (2026-12-23): made-up lists (ai/make_lists.mjs), read like the read-list function.
  const { cases } = JSON.parse(readFileSync(new URL('list-cases.json', dir), 'utf8')) as { cases: ListCase[] }
  say(`## Written lists (${cases.length} cases, target ${pct(LIST_TARGET)})`)
  say()
  const cheap = DEFAULT_VISION_MODELS.filter((m) => m.includes('flash-lite'))
  for (const model of pick(args['vision-models'], cheap.slice(0, 1))) {
    const provider = new GeminiProvider({ apiKey: apiKey!, visionModels: [model], textModels: [model] })
    let passed = 0
    let total = 0
    const rows: string[] = []
    for (const c of cases) {
      const photos = c.photos.map((f) => readFileSync(new URL(`lists/${f}`, dir)).toString('base64'))
      const started = Date.now()
      try {
        const lines = normalizeList((await retryBusy(() => provider.readList(photos))).value)
        const r = scoreList(c, lines)
        passed += r.passed
        total += r.total
        const shown = lines.map((l) => `${l.name}${l.quantity ? ` (${l.quantity})` : ''}${l.crossedOut ? ' ✗' : ''}${l.unsure ? ' ?' : ''}`).join('; ')
        rows.push(`| ${c.id} | ${r.passed}/${r.total} | ${((Date.now() - started) / 1000).toFixed(1)} s | ${shown.replace(/\|/g, '/')} | ${r.problems.join('; ').replace(/\|/g, '/')} |`)
      } catch (e) {
        total += c.expect.length + (c.some ? 0 : 1)
        rows.push(`| ${c.id} | error | | | ${errorText(e)} |`)
      }
      await sleep(pauseMs(model))
    }
    const score = total ? passed / total : 0
    say(`### ${model} — ${passed}/${total} checks (${pct(score)}) ${score >= LIST_TARGET ? '✅' : '❌'}`)
    say()
    say('| Case | Checks | Time | Lines (✗ crossed out, ? unsure) | Problems |')
    say('|---|---|---|---|---|')
    rows.forEach((r) => say(r))
    say()
    summary.push(`| written lists | ${model} | ${pct(score)} |`)
  }
}
say('## Summary')
say()
say('| Test | Model | Score |')
say('|---|---|---|')
summary.forEach((r) => say(r))
if (busyRetries) {
  say()
  say(`Google was busy or timed out ${busyRetries} time(s); each of those requests was asked once more after ${BUSY_PAUSE_MS / 1000} s.`)
}

writeFileSync(args.out!, lines.join('\n') + '\n')
